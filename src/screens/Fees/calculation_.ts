export type Item = {
  type: string;
  label: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  note: string;
};
export type Receipt = {
  childId: string;
  childName: string;
  year: number;
  month: number;
  items: Item[];
  totalFee: number;
  feeType: string;
  revision: number;
  legacyConflict?: boolean;
calculationVersion?: number;
};
export const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
export const amount = (i: Item) =>
  Math.round(num(i.quantity) * num(i.unitPrice)) *
  (i.type === "deduction" ? -1 : 1);
export const total = (items: Item[]) =>
  items.reduce((s, i) => s + amount(i), 0);
export const item = (
  type: string,
  label: string,
  quantity: number,
  unitPrice: number,
): Item => ({
  type,
  label,
  quantity,
  unitPrice,
  amount: Math.round(quantity * unitPrice) * (type === "deduction" ? -1 : 1),
  note: "",
});
export function aggregate(
  children: any[],
  assignments: any[],
  attendance: any[],
  subs: any[],
  year: number,
  month: number,
) {
  const result: Record<string, { hours: number; boarding: number }> =
    Object.create(null);
  children.forEach((c) => {
    result[c.id] = { hours: 0, boarding: 0 };
  });
  const keys = new Set(
    assignments.map((a) => JSON.stringify([a.childId, a.teacherId])),
  );
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const valid = (d: string) =>
    typeof d === "string" &&
    d.startsWith(prefix) &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number(d.slice(-2)) > 0 &&
    Number(d.slice(-2)) <= new Date(year, month, 0).getDate();
  const boardingDates = new Set<string>();
  const add = (id: string, e: any, date: string) => {
    const r = result[id];
    if (!r || !e) return;
    if (e.attendanceType === "boarding") {
      const key = JSON.stringify([id, date]);
      if (!boardingDates.has(key)) {
        boardingDates.add(key);
        r.boarding++;
      }
    } else if (typeof e.hours === "number") r.hours += num(e.hours);
  };
  attendance.forEach((a) => {
    if (!keys.has(JSON.stringify([a.childId, a.teacherId]))) return;
    Object.entries(a.entries || {}).forEach(([d, e]) => {
      if (valid(d)) add(a.childId, e, d);
    });
  });
  subs.forEach((s) => {
    if (s.status === "active" && valid(s.date))
      (s.recipients || []).forEach((r: any) => add(s.childId, r, s.date));
  });
  return result;
}
export type FeeConfig = {
  hourlyRate: number;
  mealRate: number;
  boardingRate: number;
  materialFee: number;
  suppliesFee: number;
  deductionFee: number;
};
export const defaults: FeeConfig = {
  hourlyRate: 130000,
  mealRate: 30000,
  boardingRate: 90000,
  materialFee: 70000,
  suppliesFee: 0,
  deductionFee: 0,
};
export const configLabels: Record<keyof FeeConfig, string> = {
  hourlyRate: "Học phí / giờ",
  mealRate: "Tiền ăn / ngày",
  boardingRate: "Học nhóm / ngày",
  materialFee: "Học liệu / tháng",
  suppliesFee: "Đồ dùng / tháng",
  deductionFee: "Trừ tháng trước",
};
export function getFeeType(a: { hours: number; boarding: number }) {
  return a.boarding > 0 ? (a.hours > 0 ? "combined" : "boarding") : "hourly";
}
export function draft(
  c: any,
  a: { hours: number; boarding: number },
  year: number,
  month: number,
  cfg: FeeConfig,
  type = getFeeType(a),
): Receipt {
  const rows: Item[] = [];
  if (type !== "boarding")
    rows.push(item("hourly", "Học phí theo giờ", a.hours, cfg.hourlyRate));
  if (type !== "hourly") {
    rows.push(
      item("boarding", "Học nhóm / bán trú", a.boarding, cfg.boardingRate),
    );
    rows.push(item("meal", "Tiền ăn", a.boarding, cfg.mealRate));
  }
  if (cfg.materialFee > 0)
    rows.push(item("material", "Phí học liệu", 1, cfg.materialFee));
  if (cfg.suppliesFee > 0)
    rows.push(item("supplies", "Phí đồ dùng", 1, cfg.suppliesFee));
  if (cfg.deductionFee > 0)
    rows.push(item("deduction", "Trừ tiền tháng trước", 1, cfg.deductionFee));
  return {
    childId: c.id,
    childName: c.fullName || c.shortName || c.name || c.id,
    year,
    month,
    feeType: type,
    items: rows,
    totalFee: total(rows),
    revision: 0,
  };
}
