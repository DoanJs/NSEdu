import {
  collection,
  getDocs,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  ImageOff,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db, functions } from "../../../firebase.config";
import { icon512 } from "../../../constants/info";
import type {
  Action,
  Attendance,
  AttendanceDataset,
  Branch,
  ClockIn,
  MonthlySummary,
  Shift,
  Staff,
  TurnKey,
  TurnStatus,
} from "./types";
import "./AdminAttendance.css";

const TZ = "Asia/Ho_Chi_Minh";
const SITES: Record<string, string> = { cs1: "Cơ sở NSXEdu" };
const TURNS: {
  key: TurnKey;
  shift: Shift;
  action: Action;
  label: string;
  window: string;
  threshold: number;
  violation: "late" | "early";
}[] = [
  {
    key: "morningIn",
    shift: "morning",
    action: "checkIn",
    label: "Sáng vào",
    window: "Tham chiếu trước 08:05",
    threshold: 485,
    violation: "late",
  },
  {
    key: "afternoonOut",
    shift: "afternoon",
    action: "checkOut",
    label: "Chiều ra",
    window: "Tham chiếu sau 17:00",
    threshold: 1020,
    violation: "early",
  },
];
type Filter =
  | "all"
  | "complete"
  | "partial"
  | "none"
  | "onTime"
  | "issue"
  | "missing";
type View = "monthly" | "daily";
type DailyRow = { staff: Staff; entry?: Attendance };
const vnParts = (date: Date) => {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const v = (key: string) => p.find((x) => x.type === key)?.value || "00";
  return {
    day: `${v("year")}-${v("month")}-${v("day")}`,
    minutes: Number(v("hour")) * 60 + Number(v("minute")),
    seconds:
      Number(v("hour")) * 3600 + Number(v("minute")) * 60 + Number(v("second")),
  };
};
const todayVN = () => vnParts(new Date()).day;
const fmtDate = (day: string) =>
  new Date(`${day}T12:00:00+07:00`).toLocaleDateString("vi-VN", {
    timeZone: TZ,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
const fmtTime = (iso: string, seconds = false) => {
  const d = new Date(iso);
  return !iso || Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString("vi-VN", {
        timeZone: TZ,
        hour: "2-digit",
        minute: "2-digit",
        ...(seconds ? { second: "2-digit" } : {}),
      });
};
const moveDay = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const branchName = (id: string, data?: AttendanceDataset | null) =>
  data?.branches.find((x) => x.id === id)?.name || SITES[id] || id || "—";
const recordOf = (a: Attendance | undefined, key: TurnKey): ClockIn | null =>
  !a ? null : key === "morningIn" ? a.morning : a.afternoonOut;
const countTurns = (a?: Attendance) =>
  Number(!!a?.morning) + Number(!!a?.afternoonOut);
const minutesBetween = (a: ClockIn | null, b: ClockIn | null) => {
  if (!a?.at || !b?.at) return 0;
  const n = (new Date(b.at).getTime() - new Date(a.at).getTime()) / 60000;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
// Khoảng thời gian có mặt bao gồm nghỉ trưa, KHÔNG dùng làm giờ công trả lương.
const minutesFor = (a?: Attendance) =>
  a ? minutesBetween(a.morning, a.afternoonOut) : 0;
const fmtDuration = (n: number) =>
  `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, "0")}p`;
const timeStatus = (
  record: ClockIn | null,
  turn: (typeof TURNS)[number],
  _day: string,
  _now = new Date(),
): TurnStatus => {
  if (!record?.at) return "pending";
  const seconds = vnParts(new Date(record.at)).seconds;
  const delta =
    turn.violation === "late"
      ? seconds - turn.threshold * 60
      : turn.threshold * 60 - seconds;
  return delta > 0 ? turn.violation : "onTime";
};
const violationMinutes = (r: ClockIn | null, t: (typeof TURNS)[number]) => {
  if (!r?.at) return 0;
  const actual = vnParts(new Date(r.at)).seconds;
  const delta =
    t.violation === "late"
      ? actual - t.threshold * 60
      : t.threshold * 60 - actual;
  return Math.max(0, Math.ceil(delta / 60));
};
const statusLabel = (status: TurnStatus, minutes = 0) =>
  status === "onTime"
    ? "Đúng giờ"
    : status === "late"
      ? `Đi muộn ${minutes} phút`
      : status === "early"
        ? `Về sớm ${minutes} phút`
        : "Chưa chấm";
const statusClass = (status: TurnStatus) => `hbm-ac-turn-${status}`;
const dayMetrics = (
  a: Attendance | undefined,
  day: string,
  now = new Date(),
) => {
  const statuses = TURNS.map((t) =>
    timeStatus(recordOf(a, t.key), t, day, now),
  );
  const turns = countTurns(a);
  const onTime = statuses.filter((x) => x === "onTime").length;
  const late = statuses.filter((x) => x === "late").length;
  const early = statuses.filter((x) => x === "early").length;
  const missing = 2 - turns;
  const lateMinutes = violationMinutes(a?.morning || null, TURNS[0]);
  const earlyMinutes = violationMinutes(a?.afternoonOut || null, TURNS[1]);
  const completeDay = turns === 2;
  const onTimeDay = completeDay && late === 0 && early === 0;
  const issueDay = late + early > 0;
  const missingDay = turns === 1;
  return {
    turns,
    onTime,
    late,
    early,
    missing,
    lateMinutes,
    earlyMinutes,
    completeDay,
    onTimeDay,
    issueDay,
    missingDay,
  };
};
const dateIso = (v: unknown): string => {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (
    v &&
    typeof v === "object" &&
    "toDate" in v &&
    typeof (v as { toDate?: unknown }).toDate === "function"
  )
    return (v as { toDate: () => Date }).toDate().toISOString();
  if (typeof v === "string" && !Number.isNaN(Date.parse(v)))
    return new Date(v).toISOString();
  return "";
};
const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(/^[\s]*[=+@\-]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};
function downloadCsv(filename: string, lines: (string | number)[][]) {
  const csv =
    "\uFEFF" + lines.map((row) => row.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function summariesFor(
  staff: Staff[],
  entries: Attendance[],
  month: string,
  now: Date,
): MonthlySummary[] {
  const grouped = new Map<string, Attendance[]>();
  entries.forEach((e) =>
    grouped.set(e.uid, [...(grouped.get(e.uid) || []), e]),
  );
  return staff.map((person) => {
    const items = (grouped.get(person.uid) || []).filter((e) =>
      e.date.startsWith(month),
    );
    const metrics = items.map((a) => dayMetrics(a, a.date, now));
    const sum = (f: (m: ReturnType<typeof dayMetrics>) => number) =>
      metrics.reduce((n, m) => n + f(m), 0);
    const completeDays = sum((m) => Number(m.completeDay));
    const missingDays = sum((m) => Number(m.missingDay));
    return {
      uid: person.uid,
      morningShifts: items.filter((a) => !!a.morning).length,
      afternoonShifts: items.filter((a) => !!a.afternoonOut).length,
      fullDays: completeDays,
      halfDays: missingDays,
      daysWithAttendance: items.length,
      totalShifts: completeDays,
      workDays: completeDays,
      totalTurns: sum((m) => m.turns),
      completeShifts: completeDays,
      totalMinutes: items.reduce((n, a) => n + minutesFor(a), 0),
      onTimeTurns: sum((m) => m.onTime),
      lateTurns: sum((m) => m.late),
      earlyTurns: sum((m) => m.early),
      expiredTurns: sum((m) => m.missing),
      lateMinutes: sum((m) => m.lateMinutes),
      earlyMinutes: sum((m) => m.earlyMinutes),
      completeDays,
      onTimeDays: sum((m) => Number(m.onTimeDay)),
      issueDays: sum((m) => Number(m.issueDay)),
      expiredDays: missingDays,
      completeSessions: completeDays,
      onTimeSessions: sum((m) => Number(m.onTimeDay)),
      issueSessions: sum((m) => Number(m.completeDay && m.issueDay)),
      expiredSessions: missingDays,
    };
  });
}
async function loadMonth(month: string): Promise<AttendanceDataset> {
  const [usersSnap, sitesSnap, recordsSnap] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(collection(db, "attendanceSites")),
    getDocs(
      query(
        collection(db, "faceAttendance"),
        where("day", ">=", `${month}-01`),
        where("day", "<=", `${month}-31`),
      ),
    ),
  ]);
  const branches: Branch[] = sitesSnap.docs.map((doc) => {
    const v = doc.data();
    return {
      id: doc.id,
      name: String(v.name || SITES[doc.id] || doc.id),
      address: String(v.address || ""),
      radiusMeters: Number(v.radiusMeters || 0),
      enabled: v.enabled === true,
      lat: Number(v.lat || 0),
      lng: Number(v.lng || 0),
    };
  });
  const staff: Staff[] = usersSnap.docs
    .filter((doc) =>
      ["teacher", "manager", "admin"].includes(String(doc.data().role)),
    )
    .map((doc) => {
      const v = doc.data();
      const name = String(
        v.fullName || v.name || v.displayName || v.username || doc.id,
      );
      const sites = Array.isArray(v.allowedAttendanceSites)
        ? v.allowedAttendanceSites
        : [];
      return {
        uid: doc.id,
        name,
        role: String(v.role || "Nhân sự"),
        branchId: String(sites[0] || v.branchId || "cs1"),
        initials: name
          .trim()
          .split(/\s+/)
          .slice(-2)
          .map((x) => x.charAt(0))
          .join("")
          .toUpperCase(),
        color: "#f4e6e7",
        avatar: typeof v.avatar === "string" ? v.avatar : undefined,
      };
    });
  const byKey = new Map<string, Attendance>();
  for (const doc of recordsSnap.docs) {
    const v = doc.data();
    if (
      !(
        (v.shift === "morning" && v.action === "checkIn") ||
        (v.shift === "afternoon" && v.action === "checkOut")
      ) ||
      typeof v.uid !== "string" ||
      typeof v.day !== "string"
    )
      continue;
    const key = `${v.uid}_${v.day}`;
    const row = byKey.get(key) || {
      uid: v.uid,
      date: v.day,
      morning: null,
      morningOut: null,
      afternoon: null,
      afternoonOut: null,
    };
    const loc = v.location || {};
    const record: ClockIn = {
      id: doc.id,
      at: dateIso(v.recordedAt),
      branchId: String(v.siteId || "cs1"),
      gpsAccuracyMeters: Number(loc.accuracy || 0),
      lat: Number(loc.lat || 0),
      lng: Number(loc.lng || 0),
      score: typeof v.score === "number" ? v.score : null,
      photoKey: String(v.photoKey || ""),
      sessionId: typeof v.sessionId === "string" ? v.sessionId : undefined,
      scheduledTime:
        typeof v.scheduledTime === "string" ? v.scheduledTime : undefined,
      actualTime: typeof v.actualTime === "string" ? v.actualTime : undefined,
      status: ["onTime", "late", "early"].includes(v.status)
        ? v.status
        : undefined,
      isOnTime: typeof v.isOnTime === "boolean" ? v.isOnTime : undefined,
      lateMinutes: Number(v.lateMinutes || 0),
      earlyMinutes: Number(v.earlyMinutes || 0),
    };
    if (v.shift === "morning") row.morning = record;
    else row.afternoonOut = record;
    byKey.set(key, row);
  }
  const known = new Set(staff.map((s) => s.uid));
  byKey.forEach((e) => {
    if (!known.has(e.uid)) {
      staff.push({
        uid: e.uid,
        name: e.uid,
        role: "Nhân sự",
        branchId: "cs1",
        initials: "NV",
        color: "#f4e6e7",
      });
      known.add(e.uid);
    }
  });
  staff.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const attendances = Array.from(byKey.values());
  return {
    staff,
    branches,
    attendances,
    summaries: summariesFor(staff, attendances, month, new Date()),
  };
}
const evidenceCall = httpsCallable<{ attendanceId: string }, { url: string }>(
  functions,
  "getFaceAttendanceEvidence",
);
function Person({ staff }: { staff: Staff }) {
  return (
    <div className="hbm-ac-person">
      <span className="hbm-ac-avatar" style={{ background: staff.color }}>
        {staff.avatar ? <img src={staff.avatar} alt="" /> : staff.initials}
      </span>
      <div>
        <strong>{staff.name}</strong>
        <small>{staff.role}</small>
      </div>
    </div>
  );
}
function Details({
  staff,
  turn,
  record,
  data,
  onClose,
}: {
  staff: Staff;
  turn: (typeof TURNS)[number];
  record: ClockIn;
  data: AttendanceDataset;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const fetchPhoto = () => {
    setLoading(true);
    setError("");
    evidenceCall({ attendanceId: record.id })
      .then((r) => setUrl(r.data.url))
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Không tải được ảnh."),
      )
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    evidenceCall({ attendanceId: record.id })
      .then((r) => {
        if (active) setUrl(r.data.url);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được ảnh.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [record.id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (fullscreen) setFullscreen(false);
        else onClose();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [fullscreen, onClose]);
  const st = timeStatus(record, turn, vnParts(new Date(record.at)).day);
  return (
    <div
      className="hbm-ac-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="hbm-ac-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết chấm công"
      >
        <header className="hbm-ac-dialog-head">
          <div>
            <span className="hbm-ac-eyebrow">CHI TIẾT CHẤM CÔNG</span>
            <h2>{staff.name}</h2>
            <p>
              {turn.label} · {turn.window}
            </p>
          </div>
          <button
            type="button"
            className="hbm-ac-icon-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={20} />
          </button>
        </header>
        <div className="hbm-ac-dialog-body">
          <div className="hbm-ac-confirm">
            <ShieldCheck size={20} /> Bản ghi xác thực chấm công
          </div>
          <div className={`hbm-ac-turn-badge ${statusClass(st)}`}>
            {statusLabel(st, violationMinutes(record, turn))}
          </div>
          <div className="hbm-ac-evidence-title">
            <Camera size={18} />
            <strong>Ảnh đối chứng chấm công</strong>
          </div>
          {loading ? (
            <div className="hbm-ac-photo-placeholder">Đang tải ảnh R2…</div>
          ) : error ? (
            <div className="hbm-ac-error">
              {error}{" "}
              <button type="button" onClick={fetchPhoto}>
                Thử lại
              </button>
            </div>
          ) : url ? (
            <button
              type="button"
              className="hbm-ac-photo-thumb"
              onClick={() => setFullscreen(true)}
            >
              <img src={url} alt={`Ảnh chấm công ${staff.name}`} />
              <span>
                <Eye size={16} /> Xem toàn màn hình
              </span>
            </button>
          ) : (
            <div className="hbm-ac-photo-placeholder">
              <ImageOff size={20} /> Không có ảnh
            </div>
          )}
          <dl className="hbm-ac-detail-list">
            <div>
              <dt>Ngày</dt>
              <dd>{fmtDate(vnParts(new Date(record.at)).day)}</dd>
            </div>
            <div>
              <dt>Giờ máy chủ</dt>
              <dd>{fmtTime(record.at, true)}</dd>
            </div>
            <div>
              <dt>Giờ chuẩn</dt>
              <dd>
                {String(Math.floor(turn.threshold / 60)).padStart(2, "0")}:
                {String(turn.threshold % 60).padStart(2, "0")}
              </dd>
            </div>
            <div>
              <dt>Giờ tham chiếu (không khóa)</dt>
              <dd>{turn.window}</dd>
            </div>
            <div>
              <dt>Chênh lệch</dt>
              <dd>{statusLabel(st, violationMinutes(record, turn))}</dd>
            </div>
            <div>
              <dt>Cơ sở</dt>
              <dd>{branchName(record.branchId, data)}</dd>
            </div>
            <div>
              <dt>Sai số GPS</dt>
              <dd>{record.gpsAccuracyMeters.toLocaleString("vi-VN")} m</dd>
            </div>
            <div>
              <dt>Tọa độ GPS</dt>
              <dd>
                {record.lat.toFixed(6)}, {record.lng.toFixed(6)}
              </dd>
            </div>
            <div>
              <dt>Điểm SFace</dt>
              <dd>{record.score === null ? "—" : record.score.toFixed(4)}</dd>
            </div>
          </dl>
          <div className="hbm-ac-camera">
            <ShieldCheck size={19} />
            <div>
              <strong>Đối chiếu camera nếu cần</strong>
              <p>
                So sánh thời gian {fmtTime(record.at, true)} với camera cơ sở;
                đồng bộ đồng hồ camera và máy chủ.
              </p>
            </div>
          </div>
        </div>
        <footer className="hbm-ac-dialog-footer">
          <button type="button" className="hbm-ac-primary" onClick={onClose}>
            Đóng
          </button>
        </footer>
      </section>
      {fullscreen && url && (
        <div
          className="hbm-ac-photo-overlay"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFullscreen(false);
          }}
        >
          <button
            type="button"
            className="hbm-ac-photo-close"
            onClick={() => setFullscreen(false)}
            aria-label="Đóng ảnh"
          >
            <X size={26} />
          </button>
          <img src={url} alt={`Ảnh ${staff.name}`} />
          <div className="hbm-ac-photo-caption">
            {staff.name} · {turn.label} · {fmtTime(record.at, true)}
          </div>
        </div>
      )}
    </div>
  );
}
function TurnCell({
  record,
  turn,
  day,
  onClick,
}: {
  record: ClockIn | null;
  turn: (typeof TURNS)[number];
  day: string;
  onClick: () => void;
}) {
  const st = timeStatus(record, turn, day);
  return (
    <div className="hbm-ac-turn-cell">
      <span className="hbm-ac-turn-window">{turn.window}</span>
      {record ? (
        <button
          type="button"
          className="hbm-ac-turn-time"
          onClick={onClick}
          title="Xem ảnh và chi tiết"
        >
          <CheckCircle2 size={15} />
          {fmtTime(record.at, true)}
          <Camera size={14} />
        </button>
      ) : (
        <span className="hbm-ac-turn-empty">{"Chưa chấm"}</span>
      )}
      <span className={`hbm-ac-turn-badge ${statusClass(st)}`}>
        {statusLabel(st, violationMinutes(record, turn))}
      </span>
    </div>
  );
}
export default function AdminAttendancePage() {
  const [day, setDay] = useState(todayVN);
  const [view, setView] = useState<View>("monthly");
  const month = day.slice(0, 7);
  const [status, setStatus] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<AttendanceDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<{
    staff: Staff;
    turn: (typeof TURNS)[number];
    record: ClockIn;
  } | null>(null);
  const [clockNow, setClockNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setClockNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setData(null);
    setSelected(null);
    loadMonth(month)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được dữ liệu.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month, reload]);
  const attendanceMap = useMemo(
    () =>
      new Map(
        (data?.attendances || [])
          .filter((a) => a.date === day)
          .map((a) => [a.uid, a]),
      ),
    [data, day],
  );
  const allRows = useMemo<DailyRow[]>(
    () =>
      (data?.staff || []).map((staff) => ({
        staff,
        entry: attendanceMap.get(staff.uid),
      })),
    [data, attendanceMap],
  );
  const matchesSearch = (staff: Staff) =>
    `${staff.name} ${staff.uid}`
      .toLocaleLowerCase("vi-VN")
      .includes(search.trim().toLocaleLowerCase("vi-VN"));
  const matchDaily = (row: DailyRow) => {
    const m = dayMetrics(row.entry, day, clockNow);
    return (
      status === "all" ||
      (status === "complete" && m.turns === 2) ||
      (status === "partial" && m.turns > 0 && m.turns < 2) ||
      (status === "none" && m.turns === 0) ||
      (status === "onTime" && m.onTime === 2) ||
      (status === "issue" && m.issueDay) ||
      (status === "missing" && m.missingDay)
    );
  };
  const rows = allRows.filter((r) => matchesSearch(r.staff) && matchDaily(r));
  const stats = {
    total: allRows.length,
    complete: allRows.filter(
      (r) => dayMetrics(r.entry, day, clockNow).completeDay,
    ).length,
    onTime: allRows.filter((r) => dayMetrics(r.entry, day, clockNow).onTimeDay)
      .length,
    missing: allRows.filter(
      (r) => dayMetrics(r.entry, day, clockNow).missingDay,
    ).length,
    issues: allRows.filter((r) => dayMetrics(r.entry, day, clockNow).issueDay)
      .length,
  };
  const monthlyRows = useMemo(() => {
    if (!data) return [];
    const summaries = summariesFor(
      data.staff,
      data.attendances,
      month,
      clockNow,
    );
    const byUid = new Map(summaries.map((s) => [s.uid, s]));
    return data.staff
      .filter(matchesSearch)
      .map((staff) => ({ staff, summary: byUid.get(staff.uid)! }))
      .filter(
        ({ summary: s }) =>
          status === "all" ||
          (status === "complete" && s.completeDays > 0) ||
          (status === "partial" &&
            s.totalTurns > 0 &&
            s.completeDays < s.daysWithAttendance) ||
          (status === "none" && s.totalTurns === 0) ||
          (status === "onTime" && s.onTimeDays > 0) ||
          (status === "issue" && s.issueDays > 0) ||
          (status === "missing" && s.expiredDays > 0),
      );
  }, [data, month, search, status, clockNow]);
  const total = (key: keyof MonthlySummary) =>
    monthlyRows.reduce((n, r) => n + Number(r.summary[key] || 0), 0);
  const exportData = () => {
    if (!data) return;
    if (view === "monthly")
      downloadCsv(`NSXEdu_TongHopChamCong_${month}.csv`, [
        [
          "Tháng",
          "Giáo viên",
          "UID",
          "Ngày có chấm",
          "Ngày đủ 2 lượt",
          "Ngày đủ 2 lượt đúng giờ",
          "Ngày có sai giờ",
          "Ngày thiếu lượt",
          "Ngày đủ 2 lượt",
          "Ngày đủ đúng giờ",
          "Ngày đủ có vi phạm",
          "Ngày thiếu lượt",
          "Lượt đúng giờ",
          "Lượt đi muộn",
          "Phút đi muộn",
          "Lượt về sớm",
          "Phút về sớm",
          "Lượt thiếu/thiếu",
          "Tổng lượt",
          "Khoảng hiện diện ghi nhận",
        ],
        ...monthlyRows.map(({ staff, summary: s }) => [
          month,
          staff.name,
          staff.uid,
          s.daysWithAttendance,
          s.completeDays,
          s.onTimeDays,
          s.issueDays,
          s.expiredDays,
          s.completeSessions,
          s.onTimeSessions,
          s.issueSessions,
          s.expiredSessions,
          s.onTimeTurns,
          s.lateTurns,
          s.lateMinutes,
          s.earlyTurns,
          s.earlyMinutes,
          s.expiredTurns,
          s.totalTurns,
          fmtDuration(s.totalMinutes),
        ]),
      ]);
    else
      downloadCsv(`NSXEdu_ChiTietChamCong_${day}.csv`, [
        [
          "Ngày",
          "Giáo viên",
          "UID",
          ...TURNS.flatMap((t) => [
            `${t.label} giờ`,
            `${t.label} trạng thái`,
            `${t.label} số phút`,
            `${t.label} ảnh R2`,
          ]),
          "Đủ lượt",
          "Lượt đúng",
          "Lượt thiếu",
          "Đi muộn (phút)",
          "Về sớm (phút)",
          "Khoảng hiện diện",
        ],
        ...rows.map(({ staff, entry }) => {
          const m = dayMetrics(entry, day, clockNow);
          return [
            day,
            staff.name,
            staff.uid,
            ...TURNS.flatMap((t) => {
              const r = recordOf(entry, t.key);
              const st = timeStatus(r, t, day, clockNow);
              return [
                r ? fmtTime(r.at, true) : "",
                statusLabel(st, violationMinutes(r, t)),
                violationMinutes(r, t),
                r?.photoKey || "",
              ];
            }),
            m.turns,
            m.onTime,
            m.missing,
            m.lateMinutes,
            m.earlyMinutes,
            fmtDuration(minutesFor(entry)),
          ];
        }),
      ]);
  };
  return (
    <div className="hbm-admin-attendance">
      <div className="hbm-ac-content">
        <header className="hbm-ac-heading">
          <div>
            <Link to="/" className="hbm-ac-brand">
              <img src={icon512} alt="Logo NSXEdu" />
              <span className="hbm-ac-eyebrow">
                NGÔI SAO EDUCATION · QUẢN LÝ NHÂN SỰ
              </span>
            </Link>
            <h1>Tổng hợp chấm công</h1>
            <p>
              GPS + Passkey + Face ID · Theo dõi giờ vào/ra, lượt thiếu
            </p>
          </div>
          <div className="hbm-ac-header-actions">
            <button
              type="button"
              className="hbm-ac-secondary"
              onClick={() => setReload((n) => n + 1)}
              disabled={loading}
            >
              <RefreshCw size={16} /> Làm mới
            </button>
            {/* <button
              type="button"
              className="hbm-ac-primary"
              onClick={exportData}
              disabled={!data || loading}
            >
              <Download size={16} /> Xuất CSV
            </button> */}
          </div>
        </header>
        <div className="hbm-ac-banner">
          <ShieldCheck size={19} />
          <span>
            Chấm công 2 lượt: sáng vào sau 08:05 tính muộn, chiều ra trước 17:00
            tính về sớm. Lượt không có bản ghi sau giờ không được chấm được đánh
            dấu <b>thiếu lượt</b>, không mặc nhiên kết luận đi muộn hay về sớm.
          </span>
        </div>
        <div className="hbm-ac-view-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === "monthly"}
            className={view === "monthly" ? "active" : ""}
            onClick={() => {
              setView("monthly");
              setStatus("all");
            }}
          >
            Tổng hợp tháng
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "daily"}
            className={view === "daily" ? "active" : ""}
            onClick={() => {
              setView("daily");
              setStatus("all");
            }}
          >
            Chi tiết ngày
          </button>
        </div>
        <section className="hbm-ac-filters">
          <div className="hbm-ac-filter-title">
            <CalendarDays size={18} /> Bộ lọc chấm công
          </div>
          <div className="hbm-ac-filter-grid">
            <label>
              <span>{view === "monthly" ? "Tháng" : "Ngày"}</span>
              {view === "monthly" ? (
                <input
                  type="month"
                  value={month}
                  onChange={(e) => {
                    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))
                      setDay(`${e.target.value}-01`);
                  }}
                />
              ) : (
                <div className="hbm-ac-date">
                  <button
                    type="button"
                    onClick={() => setDay(moveDay(day, -1))}
                    aria-label="Ngày trước"
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <input
                    type="date"
                    value={day}
                    onChange={(e) => {
                      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
                        setDay(e.target.value);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setDay(moveDay(day, 1))}
                    aria-label="Ngày sau"
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </label>
            <label>
              <span>Trạng thái</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Filter)}
              >
                <option value="all">Tất cả</option>
                <option value="complete">Đủ 2 lượt</option>
                <option value="onTime">Đúng giờ toàn ngày</option>
                <option value="issue">Có đi muộn / về sớm</option>
                <option value="missing">Thiếu 1 lượt</option>
                <option value="partial">Có chấm nhưng thiếu lượt</option>
                <option value="none">Không có lượt</option>
              </select>
            </label>
            <label>
              <span>Tìm giáo viên</span>
              <div className="hbm-ac-search">
                <Search size={17} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tên hoặc UID…"
                />
              </div>
            </label>
          </div>
        </section>
        {error && (
          <div className="hbm-ac-error" role="alert">
            {error}
          </div>
        )}
        {view === "monthly" ? (
          <>
            <section className="hbm-ac-stats hbm-ac-stats-five">
              <div>
                <span>Giáo viên</span>
                <strong>{monthlyRows.length}</strong>
                <small>Theo bộ lọc</small>
              </div>
              <div>
                <span>Ngày đủ 2 lượt</span>
                <strong>{total("completeDays")}</strong>
                <small>Ngày có đủ vào/ra sáng, chiều</small>
              </div>
              <div>
                <span>Ngày đúng giờ</span>
                <strong>{total("onTimeDays")}</strong>
                <small>Đủ 2 lượt đúng giờ</small>
              </div>
              <div>
                <span>Ngày thiếu lượt</span>
                <strong>{total("expiredDays")}</strong>
                <small>Ngày có ít nhất một lượt thiếu</small>
              </div>
              <div>
                <span>Phút đi muộn / về sớm</span>
                <strong>
                  {total("lateMinutes")} / {total("earlyMinutes")}
                </strong>
                <small>Chỉ tính lượt có giờ thực tế</small>
              </div>
            </section>
            <section className="hbm-ac-table-card">
              <div className="hbm-ac-table-head">
                <div>
                  <h2>
                    Bảng tổng hợp tháng {month.slice(5)}/{month.slice(0, 4)}
                  </h2>
                  <p>
                    Thống kê theo 2 lượt/ngày (sáng vào, chiều ra); chỉ đánh giá
                    ngày có ít nhất một lượt chấm.
                  </p>
                </div>
              </div>
              {loading ? (
                <div className="hbm-ac-state">Đang tải dữ liệu…</div>
              ) : data ? (
                <>
                  <div className="hbm-ac-table-scroll">
                    <table className="hbm-ac-month-table">
                      <thead>
                        <tr>
                          <th>GIÁO VIÊN</th>
                          <th>NGÀY CÓ CHẤM</th>
                          <th>NGÀY ĐỦ / ĐÚNG</th>
                          <th>NGÀY SAI / THIẾU LƯỢT</th>
                          <th>BUỔI ĐỦ / ĐÚNG</th>
                          <th>BUỔI SAI / THIẾU LƯỢT</th>
                          <th>LƯỢT ĐÚNG</th>
                          <th>ĐI MUỘN</th>
                          <th>VỀ SỚM</th>
                          <th>LƯỢT THIẾU LƯỢT</th>
                          <th>KHOẢNG HIỆN DIỆN</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyRows.map(({ staff, summary: s }) => (
                          <tr key={staff.uid}>
                            <td>
                              <Person staff={staff} />
                            </td>
                            <td>{s.daysWithAttendance}</td>
                            <td>
                              <strong>
                                {s.completeDays} / {s.onTimeDays}
                              </strong>
                            </td>
                            <td>
                              {s.issueDays} /{" "}
                              <b className="hbm-ac-warn-text">
                                {s.expiredDays}
                              </b>
                            </td>
                            <td>
                              {s.completeSessions} / {s.onTimeSessions}
                            </td>
                            <td>
                              {s.issueSessions} /{" "}
                              <b className="hbm-ac-warn-text">
                                {s.expiredSessions}
                              </b>
                            </td>
                            <td>{s.onTimeTurns}</td>
                            <td>
                              <b>{s.lateTurns}</b> lượt{" "}
                              <small>({s.lateMinutes} phút)</small>
                            </td>
                            <td>
                              <b>{s.earlyTurns}</b> lượt{" "}
                              <small>({s.earlyMinutes} phút)</small>
                            </td>
                            <td>
                              <b className="hbm-ac-warn-text">
                                {s.expiredTurns}
                              </b>
                            </td>
                            <td>{fmtDuration(s.totalMinutes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="hbm-ac-month-mobile">
                    {monthlyRows.map(({ staff, summary: s }) => (
                      <article key={staff.uid} className="hbm-ac-mobile-card">
                        <Person staff={staff} />
                        <div className="hbm-ac-month-metrics">
                          <span>
                            Ngày đủ / đúng:{" "}
                            <b>
                              {s.completeDays} / {s.onTimeDays}
                            </b>
                          </span>
                          <span>
                            Ngày vi phạm / thiếu:{" "}
                            <b>
                              {s.issueDays} / {s.expiredDays}
                            </b>
                          </span>
                          <span>
                            Ngày đủ / đúng:{" "}
                            <b>
                              {s.completeSessions} / {s.onTimeSessions}
                            </b>
                          </span>
                          <span>
                            Ngày vi phạm / thiếu:{" "}
                            <b>
                              {s.issueSessions} / {s.expiredSessions}
                            </b>
                          </span>
                          <span>
                            Muộn:{" "}
                            <b>
                              {s.lateTurns} lượt · {s.lateMinutes}p
                            </b>
                          </span>
                          <span>
                            Sớm:{" "}
                            <b>
                              {s.earlyTurns} lượt · {s.earlyMinutes}p
                            </b>
                          </span>
                          <span>
                            Lượt thiếu: <b>{s.expiredTurns}</b>
                          </span>
                          <span>
                            Tổng lượt: <b>{s.totalTurns}</b>
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
            <p className="hbm-ac-footer-note">
              <Info size={16} /> Chấm đủ 2 lượt/ngày (ngày đủ); Chấm đúng giờ (ngày đúng).
            </p>
          </>
        ) : (
          <>
            <section className="hbm-ac-stats hbm-ac-stats-five">
              <div>
                <span>Nhân sự</span>
                <strong>{stats.total}</strong>
                <small>Trong danh sách</small>
              </div>
              <div>
                <span>Đủ 2 lượt</span>
                <strong>{stats.complete}</strong>
                <small>Ghi nhận đủ 2 lượt</small>
              </div>
              <div>
                <span>Đúng giờ cả ngày</span>
                <strong>{stats.onTime}</strong>
                <small>2 lượt đúng giờ</small>
              </div>
              <div>
                <span>Có lượt thiếu lượt</span>
                <strong>{stats.missing}</strong>
                <small>Chưa có bản ghi khi đã hết giờ</small>
              </div>
              <div>
                <span>Có sai giờ</span>
                <strong>{stats.issues}</strong>
                <small>Muộn hoặc về sớm có giờ thực tế</small>
              </div>
            </section>
            <section className="hbm-ac-table-card">
              <div className="hbm-ac-table-head">
                <div>
                  <h2>Chi tiết ngày</h2>
                  <p>
                    {fmtDate(day)} · {rows.length}/{allRows.length} nhân sự
                  </p>
                </div>
                <button
                  type="button"
                  className="hbm-ac-secondary"
                  onClick={() => {
                    setStatus("all");
                    setSearch("");
                  }}
                >
                  Xóa bộ lọc
                </button>
              </div>
              {loading ? (
                <div className="hbm-ac-state">Đang tải dữ liệu…</div>
              ) : data && rows.length === 0 ? (
                <div className="hbm-ac-state">Không có nhân sự phù hợp.</div>
              ) : data ? (
                <>
                  <div className="hbm-ac-table-scroll">
                    <table className="hbm-ac-four-table hbm-ac-four-detail-table">
                      <thead>
                        <tr>
                          <th>GIÁO VIÊN</th>
                          {TURNS.map((t) => (
                            <th key={t.key}>
                              {t.label.toLocaleUpperCase("vi-VN")}
                            </th>
                          ))}
                          <th>NGÀY ĐÚNG / ĐỦ</th>
                          <th>NGÀY</th>
                          <th>KHOẢNG HIỆN DIỆN</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ staff, entry }) => {
                          const m = dayMetrics(entry, day, clockNow);
                          return (
                            <tr key={staff.uid}>
                              <td>
                                <Person staff={staff} />
                              </td>
                              {TURNS.map((t) => {
                                const r = recordOf(entry, t.key);
                                return (
                                  <td key={t.key}>
                                    <TurnCell
                                      record={r}
                                      turn={t}
                                      day={day}
                                      onClick={() => {
                                        if (r)
                                          setSelected({
                                            staff,
                                            record: r,
                                            turn: t,
                                          });
                                      }}
                                    />
                                  </td>
                                );
                              })}
                              <td>
                                <b>
                                  {Number(m.onTimeDay)} /{" "}
                                  {Number(m.completeDay)}
                                </b>
                                <small> (trên 1 ngày)</small>
                              </td>
                              <td>
                                <span
                                  className={`hbm-ac-status hbm-ac-status-${m.turns === 2 ? 2 : m.turns ? 1 : 0}`}
                                >
                                  {m.turns}/2 lượt
                                </span>
                                {m.turns === 1 && (
                                  <div className="hbm-ac-warn-text">
                                    {m.missing} lượt thiếu
                                  </div>
                                )}
                              </td>
                              <td>
                                {Number(m.completeDay)
                                  ? fmtDuration(minutesFor(entry))
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="hbm-ac-mobile-list">
                    {rows.map(({ staff, entry }) => {
                      const m = dayMetrics(entry, day, clockNow);
                      return (
                        <article key={staff.uid} className="hbm-ac-mobile-card">
                          <div className="hbm-ac-mobile-top">
                            <Person staff={staff} />
                            <span
                              className={`hbm-ac-status hbm-ac-status-${m.turns === 2 ? 2 : m.turns ? 1 : 0}`}
                            >
                              {m.turns}/2 lượt
                            </span>
                          </div>
                          <div className="hbm-ac-mobile-shifts">
                            {TURNS.map((t) => {
                              const r = recordOf(entry, t.key);
                              return (
                                <div key={t.key}>
                                  <span>{t.label}</span>
                                  <TurnCell
                                    record={r}
                                    turn={t}
                                    day={day}
                                    onClick={() => {
                                      if (r)
                                        setSelected({
                                          staff,
                                          record: r,
                                          turn: t,
                                        });
                                    }}
                                  />
                                </div>
                              );
                            })}
                          </div>
                          <div className="hbm-ac-mobile-duration">
                            Ngày đúng / đủ:{" "}
                            <b>
                              {Number(m.onTimeDay)} / {Number(m.completeDay)}
                            </b>{" "}
                            · Khoảng hiện diện:{" "}
                            <b>{fmtDuration(minutesFor(entry))}</b>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </section>
            <p className="hbm-ac-footer-note">
              <Info size={16} /> Chấm đủ 2 lượt/ngày (ngày đủ); Chấm đúng giờ (ngày đúng).
            </p>
          </>
        )}
      </div>
      {selected && data && (
        <Details
          staff={selected.staff}
          record={selected.record}
          turn={selected.turn}
          data={data}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
