import { Square, SquareCheck, CalendarDays, Wallet, CreditCard, Users, CircleCheck, CircleDollarSign, Clock, Undo2 } from "lucide-react";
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
  nextPeriod, previousPeriod, studyDays, dailyHours,
} from "./calculation";
import "./FeeHoursPage.css";
import FeeSummaryPage from "../summary/FeeSummaryPage";
import { Link } from "react-router-dom";
import { icon512 } from "../../../constants/info";
import { db } from "../../../firebase.config";
import { useUserStore } from "../../../zustand";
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
const canExport = (r: Receipt) => !r.legacyConflict && total(r.items) >= 0;
export default function FeeHoursPage() {
  const [showSummary, setShowSummary] = useState(false);
  const [payment, setPayment] = useState<{r:Receipt; date:string; method:string; note:string}|null>(null);
  const [paymentFilter, setPaymentFilter] = useState("all");
  const openPayment = (r:Receipt) => {
    const d = new Date();
    setPayment({r,date:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`,method:"transfer",note:""});
    E("");
  };
  const { user } = useUserStore();
  const admin = user?.role === "admin";
  const now = new Date();
  const previous = new Date(now.getFullYear(), now.getMonth()-1, 1);
  const [year, Y] = useState(previous.getFullYear()),
    [month, M] = useState(previous.getMonth() + 1),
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
  const target = nextPeriod(year, month);
  const priorPeriod = previousPeriod(year, month);
  const targetPeriod = `${target.year}-${String(target.month).padStart(2, "0")}`;
  const [loadedPeriod, LP] = useState("");
  useEffect(() => {
    if (!admin) return;
    let alive = true;
    D({});
    L({});
    LP(period);
    E("");
    F(null);
    setPayment(null);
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
        "prior",
        query(
          collection(db, "nsFeeLiveReceipts"),
          where("year", "==", priorPeriod.year),
          where("month", "==", priorPeriod.month),
        ),
      ],
      ["saved", query(collection(db, "nsFeeLiveReceipts"), where("year", "==", year), where("month", "==", month))],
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
    ["children", "assignments", "attendance", "subs", "saved", "prior"].every(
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
    const saved = new Map<string, Receipt>((data.saved || []).map((r): [string, Receipt] => [r.childId, r]));
    const prior = new Map<string, Receipt>((data.prior || []).filter(r=>[42,43,44,50].includes(r.calculationVersion) && r.billingYear===year && r.billingMonth===month).map((r): [string, Receipt] => [r.childId,r]));
    const roster = cs.concat((data.saved||[]).filter(r=>!cs.some(c=>c.id===r.childId)).map(r=>({id:r.childId,fullName:r.childName})));
    return roster
      .map((c) => {
        const a = actual[c.id] || {hours:0,boarding:0};
        const daily = dailyHours(c.id,data.assignments||[],data.attendance||[],data.subs||[],year,month);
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
          (a.hours || a.boarding) ? getFeeType(a) : (prior.get(c.id)?.feeType || "hourly"), daily, prior.get(c.id),
        );
        const stored = saved.get(c.id) as Receipt | undefined;
        return { c, a, live, daily, prior: prior.get(c.id), r: stored && [42,43,44,50].includes(stored.calculationVersion || 0) ? stored : {...live, revision: stored?.revision || 0, ...(stored ? {legacyConflict:true} : {})} };
      })
      .sort((a, b) => a.r.childName.localeCompare(b.r.childName, "vi"));
  }, [data, ready, year, month, cfg]);
  const visible = rows.filter((x) =>
    normalize(x.r.childName).includes(normalize(search)) && (paymentFilter==="all" || !!x.r.payment === (paymentFilter==="paid")),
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
  const save = async (r: Receipt, reset = false, paymentChange = false) => {
    const ref = doc(
      db,
      "nsFeeLiveReceipts",
      `${r.childId}_${r.year}-${String(r.month).padStart(2, "0")}`,
    );
    await runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      if ((s.data()?.revision || 0) !== r.revision)
        throw new Error("Phiếu đã thay đổi. Mở lại để sửa.");
      if (s.exists() && ![42,43,44,50].includes(s.data()?.calculationVersion)) throw new Error("Có phiếu phiên bản cũ trùng ID. Cần sao lưu và chuyển dữ liệu trước khi lưu hoặc lấy lại.");
      if (!reset && r.calculationVersion===50 && r.items.some(i=>i.type==="deduction" && /bán trú|học nhóm/i.test(i.label))) throw new Error("Không khấu trừ học phí bán trú.");
      if (s.data()?.payment && !paymentChange) throw new Error("Phiếu đã nộp. Hủy xác nhận trước khi chỉnh sửa.");
      if (paymentChange && !admin) throw new Error("Không có quyền xác nhận.");
      if (paymentChange && !!s.data()?.payment === !!r.payment) throw new Error("Trạng thái đã thay đổi. Vui lòng mở lại.");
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
        ...(paymentChange ? {paymentUpdatedAt:serverTimestamp(),paymentUpdatedBy:user?.id || ""} : {}),
      }, {merge:true});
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
        source.daily, source.prior,
      );
      const relevant = ["hourly", "boarding", "meal"];
      const items = base.items
        .filter((i) => relevant.includes(i.type))
        .map((i) => old.items.find((x) => x.type === i.type) || i)
        .concat(old.items.filter((i) => !relevant.includes(i.type)));
      return { ...old, feeType: base.feeType, reconciliation: base.reconciliation, items, totalFee: total(items) };
    });
  const open = (r: Receipt) =>
    F({ ...r, items: r.items.map((i) => ({ ...i })) });
  const exportOne = async (r: Receipt) => {
    if (!cfg || !canExport(r))
      throw new Error("Không thể xuất phiếu: " + r.childName);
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
            Học phí tháng {target.month}/{target.year}
          </h1>
          <span>Đối soát tháng {month}/{year} · {studyDays(year,month)} ngày → Thu tháng {target.month}/{target.year} · {studyDays(target.year,target.month)} ngày</span>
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
                Đối soát T{i + 1}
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
      {showSummary ? (
        <FeeSummaryPage
          receipts={rows.map(({ r }) => r)}
          avatars={Object.fromEntries(rows.map(({ c }) => [c.id, c.avatar || ""]))}
          year={target.year}
          month={target.month}
          ready={ready && !!cfg}
          busy={busy}
          onBack={() => setShowSummary(false)}
          onEdit={open}
          onPayment={openPayment}
        />
      ) : (
      <>
      <section className="nsfee-stats">
        <div>
          <span className="nsfee-stat-label"><Users size={18}/> Danh sách trẻ</span><strong>{rows.length}</strong>
        </div>
        <div>
          <span className="nsfee-stat-label"><CircleCheck size={18}/> Đã nộp / Tổng số trẻ</span>
          <strong>{rows.filter(x=>!!x.r.payment).length} / {rows.length}</strong>
        </div>
        <div>
          <span className="nsfee-stat-label"><Wallet size={18}/> Tổng phải thu</span>
          <strong>{money(rows.reduce((s, x) => s + x.r.totalFee, 0))} đ</strong>
        </div>
      <div><span className="nsfee-stat-label"><CircleDollarSign size={18}/> Đã thu</span><strong>{money(rows.reduce((sum,x)=>sum+(x.r.payment?.amount||0),0))} đ</strong></div>
        <div><span className="nsfee-stat-label"><Clock size={18}/> Chưa thu</span><strong>{money(rows.filter(x=>!x.r.payment&&!x.r.legacyConflict).reduce((sum,x)=>sum+x.r.totalFee,0))} đ</strong></div>
      </section>
      <div className="nsfee-actions">
        <select aria-label="Trạng thái thanh toán" value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)}><option value="all">Tất cả</option><option value="paid">Đã nộp</option><option value="unpaid">Chưa nộp</option></select>
        <input
          placeholder="Tìm tên trẻ"
          value={search}
          onChange={(e) => S(e.target.value)}
        />
        <button disabled={busy} onClick={() => setShowSummary(true)}>
          Tổng hợp học phí
        </button>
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
                (x) => canExport(x.r),
              );
              if (!eligible.length)
                throw new Error("Không có phiếu đủ dữ liệu");
              const zip = new JSZip();
              for (const x of eligible)
                zip.file(filename(x.r), await receipt(x.r));
              download(
                await zip.generateAsync({ type: "blob", compression: "STORE" }),
                `HocPhi_${targetPeriod}.zip`,
              );
              if (eligible.length !== rows.length)
                E(
                  `Đã bỏ qua ${rows.length - eligible.length} phiếu có tổng âm hoặc trùng ID cũ.`,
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
                Điểm danh T{month}: {a.hours} giờ · {a.boarding} BT
              </p>
              {r.legacyConflict && <p className="nsfee-warning">Trùng ID phiếu cũ — chưa ghi đè. Cần sao lưu và chuyển dữ liệu.</p>}
              {r.revision > 0 && !r.legacyConflict && (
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
                  <b className={i.type === "deduction" ? "nsfee-deduction" : ""}>{money(amount(i))}</b>
                </div>
              ))}
            </div>
            <div className="nsfee-summary"><span>Tổng thu: {money(total(r.items.filter(i=>i.type!=="deduction")))} đ</span>{total(r.items.filter(i=>i.type==="deduction")) < 0 && <span className="nsfee-deduction">Tổng khấu trừ: {money(-total(r.items.filter(i=>i.type==="deduction")))} đ</span>}</div>
            <div className="nsfee-total">{money(r.totalFee)} đ</div>
            <label className={"nsfee-payment "+(r.payment?"is-paid":"")}><input type="checkbox" checked={!!r.payment} disabled={busy||!cfg||!canExport(r)} onChange={()=>openPayment(r)}/><span className="nsfee-check-icon" aria-hidden="true">{r.payment?<SquareCheck size={21}/>:<Square size={21}/>}</span><span>Đã nộp{r.payment&&<small><CalendarDays size={13}/> {r.payment.date} · {r.payment.method==="cash"?"Tiền mặt":"Chuyển khoản"}</small>}</span></label>
            <div className="nsfee-actions">
              <button disabled={busy || !!r.legacyConflict || !!r.payment} onClick={() => open(r)}>
                Sửa
              </button>
              <button
                disabled={busy || !!r.legacyConflict}
                onClick={() =>
                  run(async () => P(URL.createObjectURL(await receipt(r))))
                }
              >
                Xem
              </button>
              <button
                disabled={!cfg || busy || !canExport(r)}
                onClick={() => run(() => exportOne(r))}
              >
                PNG
              </button>
              {r.revision > 0 && !r.legacyConflict && !r.payment && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Xóa phiếu đã lưu và tính lại theo điểm danh tháng đối soát, lịch tháng kế tiếp?",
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
      </>
      )}
      {showSummary && !cfg && configLoaded && <p className="nsfee-warning">Chưa có cấu hình học phí. Quay lại phiếu học phí để thiết lập.</p>}
      {showSummary && error && <pre role="alert">{error}</pre>}
      {payment && (
        <div className="nsfee-overlay">
          <section role="dialog" aria-modal="true" aria-label="Xác nhận thanh toán" className="nsfee-payment-dialog">
            <h2 className="nsfee-pay-title"><span className={"nsfee-pay-emblem "+(payment.r.payment?"is-undo":"")}>{payment.r.payment?<Undo2 size={24}/>:<Wallet size={24}/>}</span>{payment.r.payment?"Hủy xác nhận đã nộp":"Xác nhận đã nộp học phí"}</h2>
            <p>{payment.r.childName} · Tháng {payment.r.billingMonth ?? target.month}/{payment.r.billingYear ?? target.year}</p>
            <h3 className="nsfee-pay-amount">{money(payment.r.totalFee)} đ</h3>
            {payment.r.payment ? <p>Hủy xác nhận sẽ chuyển phiếu về Chưa nộp. Phiếu học phí vẫn được giữ nguyên.</p> : <>
              <label><span className="nsfee-stat-label"><CalendarDays size={16}/> Ngày nộp</span><input type="date" value={payment.date} disabled={busy} onChange={e=>setPayment({...payment,date:e.target.value})}/></label>
              <label><span className="nsfee-stat-label"><CreditCard size={16}/> Hình thức</span><select value={payment.method} disabled={busy} onChange={e=>setPayment({...payment,method:e.target.value})}><option value="transfer">Chuyển khoản</option><option value="cash">Tiền mặt</option></select></label>
              <label>Ghi chú<input value={payment.note} maxLength={500} disabled={busy} onChange={e=>setPayment({...payment,note:e.target.value})}/></label>
              {payment.r.reconciliation?.needsReview && payment.r.revision===0 && <p>Vui lòng kiểm tra đối soát và khoản trừ trước khi xác nhận. Xác nhận sẽ lưu phiếu hiện tại.</p>}
            </>}
            {error&&<p role="alert">{error}</p>}
            <div className="nsfee-actions"><button className="nsfee-pay-close" disabled={busy} onClick={()=>setPayment(null)}>Đóng</button><button className={payment.r.payment?"nsfee-pay-undo":"nsfee-pay-confirm"} disabled={busy||(!payment.r.payment&&!payment.date)} onClick={()=>run(async()=>{
              const r=payment.r;
              await save({...r,payment:r.payment?null:{date:payment.date,method:payment.method,note:payment.note.trim(),amount:total(r.items),confirmedBy:user?.id||""}},false,true);
              setPayment(null);
            })}>{busy?"Đang lưu…":payment.r.payment?"Hủy xác nhận":"Xác nhận đã nộp"}</button></div>
          </section>
        </div>
      )}
      {edit && (
        <div className="nsfee-overlay">
          <section className="nsfee-edit-dialog" role="dialog" aria-label="Chỉnh sửa phiếu">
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
                <b className={i.type === "deduction" ? "nsfee-deduction" : ""}>{money(amount(i))}</b>
                <button
                  onClick={() =>
                    F({ ...edit, items: edit.items.filter((_, j) => j !== n) })
                  }
                >
                  Xóa khoản
                </button>
              </div>
            ))}
            <div className="nsfee-edit-add">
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
            <button disabled={edit.items.length>=20} onClick={()=>F({...edit,items:[...edit.items,item("deduction",`Trừ giờ T${month}/${year}`,1,cfg?.hourlyRate||0)]})}>+ Trừ giờ</button><button disabled={edit.items.length>=20} onClick={()=>F({...edit,items:[...edit.items,item("deduction",`Trừ tiền ăn T${month}/${year}`,1,cfg?.mealRate||0)]})}>+ Trừ tiền ăn</button></div>
            <h3>{money(total(edit.items))} đ</h3>
            <div className="nsfee-edit-footer">
              <button disabled={!cfg || busy || !canExport(edit)} onClick={() => run(() => exportOne(edit))}>Tải PNG</button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (edit.revision === 0 && edit.reconciliation?.needsReview && !window.confirm("Xác nhận đã kiểm tra điểm danh, số lượng và khoản trừ thủ công?")) return;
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
              Áp dụng cho mọi phiếu chưa lưu. Khoản trừ chung cũ không áp dụng V4; khấu trừ theo đối soát từng trẻ.
            </p>
            {(Object.keys(configLabels) as (keyof FeeConfig)[]).filter(k=>k!=="deductionFee").map((k) => (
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
                    
                    await setDoc(doc(db, "feeConfigs", "default"), {
                      ...configEdit,
                      deductionFee: 0,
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
