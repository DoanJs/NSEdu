import { Square, SquareCheck, ArrowLeft, Search, Users, FileCheck, Wallet, Download, UserRound, CircleCheck, Clock } from "lucide-react";
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Receipt, amount, total } from '../other/calculation';
import { money } from '../other/receipt';
import './FeeSummaryPage.css';

type Props = { receipts: Receipt[]; avatars: Record<string, string>; year: number; month: number; ready: boolean; busy: boolean; onBack: () => void; onEdit: (r: Receipt) => void; onPayment: (r:Receipt)=>void };
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g,'d');
const valid = (r: Receipt) => !r.legacyConflict && total(r.items) >= 0;
export default function FeeSummaryPage({ receipts, avatars, year, month, ready, busy, onBack, onEdit, onPayment }: Props) {
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(false);
  const [error, setError] = useState('');
  const rows = useMemo(() => receipts.map(r => ({ r, gross: r.items.filter(i=>i.type!=='deduction').reduce((s,i)=>s+amount(i),0), deduction: -r.items.filter(i=>i.type==='deduction').reduce((s,i)=>s+amount(i),0), net: total(r.items) })), [receipts]);
  const visible = rows.filter(x=>normalize(x.r.childName).includes(normalize(search.trim())));
  const sum = rows.filter(x=>valid(x.r)).reduce((s,x)=>s+x.net,0);
  const paid = rows.filter(x=>valid(x.r)&&x.r.payment).reduce((s,x)=>s+(x.r.payment?.amount ?? 0),0);
  const deductions = rows.filter(x=>valid(x.r)).reduce((s,x)=>s+x.deduction,0);
  const invalid = rows.filter(x=>!valid(x.r)).length;
  const exportExcel = () => {
    setError('');
    try {
      if (!ready || busy || invalid || !rows.length) return;
      const title = `BẢNG HỌC PHÍ THÁNG ${month}/${year}`;
      const headers = detail ? ['STT','Nội dung','Tổng khoản thu','Khấu trừ','Số tiền'] : ['STT','Nội dung','Số tiền'];
      headers.push('Trạng thái','Ngày nộp');
      const data = rows.map((x,i)=>[...(detail?[i+1,x.r.childName,x.gross,x.deduction,x.net]:[i+1,x.r.childName,x.net]),x.r.payment?'Đã nộp':'Chưa nộp',x.r.payment?.date||'']);
      const footer = detail ? ['', 'TỔNG CỘNG', rows.reduce((s,x)=>s+x.gross,0), deductions,sum] : ['', 'TỔNG CỘNG',sum];
      const ws = XLSX.utils.aoa_to_sheet([[title],headers,...data,footer]);
      ws['!merges']=[{s:{r:0,c:0},e:{r:0,c:headers.length-1}}];
      ws['!cols']=[{wch:8},{wch:32},...headers.slice(2).map(()=>({wch:20}))];
      ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:1,c:0},e:{r:rows.length+1,c:headers.length-1}})};
      for(let r=2;r<=rows.length+2;r++) for(let c=2;c<headers.length-2;c++){const cell=ws[XLSX.utils.encode_cell({r,c})];if(cell)cell.z='#,##0';}
      const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Học phí');
      XLSX.writeFile(wb,`BangHocPhi_${year}_${String(month).padStart(2,'0')}.xlsx`);
    } catch(e) {setError(e instanceof Error?e.message:String(e));}
  };
  return <section className="nsfeesummary">
    <div className="nsfs-heading"><div><h2>Tổng hợp học phí</h2><small>Tháng {month}/{year} · Theo dõi thu học phí</small></div></div>
    <div className="nsfs-stats">
      <div className="nsfs-blue"><span><Users size={18}/> Học sinh</span><strong>{rows.length}</strong></div>
      <div className="nsfs-purple"><span><FileCheck size={18}/> Đã lưu phiếu</span><strong>{rows.filter(x=>x.r.revision>0&&!x.r.legacyConflict).length}</strong></div>
      <div className="nsfs-teal"><span><Wallet size={18}/> Tổng phải thu hợp lệ</span><strong>{money(sum)} đ</strong></div>
      <div className="nsfs-green"><span><CircleCheck size={18}/> Đã thu</span><strong>{money(paid)} đ</strong></div>
      <div className="nsfs-orange"><span><Clock size={18}/> Còn phải thu</span><strong>{money(sum-paid)} đ</strong></div>
    </div>
    <div className="nsfs-tools"><button className="nsfs-back" onClick={onBack}><ArrowLeft size={17}/> Phiếu học phí</button><div className="nsfs-search"><Search size={17}/><input aria-label="Tìm học sinh" placeholder="Tìm tên học sinh" value={search} onChange={e=>setSearch(e.target.value)}/></div><label><input type="checkbox" checked={detail} onChange={e=>setDetail(e.target.checked)}/> Chi tiết khoản thu</label><button className="nsfs-export" disabled={!ready||busy||!!invalid||!rows.length} onClick={exportExcel}><Download size={17}/> Xuất Excel cả tháng</button></div>
    {error&&<p role="alert">{error}</p>}{!!invalid&&<p role="alert">Có {invalid} phiếu tổng âm hoặc xung đột ID. Hãy xử lý trước khi xuất Excel.</p>}
    <div className="nsfs-table"><table><thead><tr><th>STT</th><th>Học sinh</th>{detail&&<><th>Khoản thu</th><th>Khấu trừ</th></>}<th>Số tiền</th><th>Đã nộp</th></tr></thead><tbody>{visible.map((x,i)=><tr key={x.r.childId}><td className="nsfs-index">{i+1}</td><td className="nsfs-child"><div className="nsfs-person"><span className="nsfs-avatar"><UserRound size={19}/>{avatars[x.r.childId]&&<img src={avatars[x.r.childId]} alt="" loading="lazy" decoding="async" onError={e=>{e.currentTarget.style.display="none"}}/>}</span><div><button className="nsfs-name" disabled={!ready||busy||!!x.r.legacyConflict||!!x.r.payment} onClick={()=>onEdit(x.r)}>{x.r.childName}</button>{!valid(x.r)&&<small>Phiếu cần xử lý</small>}</div></div></td>{detail&&<><td className="nsfs-detail" data-label="Khoản thu">{money(x.gross)}</td><td className="nsfs-detail" data-label="Khấu trừ">{x.deduction?money(x.deduction):'—'}</td></>}<td className="nsfs-net" data-label="Số tiền">{money(x.net)}</td><td className="nsfs-payment"><label className={"nsfee-summary-check "+(x.r.payment?"is-paid":"")}><input aria-label={"Đã nộp "+x.r.childName} type="checkbox" checked={!!x.r.payment} disabled={!ready||busy||!valid(x.r)} onChange={()=>onPayment(x.r)}/><span aria-hidden="true">{x.r.payment?<SquareCheck size={21}/>:<Square size={21}/>}</span><span className="nsfs-mobile-label">Đã nộp</span></label></td></tr>)}</tbody><tfoot><tr><td colSpan={detail?4:2}>Tổng danh sách đang xem</td><td>{money(visible.reduce((s,x)=>s+x.net,0))}</td><td/></tr></tfoot></table></div>
    {!ready?<p>Đang tải dữ liệu…</p>:!visible.length?<p>Không có học sinh phù hợp.</p>:null}<small>Excel xuất toàn bộ danh sách tháng, không phụ thuộc ô tìm kiếm. Phiếu chưa lưu là số dự tính hiện tại.</small>
  </section>;
}
