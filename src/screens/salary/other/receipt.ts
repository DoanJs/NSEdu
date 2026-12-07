import logo from "./logo.webp";
import template from "./salary-template.webp";
import {Salary,money,totals,valid} from "./calculation";
export function words(n:number):string {
 const digits=['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín'];
 const units=['','nghìn','triệu','tỷ','nghìn tỷ','triệu tỷ'];
 n=Math.round(n);if(!Number.isSafeInteger(n)||n<0)return money(n)+' đồng';if(!n)return 'Không đồng';
 const groups:number[]=[];while(n){groups.push(n%1000);n=Math.floor(n/1000);}
 const parts:string[]=[];for(let j=groups.length-1;j>=0;j--){const g=groups[j];if(!g)continue;const h=Math.floor(g/100),t=Math.floor(g/10)%10,u=g%10;const a:string[]=[];if(h||j<groups.length-1)a.push(digits[h],'trăm');if(t>1)a.push(digits[t],'mươi');else if(t===1)a.push('mười');else if(u&&a.length)a.push('lẻ');if(u)a.push(u===1&&t>1?'mốt':u===5&&t>0?'lăm':digits[u]);if(units[j])a.push(units[j]);parts.push(a.join(' '));}const s=parts.join(' ')+' đồng';return s.charAt(0).toUpperCase()+s.slice(1);
}
function load(src:string):Promise<HTMLImageElement>{return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('Không tải được ảnh phiếu'));i.src=src;});}
export async function receipt(r:Salary,signature?:string,logoUrl:string=logo):Promise<Blob>{
 const issuedAt=new Date();
 if(!valid(r)) throw Error("Phiếu lương không hợp lệ");
 const amounts=totals(r);
 const [im,sign,brand]=await Promise.all([load(template),signature?load(signature):Promise.resolve(null),load(logoUrl)]);
 // Coordinates follow the original reference, normalized to 1169 x 1279.
 const inc=r.lines.filter(l=>l.kind==='income'),ded=r.lines.filter(l=>l.kind==='deduction');
 if(document.fonts) await document.fonts.ready;
 const height=504+inc.length*34+55+ded.length*38+44+89+349;
 const c=document.createElement('canvas');c.width=2338;c.height=height*2;
 const x=c.getContext('2d');if(!x)throw Error('Canvas không khả dụng');x.scale(2,2);
 const slice=(sx:number,sy:number,sw:number,sh:number,dx:number,dy:number,dw=sw,dh=sh)=>x.drawImage(im,sx*im.width/1169,sy*im.height/1279,sw*im.width/1169,sh*im.height/1279,dx,dy,dw,dh);
 const fill=(a:number,b:number,w:number,h:number,color:string)=>{x.fillStyle=color;x.fillRect(a,b,w,h);};
 const txt=(s:string,a:number,b:number,size=25,bold=false,align:CanvasTextAlign='left',max=900,color='#182019',italic=false)=>{x.font=`${italic?'italic ':''}${bold?'bold ':''}${size}px Arial, Helvetica, sans-serif`;x.fillStyle=color;x.textAlign=align;x.fillText(s.normalize('NFC'),a,b,max);};
 slice(0,0,1169,504,0,0);
 // Replace the old emblem without changing the surrounding artwork.
 fill(539,0,90,86,'#f8f5f0');
 const k=Math.min(78/brand.width,78/brand.height);x.drawImage(brand,584-brand.width*k/2,2,brand.width*k,brand.height*k);
 txt('TRUNG TÂM HỖ TRỢ PHÁT TRIỂN GIÁO DỤC',584,101,23,true,'center',650,'#173c20');
 txt('HÒA NHẬP NGÔI SAO',584,130,29,true,'center',650,'#173c20');
 txt('ĐC: 028, đường Nguyễn Thái Bình, Đông Phong, Lai Châu',584,151,17,false,'center',660);
 txt('Điện thoại: 0373 123 028',584,171,17,false,'center',600);
 fill(518,296,197,29,'#f7f8f0');txt('Tháng: '+r.period.split('-').reverse().join('/'),520,320,26,false,'left',193);
 fill(323,352,308,42,'#f8f6ee');txt(r.teacherName,325,380,27,true,'left',300);
 fill(279,394,352,36,'#f8f6ee');txt(r.position,280,421,25,false,'left',345);
 let y=504,n=0;
 const row=(l:Salary['lines'][number],height:number)=>{fill(0,y,1169,height,'#faf8f7');fill(72,y,1026,height,n%2?'#e8ecdb':'#f8f8f3');fill(195,y,1,height,'#bdc5b8');fill(783,y,1,height,'#bdc5b8');txt(String(++n),138,y+height-8,24,true,'center');txt(l.label,242,y+height-8,25,false,'left',530);txt(money(l.value),1040,y+height-8,25,false,'right',240,l.kind==='deduction'?'#792b35':'#171c16');y+=height;};
 inc.forEach(l=>row(l,34));slice(0,708,1169,55,0,y);fill(790,y+7,295,40,'#e4efce');txt(money(amounts.income),1047,y+36,32,true,'right',255,'#153d1a');y+=55;
 ded.forEach(l=>row(l,38));{fill(72,y,1026,44,"#f5e4e4");txt("Tổng khấu trừ",242,y+31,28,true,"left",530,"#792b35");txt(money(amounts.deduction),1047,y+31,30,true,"right",255,"#792b35");y+=44;}slice(0,841,1169,89,0,y);fill(720,y+10,310,53,'#f8e5ac');txt(money(amounts.net)+' đ',881,y+48,39,true,'center',290,'#101710');y+=89;
 slice(0,930,1169,349,0,y);fill(191,y+10,752,47,'#f6f8ee');txt('Bằng chữ:',193,y+39,26,true,'left',122,'#173c20',true);txt(words(amounts.net),320,y+39,25,false,'left',615,'#172019',true);
 const dateParts=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(issuedAt);
 const part=(type:string)=>dateParts.find(p=>p.type===type)?.value||'';
 fill(600,y+77,460,29,'#faf8f7');txt(`Lai Châu, ngày ${part('day')} tháng ${part('month')} năm ${part('year')}`,998,y+99,22,false,'right',398,'#171717',true);
 txt('Nguyễn Thị Hương',350,y+252,27,true,'center',260);
 if(sign){fill(245,y+179,210,49,'#faf8f7');const scale=Math.min(205/sign.width,48/sign.height);x.drawImage(sign,350-sign.width*scale/2,y+179,sign.width*scale,sign.height*scale);}
 return new Promise((resolve,reject)=>c.toBlob(b=>{c.width=0;c.height=0;b?resolve(b):reject(Error('Không tạo được PNG'));},'image/png'));
}
export function download(b:Blob,name:string){const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
