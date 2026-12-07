export type Line={id:string;label:string;kind:'income'|'deduction';value:number};
export type Teacher={id:string;name:string;avatar?:string;position?:string};
export type Salary={teacherId:string;teacherName:string;position:string;period:string;lines:Line[];revision:number;paidAmount:number|null};
export const defaults:Line[]=['Lương','Chuyên cần','Trách nhiệm','Ngoài giờ','Hỗ trợ khác','BHXH'].map((label,i)=>({id:`s${i+1}`,label,kind:i<5?'income':'deduction',value:[5000000,100000,100000,0,0,0][i]}));
// One calculation for cards, payment, PNG and Excel. Never concatenate amounts.
export function totals(r:Salary){
 let income=0,deduction=0;
 for(const l of r.lines){
  const value=Number(l.value);
  if(!Number.isSafeInteger(value)||value<0||value>100000000000) return {income:NaN,deduction:NaN,net:NaN};
  if(l.kind==='income') income+=value;
  else if(l.kind==='deduction') deduction+=value;
  else return {income:NaN,deduction:NaN,net:NaN};
 }
 return {income,deduction,net:income-deduction};
}
export const income=(r:Salary)=>totals(r).income;
export const deduction=(r:Salary)=>totals(r).deduction;
export const net=(r:Salary)=>totals(r).net;
export const money=(n:number)=>n.toLocaleString('vi-VN');
export const validLines=(ls:Line[])=>ls.length>0&&ls.length<=40&&new Set(ls.map(l=>l.id)).size===ls.length&&ls.every(l=>l.id&&l.label.trim()&&['income','deduction'].includes(l.kind)&&Number.isSafeInteger(l.value)&&l.value>=0&&l.value<=100000000000);
export const valid=(r:Salary)=>validLines(r.lines)&&net(r)>=0;
export const draft=(t:Teacher,period:string,lines:Line[]):Salary=>({teacherId:t.id,teacherName:t.name,position:t.position||'Giáo viên can thiệp',period,lines:lines.map(l=>({...l})),revision:0,paidAmount:null});
