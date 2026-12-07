import JSZip from 'jszip';
import logo from './excel-logo.png';
function column(j:number){let s='';for(let n=j+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
const xml=(s:unknown)=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export async function exportExcel(data:(string|number)[][],year:number,month:number){
 const zip=new JSZip(), ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 const count=Math.max(4,...data.map(r=>r.length)), last=column(count-1), end=data.length+4;
 // Center a compact logo + text block using actual worksheet column widths.
 const widths=Array.from({length:count},(_,i)=>i===0?8:i===1?30:20);
 const px=widths.map(w=>Math.floor(w*7+5));
 const total=px.reduce((a,b)=>a+b,0);
 const textWidth=Math.min(790,total-110);
 const target=Math.max(0,(total-textWidth-90)/2);
 let start=1; while(start<count-1 && px.slice(0,start).reduce((a,b)=>a+b,0)<target+90)start++;
 const left=px.slice(0,start).reduce((a,b)=>a+b,0);
 let stop=start; while(stop<count-1 && px.slice(start,stop+1).reduce((a,b)=>a+b,0)<textWidth)stop++;
 const logoX=Math.max(0,left-82); let logoCol=0, offset=logoX;
 while(logoCol<count-1 && offset>=px[logoCol]){offset-=px[logoCol];logoCol++;}
 const headingStart=column(start), headingEnd=column(stop);
 const response=await fetch(logo);if(!response.ok)throw new Error('Không tải được logo trung tâm');
 zip.file('xl/media/logo.png',await response.arrayBuffer());
 const relationships=(items:string)=>`<Relationships xmlns="${pkg}">${items}</Relationships>`;
 const relationship=(id:number,type:string,target:string)=>`<Relationship Id="rId${id}" Type="${rel}/${type}" Target="${target}"/>`;
 zip.file('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${[['workbook','spreadsheetml.sheet.main'],['worksheets/sheet1','spreadsheetml.worksheet'],['styles','spreadsheetml.styles'],['drawings/drawing1','drawing']].map(([p,t])=>`<Override PartName="/xl/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`);
 zip.file('_rels/.rels',relationships(relationship(1,'officeDocument','xl/workbook.xml')));
 zip.file('xl/workbook.xml',`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Bảng lương" sheetId="1" r:id="rId1"/></sheets></workbook>`);
 zip.file('xl/_rels/workbook.xml.rels',relationships(relationship(1,'worksheet','worksheets/sheet1.xml')+relationship(2,'styles','styles.xml')));
 zip.file('xl/worksheets/_rels/sheet1.xml.rels',relationships(relationship(1,'drawing','../drawings/drawing1.xml')));
 zip.file('xl/drawings/_rels/drawing1.xml.rels',relationships(relationship(1,'image','../media/logo.png')));
 zip.file('xl/drawings/drawing1.xml',`<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}"><xdr:oneCellAnchor><xdr:from><xdr:col>${logoCol}</xdr:col><xdr:colOff>${offset*9525}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>95250</xdr:rowOff></xdr:from><xdr:ext cx="685800" cy="685800"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Logo Ngôi Sao"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
 const font=(size:number,color:string,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Arial"/></font>`;
 const xf=(f:number,fill:number,border:number,num:number,align:string)=>`<xf numFmtId="${num}" fontId="${f}" fillId="${fill}" borderId="${border}" xfId="0" applyAlignment="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
 zip.file('xl/styles.xml',`<styleSheet xmlns="${ns}"><fonts count="5">${font(11,'263238')+font(15,'286342',true)+font(20,'79263E',true)+font(11,'FFFFFF',true)+font(11,'79263E',true)}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['79263E','F6EDF1'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="2"><border/><border>${['left','right','top','bottom'].map(s=>`<${s} style="thin"><color rgb="FFE0D5DA"/></${s}>`).join('')}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">${xf(0,0,0,0,'left')+xf(1,0,0,0,'center')+xf(2,0,0,0,'center')+xf(3,2,1,0,'center')+xf(0,0,1,0,'left')+xf(0,0,1,3,'right')+xf(4,3,1,3,'right')+xf(0,0,1,0,'center')+xf(1,0,0,0,'left')+xf(0,0,0,0,'left')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
 const cell=(ref:string,v:string|number,s:number)=>typeof v==='number'&&Number.isFinite(v)?`<c r="${ref}" s="${s}"><v>${v}</v></c>`:`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
 const top=['TRUNG TÂM HỖ TRỢ PHÁT TRIỂN GIÁO DỤC HÒA NHẬP NGÔI SAO','ĐC: 028, đường Nguyễn Thái Bình, Đông Phong, Lai Châu','Điện thoại: 0373 123 028',`BẢNG LƯƠNG THÁNG ${String(month).padStart(2,'0')} NĂM ${year}`];
 const heading=top.map((v,i)=>`<row r="${i+1}" ht="${[28,17,17,34][i]}" customHeight="1">${cell((i===3?'A':headingStart)+(i+1),v,i===0?8:i===3?2:9)}</row>`).join('');
 const body=data.map((row,i)=>`<row r="${i+5}" ht="${i===0?42:26}" customHeight="1">${row.map((v,j)=>cell(column(j)+(i+5),v,i===0?3:j===0?7:typeof v==='number'?(j===row.length-3?6:5):4)).join('')}</row>`).join('');
 zip.file('xl/worksheets/sheet1.xml',`<worksheet xmlns="${ns}" xmlns:r="${rel}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="8" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/><col min="3" max="${Math.max(4,...data.map(r=>r.length))}" width="20" customWidth="1"/></cols><sheetData>${heading}${body}</sheetData><autoFilter ref="A5:${last}${end}"/><mergeCells count="4">${top.map((_,i)=>`<mergeCell ref="${i===3?'A':headingStart}${i+1}:${i===3?last:headingEnd}${i+1}"/>`).join('')}</mergeCells><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/><drawing r:id="rId1"/></worksheet>`);
 const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`BangLuong_NSEdu_${year}-${String(month).padStart(2,'0')}.xlsx`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
