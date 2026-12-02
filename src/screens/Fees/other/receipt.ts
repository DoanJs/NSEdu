import logo from './logo.webp';
import top from './receipt-top.png';
import bottom from './receipt-bottom.webp';
import right from './receipt-right.png';
import {amount,total,Receipt} from './calculation';
export const money=(n:number)=>Number(n||0).toLocaleString('vi-VN');
const cache:Record<string,Promise<HTMLImageElement>>={};
function load(src:string){return cache[src]||(cache[src]=new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src;}).catch(e=>{delete cache[src];throw e;}));}
export function words(n:number):string {
 const digits=['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín'];
 const units=['','nghìn','triệu','tỷ','nghìn tỷ','triệu tỷ'];
 n=Math.round(n);if(!Number.isSafeInteger(n)||n<0)return money(n)+' đồng';if(!n)return 'Không đồng';
 const groups:number[]=[];while(n){groups.push(n%1000);n=Math.floor(n/1000);}
 const parts:string[]=[];for(let j=groups.length-1;j>=0;j--){const g=groups[j];if(!g)continue;const h=Math.floor(g/100),t=Math.floor(g/10)%10,u=g%10;const a:string[]=[];if(h||j<groups.length-1)a.push(digits[h],'trăm');if(t>1)a.push(digits[t],'mươi');else if(t===1)a.push('mười');else if(u&&a.length)a.push('lẻ');if(u)a.push(u===1&&t>1?'mốt':u===5&&t>0?'lăm':digits[u]);if(units[j])a.push(units[j]);parts.push(a.join(' '));}const s=parts.join(' ')+' đồng';return s.charAt(0).toUpperCase()+s.slice(1);
}
export async function receipt(r:Receipt):Promise<Blob>{
 const [mark,leaf,foot,corner]=await Promise.all([load(logo),load(top),load(bottom),load(right)]);
 const deductionTotal=total(r.items.filter(i=>i.type==='deduction'));
 const c=document.createElement('canvas'),w=1080,h=1450+Math.max(3,r.items.length)*62-(deductionTotal<0?0:38);c.width=w*2;c.height=h*2;const x=c.getContext('2d')!;x.scale(2,2);
 const green='#173f24',pale='#edf4e2';x.fillStyle='#fff';x.fillRect(0,0,w,h);
 x.drawImage(leaf,0,0,340,202);x.drawImage(corner,620,0,460,180);x.drawImage(foot,0,h-116,w,116);
 const rect=(a:number,b:number,ww:number,hh:number,color:string)=>{x.fillStyle=color;x.fillRect(a,b,ww,hh);};
 const roundedPath=(a:number,b:number,ww:number,hh:number,radius:number)=>{const k=Math.min(radius,ww/2,hh/2);x.beginPath();x.moveTo(a+k,b);x.arcTo(a+ww,b,a+ww,b+hh,k);x.arcTo(a+ww,b+hh,a,b+hh,k);x.arcTo(a,b+hh,a,b,k);x.arcTo(a,b,a+ww,b,k);x.closePath();};
 const round=(a:number,b:number,ww:number,hh:number,radius:number,color:string,stroke?:string)=>{roundedPath(a,b,ww,hh,radius);x.fillStyle=color;x.fill();if(stroke){x.strokeStyle=stroke;x.lineWidth=1.5;x.stroke();}};
 const text=(s:unknown,a:number,b:number,size=24,color=green,bold=false,align:CanvasTextAlign='left',max=980,font='Arial')=>{x.font=`${bold?'bold ':''}${size}px ${font}`;x.fillStyle=color;x.textAlign=align;x.fillText(String(s),a,b,max);};
 x.drawImage(mark,480,8,120,120);text('TRUNG TÂM HỖ TRỢ PHÁT TRIỂN',540,145,30,green,true,'center');text('GIÁO DỤC HOÀ NHẬP NGÔI SAO',540,181,30,green,true,'center');text('Số nhà 028, Đường Nguyễn Thái Bình, Phường Tân Phong, TP Lai Châu',540,220,23,'#222',false,'center');text('Điện thoại  0373123028',540,254,23,'#222',false,'center');
 round(110,300,860,96,46,pale);
 // Draw the entire NFC string in one call; never split Vietnamese glyphs.
 text('PHIẾU THU HỌC PHÍ'.normalize('NFC'),540,365,58,green,true,'center',820,'Times New Roman, Georgia, serif');
 text(`Tháng ${r.billingMonth??r.month} năm ${r.billingYear??r.year}`,540,425,28,'#222',false,'center');round(50,466,980,58,29,pale);text('Họ và tên học sinh',75,503,25,'#222');text(r.childName,340,503,32,green,true,'left',665);
 const cols=[42,122,430,565,700,900,1038];const headers=['STT','Chi tiết','SL','Đơn giá','Thành tiền','Ghi chú'];let y=550;const tableHeight=60+r.items.length*62;x.save();roundedPath(42,y,996,tableHeight,22);x.clip();rect(42,y,996,60,'#35632e');headers.forEach((s,i)=>text(s,(cols[i]+cols[i+1])/2,y+38,23,'#fff',true,'center',cols[i+1]-cols[i]-10));y+=60;
 r.items.forEach((v,i)=>{rect(42,y,996,62,i%2?pale:'#fafcf8');const vals=[i+1,v.label,v.quantity,money(v.unitPrice),money(amount(v)),v.note||''];vals.forEach((s,j)=>text(s,j===1?cols[j]+12:(cols[j]+cols[j+1])/2,y+39,j===4?27:23,j===4?(v.type==='deduction'?'#a12e3e':green):'#222',j===4,j===1?'left':'center',cols[j+1]-cols[j]-18));x.strokeStyle='#cbd7bf';x.lineWidth=1;cols.forEach(a=>{x.beginPath();x.moveTo(a,y);x.lineTo(a,y+62);x.stroke();});x.strokeRect(42,y,996,62);y+=62;});x.restore();roundedPath(42,550,996,tableHeight,22);x.strokeStyle='#b6c8a6';x.lineWidth=1.5;x.stroke();
 y+=30;text('Tổng khoản thu',75,y+24,25,green,true);text(money(total(r.items.filter(i=>i.type!=='deduction')))+' đ',1000,y+24,26,green,true,'right');if(deductionTotal<0){y+=38;text('Tổng khấu trừ',75,y+24,25,'#762431',true);text(money(deductionTotal)+' đ',1000,y+24,26,'#762431',true,'right');}y+=45;round(52,y,976,72,36,pale);round(650,y,378,72,36,'#762431');text('Tổng số tiền phải thu',85,y+47,32,green,true);text(money(total(r.items))+' đ',839,y+49,40,'#fff',true,'center',350);y+=94;round(52,y,976,54,27,pale);text('Bằng chữ:',75,y+35,25,green,true);text(words(total(r.items))+'.',230,y+35,25,'#222',false,'left',775);y+=82;
 round(52,y,976,100,22,'#f1f6eb','#c4d3b5');x.strokeStyle='#8ba47c';x.lineWidth=1.5;x.beginPath();x.moveTo(535,y+20);x.lineTo(535,y+80);x.stroke();// Bank icon: vector strokes, independent of fonts and external images.
 x.save();x.translate(86,y+18);x.strokeStyle='#467c36';x.lineWidth=3.2;x.lineJoin='round';x.lineCap='round';
 x.beginPath();x.moveTo(2,21);x.lineTo(34,1);x.lineTo(66,21);x.closePath();x.stroke();
 x.beginPath();x.arc(34,13,3.5,0,Math.PI*2);x.stroke();
 x.strokeRect(7,24,54,6);
 [12,29,46].forEach(a=>x.strokeRect(a,30,9,27));
 x.strokeRect(7,57,54,5);x.strokeRect(2,62,64,5);x.restore();
 text('CHUYỂN KHOẢN',176,y+37,25,green,true,'left',335);text('2200205935420',176,y+76,34,green,true,'left',335);text('Agribank',565,y+37,27,'#222');text('Nguyễn Thị Thơm',565,y+76,27,'#222');y+=145;
 const d=new Date();text(`Lai Châu, ngày ${d.getDate()} tháng ${d.getMonth()+1} năm ${d.getFullYear()}`,1020,y,25,'#222',false,'right');y+=52;text('Người quản lý',280,y,27,green,true,'center');text('Người nộp tiền',800,y,27,green,true,'center');text('(Ký, ghi rõ họ tên)',280,y+34,22,'#222',false,'center');text('(Ký, ghi rõ họ tên)',800,y+34,22,'#222',false,'center');text('Nguyễn Thị Hương',280,y+132,28,green,true,'center');
 return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Không xuất được ảnh')),'image/png'));
}
export function download(b:Blob,name:string){const url=URL.createObjectURL(b);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export const filename=(r:Receipt)=>`HocPhi_${r.billingYear??r.year}_${String(r.billingMonth??r.month).padStart(2,'0')}_${String(r.childName).replace(/[\\/:*?"<>|\x00-\x1F]/g,'_')}_${r.childId}.png`;
