import {
  collection,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { db } from "../../../firebase.config";
import "./AuditLogsPage.css";

type Action = "CREATE" | "UPDATE" | "DELETE";
type AuditChange = { field: string; before: unknown; after: unknown };
type AuditLog = {
  id: string;
  collection: string;
  documentId: string;
  documentPath?: string;
  action: Action;
  actorId?: string | null;
  authType?: string;
  source?: string;
  eventTime?: unknown;
  loggedAt?: unknown;
  changedFields?: string[];
  changes?: AuditChange[];
  deletedData?: unknown;
  detailsTruncated?: boolean;
  detailNote?: string;
};

const PAGE_SIZE = 25;
const LABELS: Record<string, string> = {
  attendanceSites: "Địa điểm chấm công",
  carts: "Mục tiêu đã chọn",
  childDocuments: "Hồ sơ trẻ",
  children: "Trẻ",
  comments: "Nhận xét",
  faceAttendance: "Chấm công giáo viên",
  fields: "Lĩnh vực",
  interventions: "Mức độ hỗ trợ",
  planTasks: "Kế hoạch chi tiết",
  plans: "Kế hoạch",
  reportSaveds: "Báo cáo đã lưu",
  reportTasks: "Báo cáo chi tiết",
  reports: "Báo cáo",
  targets: "Ngân hàng mục tiêu",
  teacherEvaluations: "Đánh giá giáo viên",
  teachingAssignments: "Phân công dạy",
  teachingAttendances: "Điểm danh dạy",
  users: "Người dùng",
};
const COLLECTIONS = Object.keys(LABELS);
const ACTION_LABEL: Record<Action, string> = {
  CREATE: "Thêm mới",
  UPDATE: "Chỉnh sửa",
  DELETE: "Xóa",
};

function dateValue(value: unknown): Date | null {
  if (!value) return null;
  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "object" && value !== null) {
    const v = value as { toDate?: () => Date; seconds?: number };
    if (typeof v.toDate === "function") return v.toDate();
    if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  }
  return null;
}
function formatDate(value: unknown): string {
  const date = dateValue(value);
  return date
    ? new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "medium",
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(date)
    : "Không rõ thời gian";
}
function pretty(value: unknown): string {
  if (value === undefined) return "(không có)";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export default function AuditLogsPage() {
  const [collectionFilter, setCollectionFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [cursor, setCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [actorNames, setActorNames] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);

  // Each filter change resets the pagination and starts at the newest entry.
  useEffect(() => {
    let cancelled = false;
    setLogs([]);
    setCursor(null);
    setHasMore(true);
    setExpanded(new Set());
    setError("");
    setLoading(true);
    const run = async () => {
      try {
        const filters: QueryConstraint[] = [];
        if (collectionFilter)
          filters.push(where("collection", "==", collectionFilter));
        if (actionFilter) filters.push(where("action", "==", actionFilter));
        const q = query(
          collection(db, "auditLogs"),
          ...filters,
          orderBy("loggedAt", "desc"),
          orderBy(documentId(), "desc"),
          limit(PAGE_SIZE),
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        setLogs(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as AuditLog));
        setCursor(snap.docs[snap.docs.length - 1] ?? null);
        setHasMore(snap.size === PAGE_SIZE);
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Không tải được nhật ký");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [collectionFilter, actionFilter, refreshKey]);

  const loadMore = async () => {
    if (loading || !hasMore || !cursor) return;
    setLoading(true);
    setError("");
    try {
      const filters: QueryConstraint[] = [];
      if (collectionFilter)
        filters.push(where("collection", "==", collectionFilter));
      if (actionFilter) filters.push(where("action", "==", actionFilter));
      const q = query(
        collection(db, "auditLogs"),
        ...filters,
        orderBy("loggedAt", "desc"),
        orderBy(documentId(), "desc"),
        startAfter(cursor),
        limit(PAGE_SIZE),
      );
      const snap = await getDocs(q);
      setLogs((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [
          ...prev,
          ...snap.docs
            .filter((d) => !seen.has(d.id))
            .map((d) => ({ ...d.data(), id: d.id }) as AuditLog),
        ];
      });
      setCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.size === PAGE_SIZE);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải thêm được nhật ký");
    } finally {
      setLoading(false);
    }
  };

  const actorIds = useMemo(
    () =>
      Array.from(
        new Set(logs.map((l) => l.actorId).filter((v): v is string => !!v)),
      ),
    [logs],
  );
  useEffect(() => {
    let cancelled = false;
    // Resolve by document ID only. If your users docs use different IDs,
    // replace this lookup with your existing users directory/map.
    const missing = actorIds.filter((id) => !(id in actorNames));
    if (!missing.length) return;
    void (async () => {
      const result: Record<string, string> = {};
      // Read only needed docs; avoid fetching entire users collection.
      const { doc, getDoc } = await import("firebase/firestore");
      await Promise.all(
        missing.map(async (id) => {
          try {
            const snap = await getDoc(doc(db, "users", id));
            const data = snap.data();
            result[id] = snap.exists()
              ? String(data?.fullName ?? data?.displayName ?? data?.name ?? id)
              : id;
          } catch {
            result[id] = id;
          }
        }),
      );
      if (!cancelled) setActorNames((prev) => ({ ...prev, ...result }));
    })();
    return () => {
      cancelled = true;
    };
  }, [actorIds, actorNames]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <main className="audit-page">
      <header className="audit-heading">
        <div>
          <h1>Lịch sử hoạt động</h1>
          <p>Theo dõi thao tác thêm, sửa, xóa dữ liệu trên hệ thống.</p>
        </div>
        <button
          type="button"
          className="audit-refresh"
          onClick={() => setRefreshKey((k) => k + 1)}
        >
          ↻ Làm mới
        </button>
      </header>
      <section className="audit-toolbar" aria-label="Bộ lọc nhật ký">
        <label>
          Phân loại collection
          <select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
          >
            <option value="">Tất cả collection</option>
            {COLLECTIONS.map((c) => (
              <option key={c} value={c}>
                {LABELS[c]} ({c})
              </option>
            ))}
          </select>
        </label>
        <label>
          Loại thao tác
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="">Tất cả thao tác</option>
            <option value="CREATE">Thêm mới</option>
            <option value="UPDATE">Chỉnh sửa</option>
            <option value="DELETE">Xóa</option>
          </select>
        </label>
        <div className="audit-count">Đã tải {logs.length} bản ghi</div>
      </section>
      {error && (
        <div role="alert" className="audit-error">
          {error}
          <p>
            Nếu Firestore yêu cầu index, hãy tạo index theo liên kết trong lỗi
            hoặc triển khai file indexes kèm theo.
          </p>
        </div>
      )}
      <section className="audit-list" aria-label="Danh sách nhật ký">
        {logs.map((log) => {
          const isOpen = expanded.has(log.id);
          const who = log.actorId
            ? (actorNames[log.actorId] ?? log.actorId)
            : log.source === "system"
              ? "Hệ thống"
              : "Không xác định";
          return (
            <article
              key={log.id}
              className={`audit-entry audit-${log.action.toLowerCase()}`}
            >
              <button
                type="button"
                className="audit-summary"
                aria-expanded={isOpen}
                aria-controls={`audit-detail-${log.id}`}
                onClick={() => toggle(log.id)}
              >
                <span
                  className={`audit-action audit-action-${log.action.toLowerCase()}`}
                >
                  {ACTION_LABEL[log.action] ?? log.action}
                </span>
                <span className="audit-main">
                  <strong>{LABELS[log.collection] ?? log.collection}</strong>
                  <small>
                    {who} · {log.documentId}
                  </small>
                </span>
                <time
                  className="audit-time"
                  dateTime={dateValue(
                    log.eventTime ?? log.loggedAt,
                  )?.toISOString()}
                >
                  {formatDate(log.eventTime ?? log.loggedAt)}
                </time>
                <span
                  className={`audit-chevron ${isOpen ? "open" : ""}`}
                  aria-hidden="true"
                >
                  ⌄
                </span>
              </button>
              {isOpen && (
                <div id={`audit-detail-${log.id}`} className="audit-detail">
                  <dl className="audit-meta">
                    <div>
                      <dt>Người thao tác</dt>
                      <dd>{who}</dd>
                    </div>
                    <div>
                      <dt>UID</dt>
                      <dd>{log.actorId ?? "Không xác định"}</dd>
                    </div>
                    <div>
                      <dt>Collection</dt>
                      <dd>{log.collection}</dd>
                    </div>
                    <div>
                      <dt>Document</dt>
                      <dd>{log.documentPath ?? log.documentId}</dd>
                    </div>
                    <div>
                      <dt>Thời điểm sự kiện</dt>
                      <dd>{formatDate(log.eventTime)}</dd>
                    </div>
                    <div>
                      <dt>Nguồn</dt>
                      <dd>
                        {log.source ?? "unknown"} ({log.authType ?? "unknown"})
                      </dd>
                    </div>
                  </dl>
                  {log.action === "CREATE" && (
                    <p className="audit-hint">
                      Đã tạo document mới. Audit hiện không lưu nội dung tạo
                      mới.
                    </p>
                  )}
                  {log.action === "UPDATE" && (
                    <div className="audit-section">
                      <h3>Chi tiết thay đổi ({log.changes?.length ?? 0})</h3>
                      {log.changes?.length ? (
                        log.changes.map((change, i) => (
                          <div
                            className="audit-change"
                            key={`${change.field}-${i}`}
                          >
                            <div className="audit-field">{change.field}</div>
                            <div className="audit-before-after">
                              <div>
                                <span>Trước</span>
                                <pre>{pretty(change.before)}</pre>
                              </div>
                              <div>
                                <span>Sau</span>
                                <pre>{pretty(change.after)}</pre>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p>Log này không có chi tiết giá trị cũ/mới.</p>
                      )}
                    </div>
                  )}
                  {log.action === "DELETE" && (
                    <div className="audit-section">
                      <h3>Dữ liệu trước khi xóa</h3>
                      {log.deletedData != null ? (
                        <pre className="audit-deleted">
                          {pretty(log.deletedData)}
                        </pre>
                      ) : (
                        <p>Log này không lưu nội dung document đã xóa.</p>
                      )}
                    </div>
                  )}
                  {log.detailsTruncated && (
                    <p className="audit-warning">
                      Một phần chi tiết đã bị rút gọn do giới hạn kích thước.{" "}
                      {log.detailNote ?? ""}
                    </p>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {!loading && logs.length === 0 && !error && (
          <div className="audit-empty">Chưa có nhật ký phù hợp bộ lọc.</div>
        )}
      </section>
      <footer className="audit-footer">
        {hasMore && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loading}
          >
            {loading ? "Đang tải..." : "Tải thêm 25 bản ghi ↓"}
          </button>
        )}
        {!hasMore && logs.length > 0 && (
          <span>Đã hiển thị hết nhật ký phù hợp.</span>
        )}
      </footer>
    </main>
  );
}
