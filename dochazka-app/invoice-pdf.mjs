import {pdfTextLines, parsePohodaOrder, czechDate, money} from './invoice-core.mjs?v=texty-1';

const vendor = name => new URL('./invoice-vendor/'+name, import.meta.url).href;
let pdfLib, jsPdfLib, fontPromise;
async function pdfReader() {
  if (!pdfLib) pdfLib = import(vendor('pdf.min.mjs')).catch(()=>{pdfLib = null; throw new Error('Čtečku PDF se nepodařilo načíst.');});
  const lib = await pdfLib;
  lib.GlobalWorkerOptions.workerSrc = vendor('pdf.worker.min.mjs');
  return lib;
}
export async function readOrder(file) {
  if (!file || !/\.pdf$/i.test(file.name) || file.size === 0 || file.size > 5 * 1024 * 1024) throw new Error('Vyberte PDF do 5 MB.');
  const lib = await pdfReader();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let task;
  try {
    task = lib.getDocument({data:bytes, isEvalSupported:false, useWasm:false, disableFontFace:true,
      useSystemFonts:false, stopAtErrors:true, isOffscreenCanvasSupported:false});
    const pdf = await task.promise;
    if (pdf.numPages > 5) throw new Error('Lze načíst nejvýše 5 stran z jednoho souboru.');
    const pages = [];
    for (let i=1;i<=pdf.numPages;i++) {
      const page = await pdf.getPage(i);
      pages.push(pdfTextLines((await page.getTextContent()).items));
      page.cleanup();
    }
    if (!pages.some(p=>p.length>3)) throw new Error('PDF je pravděpodobně sken bez čitelného textu. Zadejte položku ručně.');
    return parsePohodaOrder(pages);
  } catch(error) {
    if (error?.name === 'PasswordException') throw new Error('PDF je uzamčené heslem. Použijte odemčenou kopii nebo zadejte položku ručně.');
    if (error?.name !== 'Error') throw new Error('Neplatné nebo poškozené PDF. Zadejte položku ručně.');
    throw error;
  } finally { if (task) await task.destroy().catch(()=>{}); }
}
async function pdfWriter() {
  if (!jsPdfLib) jsPdfLib = new Promise((resolve,reject)=>{
    const el = document.createElement('script');
    el.src = vendor('jspdf.umd.min.js');
    el.onload = ()=>globalThis.jspdf?.jsPDF ? resolve(globalThis.jspdf.jsPDF) : reject(new Error('Tvorbu PDF se nepodařilo načíst.'));
    el.onerror = ()=>{el.remove();reject(new Error('Tvorbu PDF se nepodařilo načíst.'));};
    document.head.append(el);
  }).catch(e=>{jsPdfLib = null; throw e;});
  if (!fontPromise) fontPromise = fetch(vendor('DejaVuSans.ttf')).then(async r=>{
    if (!r.ok) throw new Error('Písmo pro PDF se nepodařilo načíst.');
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i=0;i<bytes.length;i+=0x4000) bin += String.fromCharCode(...bytes.subarray(i,i+0x4000));
    return btoa(bin);
  }).catch(e=>{fontPromise = null; throw e;});
  return Promise.all([jsPdfLib,fontPromise]);
}

export async function buildInvoicePdf({profile:p, meta:m, rows, total}) {
  const [JsPdf,font] = await pdfWriter();
  const pdf = new JsPdf({format:'a4', unit:'mm', compress:true, putOnlyUsedFonts:true});
  pdf.addFileToVFS('DejaVuSans.ttf', font);
  pdf.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
  pdf.setFont('DejaVuSans');
  pdf.setProperties({title:'Faktura ' + m.month, creator:'Docházka'});
  const color = {black:'#17202E', muted:'#4F5969', accent:'#213F76', line:'#D5DCE6', light:'#F4F7FB'};
  const write = (value,x,y,size=9,col=color.black,options={})=>{
    pdf.setFontSize(size).setTextColor(col);
    pdf.text(String(value || '—'),x,y,options);
  };
  const split = (value,w,size=9)=>{pdf.setFontSize(size);return pdf.splitTextToSize(String(value || '—'),w);};
  const line = y=>pdf.setDrawColor(color.line).setLineWidth(.25).line(16,y,194,y);
  const title = small=>{
    pdf.setFillColor(color.accent).rect(16, 13, 17, 1.5, 'F');
    write('FAKTURA',16,small?24:29,small?14:23,color.accent);
    write(m.month,194,small?24:21,10,color.muted,{align:'right'});
    if (m.ref) write('Číslo: '+m.ref,194,small?30:30,9,color.black,{align:'right'});
  };
  title(false);
  line(36);
  const party = (x,label,name,address,attrs)=>{
    write(label,x,44,8,color.accent);
    let y = 51;
    for (const [value,size] of [[name,11],[address,9],...attrs.map(v=>[v,9])]) {
      if (!value) continue;
      for (const part of split(value,81,size)) {write(part,x,y,size); y+=4.4;}
    }
    return y;
  };
  const y1=party(16,'DODAVATEL',p.sellerName,p.sellerAddress,[
    'IČO: '+p.sellerIco,p.sellerDic&&'DIČ: '+p.sellerDic,'Nejsem plátce DPH',p.email,p.phone]);
  const y2=party(108,'ODBĚRATEL',p.buyerName,p.buyerAddress,[
    'IČO: '+p.buyerIco,p.buyerDic&&'DIČ: '+p.buyerDic]);
  let y=Math.max(y1,y2)+5;
  line(y);
  write('ÚHRADA PŘEVODEM',16,y+7,8,color.accent);
  write('DATUM',108,y+7,8,color.accent);
  y+=13;
  let left=y,right=y;
  for (const v of ['Účet: '+p.account,p.iban&&'IBAN: '+p.iban,p.swift&&'SWIFT: '+p.swift,m.vs&&'Variabilní symbol: '+m.vs,p.ks&&'Konstantní symbol: '+p.ks]) {
    if (v) for(const part of split(v,85)) {write(part,16,left); left+=4.5;}
  }
  write('Datum vystavení: '+czechDate(m.issue),108,right);right+=4.5;
  write('Datum splatnosti: '+czechDate(m.due),108,right);right+=4.5;
  y=Math.max(left,right)+7;
  const table = () => {
    pdf.setFillColor(color.light).rect(16,y,178,9,'F');
    write('Popis položky',19,y+6,8,color.accent);
    write('Množství',127,y+6,8,color.accent,{align:'right'});
    write('Jedn. cena',159,y+6,8,color.accent,{align:'right'});
    write('Celkem',191,y+6,8,color.accent,{align:'right'});
    y+=12;
  };
  const next = ()=>{pdf.addPage();title(true);y=36;table();};
  if(y>225) next(); else table();
  for(const r of rows) {
    const name=split(r.description,94);
    const height=7+4.5*name.length;
    if(y+height>255) next();
    write(r.number,19,y+2,8,color.muted);
    write(r.quantity,127,y+6,9,color.black,{align:'right'});
    write(money(r.unitCents),159,y+6,9,color.black,{align:'right'});
    write(money(r.cents),191,y+6,9,color.black,{align:'right'});
    for(let i=0;i<name.length;i++) write(name[i],19,y+7+4.5*i,9);
    y+=height+2; line(y);y+=4;
  }
  if(y>240){pdf.addPage();title(true);y=41;}
  pdf.setFillColor(color.light).rect(104,y+3,90,16,'F');
  write('Celkem k úhradě',108,y+13,9,color.accent);
  write(money(total),190,y+13,13,color.black,{align:'right'});
  const pages=pdf.getNumberOfPages();
  for(let i=1;i<=pages;i++){
    pdf.setPage(i);line(275);
    write('Doklad nebyl vystaven.',16,281,8,color.muted);
    write(i+' / '+pages,194,281,8,color.muted,{align:'right'});
  }
  return pdf.output('blob');
}


export async function openInvoicePreview(blob) {
  const lib = await pdfReader();
  const task = lib.getDocument({data:new Uint8Array(await blob.arrayBuffer()), isEvalSupported:false,
    useWasm:false, useSystemFonts:false, stopAtErrors:true});
  try {
    const doc = await task.promise;
    return {
      totalPages:doc.numPages,
      async render(number) {
        const page=await doc.getPage(number);
        try {
          const viewport=page.getViewport({scale:2});
          const canvas=document.createElement('canvas');
          canvas.width=Math.ceil(viewport.width);
          canvas.height=Math.ceil(viewport.height);
          canvas.setAttribute('aria-hidden','true');
          await page.render({canvas,viewport}).promise;
          const text=pdfTextLines((await page.getTextContent()).items).join('\n');
          return {canvas,text};
        } finally {page.cleanup();}
      },
      close:()=>task.destroy().catch(()=>{})
    };
  } catch (error) {
    await task.destroy().catch(()=>{});
    throw error;
  }
}
