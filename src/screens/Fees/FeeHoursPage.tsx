import { useEffect, useMemo, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
  runTransaction,
  doc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import JSZip from "jszip";
import { receipt, download, filename, money } from "./receipt";
import {
  aggregate,
  draft,
  amount,
  total,
  item,
  Receipt,
  Item,
  FeeConfig,
  defaults,
  configLabels,
  getFeeType,
} from "./calculation_";
import "./FeeHoursPage.css";
import { db } from "../../firebase.config";
import { useUserStore } from "../../zustand";
import { icon512 } from "../../constants/info";
import { Link } from "react-router-dom";
const labels: Record<string, string> = {
  boarding: "Bán trú",
  hourly: "Theo giờ",
  combined: "Kết hợp",
};
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d");
const types: Record<string, string> = {
  hourly: "Theo giờ",
  boarding: "Bán trú",
  meal: "Tiền ăn",
  material: "Học liệu",
  supplies: "Đồ dùng",
  other: "Khác",
  deduction: "Khấu trừ",
};
const missing = (r: Receipt) =>
  r.items.some(
    (i) =>
      i.quantity > 0 &&
      ["hourly", "boarding"].includes(i.type) &&
      i.unitPrice === 0,
  );
export default function FeeHoursPage() {
  const { user } = useUserStore();
  const admin = user?.role === "admin";
  const now = new Date();
  const [year, Y] = useState(now.getFullYear()),
    [month, M] = useState(now.getMonth() + 1),
    [search, S] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [edit, F] = useState<Receipt | null>(null),
    [preview, P] = useState("");
  const [cfg, C] = useState<FeeConfig | null>(null),
    [configEdit, CE] = useState<FeeConfig | null>(null),
    [configLoaded, CL] = useState(false);
  useEffect(() => {
    if (!admin) return;
    CL(false);
    return onSnapshot(
      doc(db, "feeConfigs", "default"),
      (snap) => {
        C(snap.exists() ? (snap.data() as FeeConfig) : null);
        CL(true);
      },
      (e) => {
        CL(false);
        E("Cấu hình: " + e.message);
      },
    );
  }, [admin, user?.id]);
  const [data, D] = useState<Record<string, any[]>>({});
  const [loaded, L] = useState<Record<string, boolean>>({});
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const [loadedPeriod, LP] = useState("");
  useEffect(() => {
    if (!admin) return;
    let alive = true;
    D({});
    L({});
    LP(period);
    E("");
    F(null);
    P("");
    const next =
      month === 12
        ? `${year + 1}-01`
        : `${year}-${String(month + 1).padStart(2, "0")}`;
    const sources = [
      ["children", collection(db, "children")],
      [
        "assignments",
        query(
          collection(db, "teachingAssignments"),
          where("status", "==", "active"),
        ),
      ],
      [
        "attendance",
        query(
          collection(db, "teachingAttendances"),
          where("year", "==", year),
          where("month", "==", month),
        ),
      ],
      [
        "subs",
        query(
          collection(db, "teachingSubstitutions"),
          where("date", ">=", period + "-01"),
          where("date", "<", next + "-01"),
        ),
      ],
      [
        "saved",
        query(
          collection(db, "nsFeeLiveReceipts"),
          where("year", "==", year),
          where("month", "==", month),
        ),
      ],
    ] as const;
    const stops = sources.map(([k, q]) =>
      onSnapshot(
        q,
        (s) => {
          if (!alive) return;
          D((old) => ({
            ...old,
            [k]: s.docs.map((d) => ({ ...d.data(), id: d.id })),
          }));
          L((old) => ({ ...old, [k]: true }));
        },
        (e) => {
          if (alive) {
            E(`${k}: ${e.message}`);
            L((old) => ({ ...old, [k]: false }));
          }
        },
      ),
    );
    return () => {
      alive = false;
      stops.forEach((s) => s());
    };
  }, [admin, user?.id, period, year, month]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const ready =
    admin &&
    configLoaded &&
    loadedPeriod === period &&
    ["children", "assignments", "attendance", "subs", "saved"].every(
      (k) => loaded[k],
    );
  const rows = useMemo(() => {
    if (!ready) return [];
    const cs = data.children || [];
    const actual = aggregate(
      cs,
      data.assignments || [],
      data.attendance || [],
      data.subs || [],
      year,
      month,
    );
    const saved = new Map((data.saved || []).map((r) => [r.childId, r]));
    return cs
      .map((c) => {
        const a = actual[c.id];
        const live = draft(
          c,
          a,
          year,
          month,
          cfg || {
            hourlyRate: 0,
            mealRate: 0,
            boardingRate: 0,
            materialFee: 0,
            suppliesFee: 0,
            deductionFee: 0,
          },
        );
        const stored = saved.get(c.id) as Receipt | undefined;
        return { c, a, live, r: stored || live };
      })
      .sort((a, b) => a.r.childName.localeCompare(b.r.childName, "vi"));
  }, [data, ready, year, month, cfg]);
  const visible = rows.filter((x) =>
    normalize(x.r.childName).includes(normalize(search)),
  );
  const run = async (fn: () => Promise<void>) => {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
    } finally {
      B(false);
    }
  };
  const save = async (r: Receipt, reset = false) => {
    const ref = doc(
      db,
      "nsFeeLiveReceipts",
      `${r.childId}_${r.year}-${String(r.month).padStart(2, "0")}`,
    );
    await runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      if ((s.data()?.revision || 0) !== r.revision)
        throw new Error("Phiếu đã thay đổi. Mở lại để sửa.");
      if (reset) {
        tx.delete(ref);
        return;
      }
      if (
        r.items.length > 20 ||
        r.items.some(
          (i) =>
            !i.label.trim() ||
            !Number.isFinite(i.quantity) ||
            i.quantity < 0 ||
            !Number.isSafeInteger(i.unitPrice) ||
            i.unitPrice < 0,
        ) ||
        total(r.items) < 0
      )
        throw new Error("Khoản thu không hợp lệ");
      tx.set(ref, {
        ...r,
        items: r.items.map((i) => ({ ...i, amount: amount(i) })),
        totalFee: total(r.items),
        revision: r.revision + 1,
        updatedAt: serverTimestamp(),
      });
    });
  };
  const update = (n: number, k: keyof Item, v: string | number) =>
    F((old) =>
      old
        ? {
            ...old,
            items: old.items.map((i, j) => (j === n ? { ...i, [k]: v } : i)),
          }
        : old,
    );
  const changeType = (type: string) =>
    F((old) => {
      if (!old) return old;
      const source = rows.find((x) => x.c.id === old.childId);
      if (!source) return old;
      const base = draft(
        source.c,
        source.a,
        year,
        month,
        cfg || defaults,
        type === "auto" ? getFeeType(source.a) : type,
      );
      const relevant = ["hourly", "boarding", "meal"];
      const items = base.items
        .filter((i) => relevant.includes(i.type))
        .map((i) => old.items.find((x) => x.type === i.type) || i)
        .concat(old.items.filter((i) => !relevant.includes(i.type)));
      return { ...old, feeType: base.feeType, items, totalFee: total(items) };
    });
  const open = (r: Receipt) =>
    F({ ...r, items: r.items.map((i) => ({ ...i })) });
  const exportOne = async (r: Receipt) => {
    if (!cfg || missing(r) || total(r.items) < 0)
      throw new Error("Thiếu đơn giá: " + r.childName);
    download(await receipt(r), filename(r));
  };
  if (!admin) return <p>Chỉ quản trị viên được truy cập học phí.</p>;
  return (
    <main className="nsfee">
      <header>
        <div style={{display: "flex", alignItems: "center", gap: "1rem"}}>
            <Link to="/" style={{display: "flex", alignItems: "center", gap: "1rem"}}>
            <img src={icon512} alt="Logo" style={{width: "100px", height: "100px", borderRadius: "50%", objectFit: "cover"}} />
            </Link>
             <div>
          <small>TRUNG TÂM NGÔI SAO</small>
          <h1>
            Học phí tháng {month}/{year}
          </h1>
          <span>Tổng hợp tự động từ điểm danh</span>
        </div>
        </div>
        <div className="nsfee-actions">
          <select
            value={month}
            disabled={busy}
            onChange={(e) => M(+e.target.value)}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                Tháng {i + 1}
              </option>
            ))}
          </select>
          <select
            value={year}
            disabled={busy}
            onChange={(e) => Y(+e.target.value)}
          >
            {Array.from({ length: 21 }, (_, i) => (
              <option key={i} value={now.getFullYear() - 10 + i}>
                {now.getFullYear() - 10 + i}
              </option>
            ))}
          </select>
        </div>
      </header>
      <section className="nsfee-stats">
        <div>
          Danh sách trẻ<strong>{rows.length}</strong>
        </div>
        <div>
          Đã chỉnh sửa
          <strong>{rows.filter((x) => x.r.revision > 0).length}</strong>
        </div>
        <div>
          Tổng dự tính
          <strong>{money(rows.reduce((s, x) => s + x.r.totalFee, 0))} đ</strong>
        </div>
      </section>
      <div className="nsfee-actions">
        <input
          placeholder="Tìm tên trẻ"
          value={search}
          onChange={(e) => S(e.target.value)}
        />
        <button
          disabled={busy || !configLoaded}
          onClick={() => CE({ ...defaults, ...cfg })}
        >
          ⚙ Cấu hình học phí
        </button>
        <button
          disabled={!cfg || !ready || busy || !rows.length}
          onClick={() =>
            run(async () => {
              const eligible = rows.filter(
                (x) => !missing(x.r) && total(x.r.items) >= 0,
              );
              if (!eligible.length)
                throw new Error("Không có phiếu đủ dữ liệu");
              const zip = new JSZip();
              for (const x of eligible)
                zip.file(filename(x.r), await receipt(x.r));
              download(
                await zip.generateAsync({ type: "blob", compression: "STORE" }),
                `HocPhi_${period}.zip`,
              );
              if (eligible.length !== rows.length)
                E(
                  `Đã bỏ qua ${rows.length - eligible.length} phiếu thiếu dữ liệu.`,
                );
            })
          }
        >
          Tải ZIP
        </button>
      </div>
      {configLoaded && !cfg && (
        <p className="nsfee-warning">
          Chưa có cấu hình chung. Vui lòng lưu cấu hình trước khi xuất phiếu.
        </p>
      )}
      {error && <pre role="alert">{error}</pre>}
      {busy && <p>Đang xử lý…</p>}
      {!ready && <p>Đang tải dữ liệu tháng…</p>}
      <section className="nsfee-grid">
        {visible.map(({ c, a, r, live }) => (
          <article key={c.id}>
            <div className="nsfee-name">
              {c.avatar && (
                <img src={c.avatar} loading="lazy" decoding="async" alt="" />
              )}
              <div>
                <b>{r.childName}</b>
                <small>{labels[r.feeType] || r.feeType}</small>
              </div>
            </div>
            <div className="nsfee-items">
              <p className="nsfee-source">
                Điểm danh: {a.hours} giờ · {a.boarding} BT
              </p>
              {r.revision > 0 && (
                <small>
                  Phiếu đã lưu{" "}
                  {JSON.stringify(r.items) !== JSON.stringify(live.items)
                    ? "· Có điều chỉnh"
                    : ""}
                </small>
              )}
              {r.items.map((i, n) => (
                <div key={n}>
                  <span>
                    {i.label} ({i.quantity} × {money(i.unitPrice)})
                  </span>
                  <b>{money(amount(i))}</b>
                </div>
              ))}
              {missing(r) && (
                <p className="nsfee-warning">Thiếu đơn giá, cần chỉnh sửa</p>
              )}
            </div>
            <div className="nsfee-total">{money(r.totalFee)} đ</div>
            <div className="nsfee-actions">
              <button disabled={busy} onClick={() => open(r)}>
                Sửa
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => P(URL.createObjectURL(await receipt(r))))
                }
              >
                Xem
              </button>
              <button
                disabled={!cfg || busy || missing(r) || total(r.items) < 0}
                onClick={() => run(() => exportOne(r))}
              >
                PNG
              </button>
              {r.revision > 0 && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Bỏ chỉnh sửa và lấy lại dữ liệu điểm danh?",
                      )
                    )
                      run(() => save(r, true));
                  }}
                >
                  Lấy lại
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
      {edit && (
        <div className="nsfee-overlay">
          <section role="dialog" aria-label="Chỉnh sửa phiếu">
            <h2>{edit.childName}</h2>
            <label>
              Loại học
              <select
                value={edit.feeType}
                onChange={(e) => changeType(e.target.value)}
              >
                <option value="auto">Tự động theo điểm danh</option>
                {Object.entries(labels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {edit.items.map((i, n) => (
              <div className="nsfee-edit" key={n}>
                <select
                  value={i.type}
                  onChange={(e) => update(n, "type", e.target.value)}
                >
                  {Object.entries(types).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Tên khoản"
                  value={i.label}
                  onChange={(e) => update(n, "label", e.target.value)}
                />
                <label>
                  Số lượng
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={i.quantity}
                    onChange={(e) => update(n, "quantity", +e.target.value)}
                  />
                </label>
                <label>
                  Đơn giá
                  <input
                    type="number"
                    min={0}
                    value={i.unitPrice}
                    onChange={(e) => update(n, "unitPrice", +e.target.value)}
                  />
                </label>
                <input
                  placeholder="Ghi chú"
                  value={i.note}
                  onChange={(e) => update(n, "note", e.target.value)}
                />
                <b>{money(amount(i))}</b>
                <button
                  onClick={() =>
                    F({ ...edit, items: edit.items.filter((_, j) => j !== n) })
                  }
                >
                  Xóa khoản
                </button>
              </div>
            ))}
            <button
              disabled={edit.items.length >= 20}
              onClick={() =>
                F({
                  ...edit,
                  items: [...edit.items, item("other", "Khoản thu khác", 1, 0)],
                })
              }
            >
              + Thêm khoản
            </button>
            <h3>{money(total(edit.items))} đ</h3>
            <div className="nsfee-actions">
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await save(edit);
                    F(null);
                  })
                }
              >
                Lưu phiếu
              </button>
              <button disabled={busy} onClick={() => F(null)}>
                Đóng
              </button>
            </div>
            {error && <pre>{error}</pre>}
          </section>
        </div>
      )}
      {configEdit && (
        <div className="nsfee-overlay">
          <section role="dialog" aria-label="Cấu hình học phí">
            <h2>Cấu hình học phí chung</h2>
            <p>
              Áp dụng cho mọi phiếu chưa lưu. Khoản trừ chung nên để 0 để tránh
              trừ lặp.
            </p>
            {(Object.keys(configLabels) as (keyof FeeConfig)[]).map((k) => (
              <label key={k}>
                {configLabels[k]}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={configEdit[k]}
                  onChange={(e) =>
                    CE({ ...configEdit, [k]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
            <div className="nsfee-actions">
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (
                      Object.keys(configLabels).some(
                        (k) =>
                          !Number.isSafeInteger(
                            configEdit[k as keyof FeeConfig],
                          ) || configEdit[k as keyof FeeConfig] < 0,
                      )
                    )
                      throw new Error("Đơn giá phải là số nguyên không âm");
                    if (
                      configEdit.deductionFee > 0 &&
                      !window.confirm(
                        "Khoản trừ này áp dụng cho mọi trẻ và mọi tháng chưa lưu. Tiếp tục?",
                      )
                    )
                      return;
                    await setDoc(doc(db, "feeConfigs", "default"), {
                      ...configEdit,
                      updatedAt: serverTimestamp(),
                    });
                    CE(null);
                  })
                }
              >
                Lưu cấu hình
              </button>
              <button disabled={busy} onClick={() => CE(null)}>
                Đóng
              </button>
            </div>
            {error && <pre>{error}</pre>}
          </section>
        </div>
      )}
      {preview && (
        <div className="nsfee-overlay">
          <section role="dialog" aria-label="Xem phiếu">
            <button onClick={() => P("")}>Đóng</button>
            <img className="nsfee-preview" src={preview} alt="Phiếu học phí" />
          </section>
        </div>
      )}
    </main>
  );
}
