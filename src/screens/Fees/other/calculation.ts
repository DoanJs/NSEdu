export type Item = {type:string; label:string; quantity:number; unitPrice:number; amount:number; note:string};
export type Payment = { date:string; method:string; note:string; amount:number; confirmedBy:string };
export type Receipt = {payment?:Payment|null;childId:string; childName:string; year:number; month:number; items:Item[]; totalFee:number; feeType:string; revision:number; legacyConflict?:boolean; billingYear?:number; billingMonth?:number; sourceYear?:number; sourceMonth?:number; reconciliation?:Reconciliation; calculationVersion?:number};
export const num=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)&&n>=0?n:0;};
export const amount=(i:Item)=>Math.round(num(i.quantity)*num(i.unitPrice))*(i.type==='deduction'?-1:1);
export const total=(items:Item[])=>items.reduce((s,i)=>s+amount(i),0);
export const item=(type:string,label:string,quantity:number,unitPrice:number):Item=>({type,label,quantity,unitPrice,amount:Math.round(quantity*unitPrice)*(type==='deduction'?-1:1),note:''});
export function aggregate(children:any[],assignments:any[],attendance:any[],subs:any[],year:number,month:number){
 const result:Record<string,{hours:number;boarding:number}>=Object.create(null);
 children.forEach(c=>{result[c.id]={hours:0,boarding:0};});
 const keys=new Set(assignments.map(a=>JSON.stringify([a.childId,a.teacherId])));
 const prefix=`${year}-${String(month).padStart(2,'0')}-`;
 const valid=(d:string)=>typeof d==='string'&&d.startsWith(prefix)&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number(d.slice(-2))>0&&Number(d.slice(-2))<=new Date(year,month,0).getDate();
 const boardingDates=new Set<string>();
 const add=(id:string,e:any,date:string)=>{const r=result[id];if(!r||!e)return;if(e.attendanceType==='boarding'){const key=JSON.stringify([id,date]);if(!boardingDates.has(key)){boardingDates.add(key);r.boarding++;}}else if(typeof e.hours==='number')r.hours+=num(e.hours);};
 attendance.forEach(a=>{if(!keys.has(JSON.stringify([a.childId,a.teacherId])))return;Object.entries(a.entries||{}).forEach(([d,e])=>{if(valid(d))add(a.childId,e,d);});});
 subs.forEach(s=>{if(s.status==='active'&&valid(s.date))(s.recipients||[]).forEach((r:any)=>add(s.childId,r,s.date));});
 return result;
}
export type FeeConfig = {hourlyRate:number;mealRate:number;boardingRate:number;materialFee:number;suppliesFee:number;deductionFee:number};
export const defaults:FeeConfig={hourlyRate:130000,mealRate:30000,boardingRate:90000,materialFee:70000,suppliesFee:0,deductionFee:0};
export const configLabels:Record<keyof FeeConfig,string>={hourlyRate:'Học phí / giờ',mealRate:'Tiền ăn / ngày',boardingRate:'Học nhóm / ngày',materialFee:'Học liệu / tháng',suppliesFee:'Đồ dùng / tháng',deductionFee:'Trừ tháng trước'};
export type Actual = {hours:number;boarding:number};
export type Reconciliation = {sourceDays:number; nextDays:number; expectedHours:number; actualHours:number; expectedBoarding:number; actualBoarding:number; missingHours:number; missingBoarding:number; missingMeals:number; dailyHours:number; needsReview:boolean; sourceClosed:boolean; hasSourceReceipt:boolean; expectedMeals?:number; actualMeals?:number; deductionBasis?:string};
export function nextPeriod(year:number,month:number){return month===12?{year:year+1,month:1}:{year,month:month+1};}
export function previousPeriod(year:number,month:number){return month===1?{year:year-1,month:12}:{year,month:month-1};}
export function studyDays(year:number,month:number){let n=0;for(let d=1;d<=new Date(year,month,0).getDate();d++)if(new Date(year,month-1,d).getDay()!==0)n++;return n;}
export function dailyHours(childId:string,assignments:any[],attendance:any[],subs:any[],year:number,month:number){
 const prefix=`${year}-${String(month).padStart(2,'0')}-`;
 const hourly=new Set<string>(), boarding=new Set<string>();
 const mark=(id:string,e:any)=>{if(e?.attendanceType==='boarding')boarding.add(id);else if(typeof e?.hours==='number'&&e.hours>0)hourly.add(id);};
 attendance.filter(a=>a.childId===childId).forEach(a=>Object.entries(a.entries||{}).forEach(([d,e])=>{if(d.startsWith(prefix))mark(a.teacherId,e);}));
 subs.filter(s=>s.childId===childId&&s.status==='active'&&s.date.startsWith(prefix)).forEach(s=>(s.recipients||[]).forEach((r:any)=>mark(s.originalTeacherId,r)));
 const seen=new Set<string>();let h=0;
 assignments.filter(a=>a.childId===childId).forEach(a=>{if(seen.has(a.teacherId))return;seen.add(a.teacherId);if(hourly.has(a.teacherId)||!boarding.has(a.teacherId))h+=num(a.defaultHours??1);});return h;
}
export function getFeeType(a:{hours:number;boarding:number}){return a.boarding>0?(a.hours>0?'combined':'boarding'):'hourly';}
export function draft(c:any,a:Actual,year:number,month:number,cfg:FeeConfig,type=getFeeType(a),hoursPerDay=0,prior?:Receipt,now=new Date()):Receipt{
 const next=nextPeriod(year,month), sourceDays=studyDays(year,month), nextDays=studyDays(next.year,next.month);
 const sourceClosed=now>=new Date(year,month,1);
 const h=type==='boarding'?0:(num(hoursPerDay)||1);
 const validPrior=!!prior && prior.billingYear===year && prior.billingMonth===month;
 const oldItems=validPrior?prior!.items:[];
 const quantity=(kind:string)=>oldItems.filter(i=>i.type===kind).reduce((s,i)=>s+num(i.quantity),0);
 const expectedHours=validPrior?quantity('hourly'):(type==='boarding'?0:h*sourceDays),expectedBoarding=validPrior?quantity('boarding'):(type==='hourly'?0:sourceDays),expectedMeals=validPrior?quantity('meal'):expectedBoarding;
 const diff=(expected:number,actual:number)=>Math.max(0,Math.round((expected-actual)*10000)/10000);
 const missingHours=diff(expectedHours,a.hours),missingMeals=diff(expectedMeals,a.boarding);
 const rows:Item[]=[];
 if(type!=='boarding')rows.push(item('hourly','Học phí theo giờ',h*nextDays,cfg.hourlyRate));
 if(type!=='hourly'){rows.push(item('boarding','Học nhóm / bán trú',nextDays,cfg.boardingRate));rows.push(item('meal','Tiền ăn',nextDays,cfg.mealRate));}
 if(cfg.materialFee>0)rows.push(item('material','Phí học liệu',1,cfg.materialFee));
 if(cfg.suppliesFee>0)rows.push(item('supplies','Phí đồ dùng',1,cfg.suppliesFee));
 // Use previous charges when available, otherwise estimate from source schedule. Never refund boarding fees.
 const hasAttendance=a.hours>0||a.boarding>0;
 const ambiguousRate=['hourly','meal'].some(k=>new Set(oldItems.filter(i=>i.type===k&&i.quantity>0).map(i=>i.unitPrice)).size>1);
 const needsReview=!validPrior||!hasAttendance||!sourceClosed||ambiguousRate||hoursPerDay<=0&&type!=='boarding';
 if(sourceClosed&&hasAttendance){
  const refund=(kind:string,label:string,q:number)=>{
   const rates=validPrior?Array.from(new Set(oldItems.filter(i=>i.type===kind&&i.quantity>0).map(i=>i.unitPrice))):[kind==='hourly'?cfg.hourlyRate:cfg.mealRate];
   if(q>0&&rates.length===1&&rates[0]>0)rows.push(item('deduction',`${label} T${month}/${year}`,q,rates[0]));
  };
  refund('hourly','Trừ giờ',missingHours);
  refund('meal','Trừ tiền ăn',missingMeals);
 }
 return {childId:c.id,childName:c.fullName||c.shortName||c.name||c.id,year,month,billingYear:next.year,billingMonth:next.month,sourceYear:year,sourceMonth:month,calculationVersion:50,feeType:type,items:rows,totalFee:total(rows),revision:0,reconciliation:{sourceDays,nextDays,expectedHours,actualHours:a.hours,expectedBoarding,actualBoarding:a.boarding,missingHours,missingBoarding:0,missingMeals,dailyHours:h,needsReview,sourceClosed,hasSourceReceipt:validPrior,expectedMeals,actualMeals:a.boarding,deductionBasis:validPrior?'priorReceipt':'estimatedSchedule'}};
}
