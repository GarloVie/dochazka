import {amountInCents, checkInvoice, money, priceInput, priceLine} from './invoice-core.mjs?v=texty-1';
import {defaultDue,invoiceDates,invoicePeriod} from './invoice-calendar.mjs?v=terminy-1';
import {buildInvoicePdf, openInvoicePreview, readOrder} from './invoice-pdf.mjs?v=finalni-1';
import {aresIco, aresLookup} from './ares.mjs?v=texty-1';
import {gmailGuest} from './gmail-auth.mjs';
import {createGmailDraft, findGmailDraftUrl, GMAIL_DRAFTS_URL, isDraftRecipient, makeDraft} from './gmail-draft.mjs?v=koncept-1';
import {invoiceMailCopy} from './invoice-mail-copy.mjs?v=faktura-6';
import {archiveInvoice,listArchivedInvoices,removeArchivedInvoice} from './invoice-archive.mjs?v=archiv-1';

const $ = id=>document.getElementById(id);
const setText = (node,value)=>{node.textContent=value; return node;};
const el = (tag, cls, value)=>{const a=document.createElement(tag); if (cls) a.className=cls; if (value) a.textContent=value; return a;};
const action = (label, fn)=>{const b=el('button','inv-link',label); b.type='button'; b.addEventListener('click',fn); return b;};
const monthTitle = month=>new Intl.DateTimeFormat('cs-CZ',{month:'long',year:'numeric',timeZone:'UTC'})
  .format(new Date(month+'-01T12:00:00Z'));

export function connectInvoice({show, reportMonth, getProfile, saveProfile}) {
  const view=$('vInvoice'), body=$('invRows'), status=$('invStatus'), upload=$('invFiles');
  const profileForm=$('invProfileForm'), profileStatus=$('invProfileStatus');
  const issue=$('invIssue'), due=$('invDue'), ref=$('invRef'), vs=$('invVs');
  let month='', rows=[], failures=[], busy=false, generating=false, autoDue=true, vsAuto=true, inputFeedback=false, sequence=0;
  let monthState = new Map();

  function saveStage() {
    if (!month) return;
    monthState.set(month,{rows,failures,issue:issue.value,due:due.value,ref:ref.value,vs:vs.value,autoDue,vsAuto});
  }
  function loadStage(nextMonth) {
    saveStage();
    month=nextMonth;
    const saved=monthState.get(month) ?? {};
    rows=saved.rows ?? [];failures=saved.failures ?? [];
    const defaults=invoiceDates(month);
    issue.value=saved.issue ?? defaults.issue;due.value=saved.due ?? defaults.due;
    ref.value=saved.ref ?? '';vs.value=saved.vs ?? '';
    autoDue=saved.autoDue ?? true;vsAuto=saved.vsAuto ?? true;
    inputFeedback=false;
    setText(status,'');status.removeAttribute('data-error');setText($('invImportStatus'),'');
  }
  function open() {
    const nextMonth=invoicePeriod(reportMonth());
    if (busy && month!==nextMonth) return;
    if (month!==nextMonth) loadStage(nextMonth);
    $('invMonth').textContent='Faktura · '+monthTitle(month);
    render();show('vInvoice');
  }
  function profile() {
    const raw = getProfile();
    const keys=['sellerName','sellerAddress','sellerIco','sellerDic','email','phone','buyerName','buyerAddress','buyerIco','buyerDic','account','iban','swift','ks','vat','invoiceTo','invoiceSubject','invoiceBody'];
    return Object.fromEntries(keys.map(k=>[k,String(raw?.[k] ?? (k==='vat'?'no':'')).trim().normalize('NFC')]));
  }
  const lookups = ['seller','buyer'].map(side=>{
    const button=$(side+'Ares'), feedback=$(side+'AresStatus'), apply=$(side+'AresApply');
    const ico=profileForm.elements.namedItem(side+'Ico');
    const fields=Object.fromEntries(['name','address','dic'].map(k=>[k,profileForm.elements.namedItem(side+k[0].toUpperCase()+k.slice(1))]));
    let controller=null, offered=null;
    const message = (value,error=false)=>{setText(feedback,value);feedback.toggleAttribute('data-error',error);};
    const clear = ()=>{
      controller?.abort();controller=null;offered=null;apply.hidden=true;button.disabled=false;
      button.textContent='Načíst z ARES';message('');
    };
    ico.addEventListener('input',clear);
    function fill(data) {
      // An absent registry value never silently deletes a field filled by hand.
      for (const [k,v] of Object.entries(data)) if (fields[k] && v) fields[k].value=v;
      offered=null;apply.hidden=true;
      const details=(!data.address?' Doplňte sídlo ručně.':'')+
        (!data.dic?' DIČ ověřte samostatně.':'');
      message('Údaje z ARES jsou vyplněné. Zkontrolujte je před uložením.'+details);
    }
    const current=(data)=>aresIco(ico.value)===data.ico && $('vInvoiceProfile').classList.contains('on');
    apply.addEventListener('click',()=>{if(offered && current(offered)) fill(offered);});
    button.addEventListener('click', async()=>{
      const requested=aresIco(ico.value);
      clear();
      if(!requested) {message('Zadejte osm číslic IČO.',true);ico.focus();return;}
      if(navigator.onLine===false) {message('ARES vyžaduje internet. Údaje lze vyplnit ručně.',true);return;}
      const pending=new AbortController();controller=pending;
      let timedOut=false;
      const timer=setTimeout(()=>{timedOut=true;pending.abort();},8000);
      button.disabled=true;button.textContent='Načítám…';message('Vyhledávám IČO '+requested+'…');
      try {
        const data=await aresLookup(requested,{signal:pending.signal});
        if(controller!==pending || !current(data)) return;
        const changes=Object.entries(fields).some(([k,input])=>data[k] && input.value.trim() && data[k]!==input.value.trim());
        if(changes) {
          offered=data;apply.hidden=false;
          message([data.name,data.address,data.dic?'DIČ: '+data.dic:'',
            'Některé údaje se liší. Zkontrolujte je před nahrazením.'].filter(Boolean).join('\n'));
        } else fill(data);
      } catch(error) {
        if(controller!==pending || !$('vInvoiceProfile').classList.contains('on')) return;
        message(timedOut?'ARES neodpověděl včas. Zkuste to později nebo vyplňte údaje ručně.':
          (error?.message || 'ARES se nepodařilo načíst.'),true);
      } finally {
        clearTimeout(timer);
        if(controller===pending) {controller=null;button.disabled=false;button.textContent='Načíst z ARES';}
      }
    });
    return {clear};
  });
  function openProfile() {
    const p=profile();
    lookups.forEach(lookup=>lookup.clear());
    for(const [k,v] of Object.entries(p)) profileForm.elements.namedItem(k).value=v;
    setText(profileStatus,'');profileStatus.removeAttribute('data-error');
    show('vInvoiceProfile');
  }
  profileForm.addEventListener('submit',e=>{
    e.preventDefault();
    const p=Object.fromEntries([...new FormData(profileForm)].map(([k,v])=>[k,String(v).trim().normalize('NFC')]));
    p.account=p.account.replace(/\s/g,'');
    if ((p.sellerIco&&!/^\d{8}$/.test(p.sellerIco)) || (p.buyerIco&&!/^\d{8}$/.test(p.buyerIco))) {
      setText(profileStatus,'IČO musí mít osm číslic.');profileStatus.setAttribute('data-error','');return;
    }
    try { saveProfile(p); }
    catch {setText(profileStatus,'Údaje se na tomto zařízení nepodařilo uložit.');profileStatus.setAttribute('data-error','');return;}
    lookups.forEach(lookup=>lookup.clear());
    profileStatus.removeAttribute('data-error');setText(profileStatus,'Fakturační údaje byly uloženy.');
    if (month) { render(); history.back(); }
  });

  function conditions() {
    return checkInvoice(profile(),{issue:issue.value,due:due.value,vs:vs.value.trim()},rows,failures.length);
  }
  function updateTotals() {
    const c=conditions();
    setText($('invTotal'),money(c.total));
    $('invPdf').disabled=busy || generating || !rows.length;
    $('invDownload').disabled=$('invPdf').disabled;
    $('invEmail').disabled=$('invPdf').disabled;
    $('invChoose').disabled=busy || generating;
    $('invManual').disabled=busy || generating || rows.length>=20;
    $('invEditProfile').disabled=busy || generating;
    if(inputFeedback) displayErrors(c.errors);
    return c;
  }
  function displayErrors(errors) {
    status.replaceChildren();
    status.toggleAttribute('data-error',!!errors.length);
    if(!errors.length) return;
    const list=el('ul');
    for(const message of errors) list.append(el('li',null,message));
    status.append(list);
  }
  function updateOrderWarning() {
    const differentMonth=rows.some(r=>r.orderDate && !r.orderDate.startsWith(month+'-'));
    setText($('invOrderWarning'),differentMonth ? 'Některé objednávky mají datum mimo zvolené období.' : '');
  }
  function renderFailures() {
    const list=$('invFailures');list.replaceChildren();
    for(const f of failures){
      const item=el('li');
      item.append(el('strong',null,f.name),el('span',null,f.reason));
      if(rows.length<20) item.append(action('Zadat ručně',()=>{
        failures=failures.filter(x=>x.key!==f.key);
        addManual(f.name);
      }));
      item.append(action('Vyřadit soubor',()=>{
        failures=failures.filter(x=>x.key!==f.key);
        setText($('invImportStatus'),failures.length?'Zbývají další soubory, které se nepodařilo načíst.':'Soubor byl vyřazen.');
        render();
      }));
      list.append(item);
    }
  }
  function renderRows() {
    body.replaceChildren();
    for(const [index,row] of rows.entries()) {
      const field=el('div','inv-row');field.dataset.row=row.key;
      const heading=el('div','inv-rowhead');
      const subtotal=el('strong',null,money(priceLine(row.quantity,row.unit) ?? 0));
      const info=el('span','inv-muted',row.manual?'Ruční zadání':'Z objednávky');
      const grid=el('div','inv-grid');
      const inputs=[
        ['number','Číslo objednávky',14,'numeric',false],
        ['description','Popis položky',180,'text',true],
        ['quantity','Množství',10,'decimal',false],
        ['unit','Jednotková cena (Kč)',15,'decimal',false]
      ];
      for(const [key,label,max,mode,wide] of inputs) {
        const name=el('label',wide?'inv-wide':null,label);
        const input=el('input','inp');
        input.type='text';input.inputMode=mode;input.maxLength=max;
        input.value=row[key];input.autocomplete='off';input.readOnly=!row.manual;
        input.name=key;input.setAttribute('aria-label',label+', položka '+(index+1));
        input.addEventListener('input',()=>{
          row[key]=input.value;
          setText(subtotal,money(priceLine(row.quantity,row.unit) ?? 0));updateTotals();
        });
        name.append(input);grid.append(name);
      }
      const buttons=el('div');
      if(!row.manual) buttons.append(action('Upravit ručně',()=>{
        row.manual=true;row.sourceTotal=null;render();
        body.querySelector(`[data-row="${row.key}"] input[name="description"]`)?.focus();
      }));
      buttons.append(action('Odebrat položku',()=>{rows=rows.filter(x=>x.key!==row.key);render();}));
      heading.append(subtotal,info);
      field.append(heading,grid,buttons);
      body.append(field);
    }
  }
  function render() {
    const p=profile();
    setText($('invParties'),p.sellerName && p.buyerName ? p.sellerName+' → '+p.buyerName : 'Doplňte údaje dodavatele, odběratele a platby.');
    renderFailures();renderRows();updateOrderWarning();updateTotals();
  }
  function addManual(name='') {
    if(rows.length>=20) return;
    const row={key:'p'+(++sequence),number:'',description:'',quantity:'1',unit:'',manual:true};
    rows.push(row);
    if(name) setText($('invImportStatus'),'Doplňte údaje ze souboru '+name+'.');
    render();body.querySelector(`[data-row="${row.key}"] input[name="number"]`)?.focus();
  }

  $('invChoose').addEventListener('click',()=>upload.click());
  $('invManual').addEventListener('click',()=>addManual());
  $('invEditProfile').addEventListener('click',openProfile);
  upload.addEventListener('change',async()=>{
    if(busy) return;
    const files=[...upload.files];upload.value='';
    if(!files.length) return;
    if(files.length>20 || files.length+rows.length+failures.length>20){
      setText($('invImportStatus'),'Limit je 20 souborů a položek celkem.');return;
    }
    inputFeedback=false;setText(status,'');status.removeAttribute('data-error');
    busy=true;updateTotals();let imported=0, duplicates=0;
    try {
      for(const file of files) {
        setText($('invImportStatus'),'Načítám '+file.name+'…');
        const key='p'+(++sequence);
        try {
          const order=await readOrder(file);
          const found=rows.find(row=>row.number.trim()===order.number);
          if(found) {
            if(found.sourceTotal === order.sourceTotal && found.description === order.description) {duplicates++;continue;}
            throw new Error('Objednávka se stejným číslem má jiné údaje. Porovnejte obě verze.');
          }
          rows.push({...order,key,manual:false});imported++;
        } catch(e) {failures.push({key,name:file.name,reason:e?.message || 'Soubor se nepodařilo přečíst.'});}
      }
    } finally {busy=false;}
    setText($('invImportStatus'),[
      imported?'Načtené objednávky: '+imported+'.':'',duplicates?'Vynechané duplicity: '+duplicates+'.':'',
      !imported&&!duplicates&&failures.length?'Soubory nelze načíst. Zadejte položky ručně nebo soubory vyřaďte.':''].filter(Boolean).join(' '));
    render();
  });
  issue.addEventListener('input',()=>{if(autoDue) due.value=defaultDue(issue.value);updateTotals();});
  due.addEventListener('input',()=>{autoDue=false;updateTotals();});
  ref.addEventListener('input',()=>{if(vsAuto) vs.value=/^\d{1,10}$/.test(ref.value.trim())?ref.value.trim():'';updateTotals();});
  vs.addEventListener('input',()=>{vsAuto=false;updateTotals();});
  let previewDoc=null, previewPage=1, previewBusy=false;
  const pdfPaper=$('invPdfPaper'), pdfStage=$('invPdfStage'), pdfZoom=$('invPdfZoom');
  const pdfViewStatus=$('invPdfViewStatus');
  function showPreviewPage(frame, number) {
    previewPage=number;
    pdfPaper.replaceChildren(frame.canvas);
    setText($('invPdfPageText'),frame.text);
    setText($('invPdfCount'),number+' / '+previewDoc.totalPages);
    $('invPdfPrev').disabled=number<=1;
    $('invPdfNext').disabled=number>=previewDoc.totalPages;
    pdfStage.scrollTo(0,0);window.scrollTo(0,0);
    setText(pdfViewStatus,'');
  }
  async function changePreviewPage(step) {
    if(previewBusy || !previewDoc) return;
    const doc=previewDoc, next=previewPage+step;
    if(next<1 || next>doc.totalPages) return;
    previewBusy=true;
    $('invPdfPrev').disabled=true;$('invPdfNext').disabled=true;
    setText(pdfViewStatus,'Načítám stranu '+next+'…');
    try {
      const frame=await doc.render(next);
      if(doc===previewDoc) showPreviewPage(frame,next);
    } catch {
      if(doc===previewDoc) setText(pdfViewStatus,'Stranu se nepodařilo zobrazit. Zkuste to znovu.');
    } finally {
      if(doc===previewDoc) {
        previewBusy=false;
        $('invPdfPrev').disabled=previewPage<=1;
        $('invPdfNext').disabled=previewPage>=doc.totalPages;
      }
    }
  }
  function applyZoom(active) {
    pdfStage.classList.toggle('is-zoom',active);
    pdfZoom.setAttribute('aria-pressed',String(active));
    setText(pdfZoom,active?'Přizpůsobit':'Zvětšit');
    if(!active) pdfStage.scrollLeft=0;
  }
  $('invPdfPrev').addEventListener('click',()=>changePreviewPage(-1));
  $('invPdfNext').addEventListener('click',()=>changePreviewPage(1));
  pdfZoom.addEventListener('click',()=>applyZoom(pdfZoom.getAttribute('aria-pressed')!=='true'));
  let preparedPdf;
  const invoiceFilename=meta=>{
    const number=meta.ref.replace(/[^\da-z_-]+/gi,'-').replace(/^-+|-+$/g,'');
    return 'Faktura-'+meta.month+(number?'-'+number:'')+'.pdf';
  };
  async function pdfOf(input) {
    const key=JSON.stringify(input);
    if(preparedPdf?.key!==key) preparedPdf={key,blob:await buildInvoicePdf(input)};
    return preparedPdf.blob;
  }
  function downloadPdf(blob,filename) {
    const url=URL.createObjectURL(blob);
    const anchor=el('a');
    anchor.href=url;
    anchor.download=filename;
    document.body.append(anchor);
    try {anchor.click();}
    finally {anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000);}
  }
  async function viewPdf(blob,source,backLabel) {
    const next=await openInvoicePreview(blob);
    let frame;
    try {frame=await next.render(1);}
    catch(error) {await next.close();throw error;}
    if(!source.classList.contains('on')) {await next.close();return;}
    const old=previewDoc;
    previewDoc=next;
    previewBusy=false;
    $('invPdfPages').hidden=next.totalPages===1;
    applyZoom(false);
    showPreviewPage(frame,1);
    $('invPreviewBack').setAttribute('aria-label',backLabel);
    setText($('invPreviewTitle'),source===view?'NÁHLED FAKTURY':'FAKTURA');
    show('vInvoicePreview');
    $('invPreviewTitle').focus({preventScroll:true});
    if(old) void old.close();
  }

  const archiveView=$('vInvoiceArchive'), archiveList=$('invArchiveList'), archiveEmpty=$('invArchiveEmpty');
  const archiveAdd=$('invArchiveAdd'), archiveFile=$('invArchiveFile'), archiveStatus=$('invArchiveStatus');
  let archiveBusy=false, archiveLoad=0;
  function archiveMessage(value,error=false) {
    setText(archiveStatus,value);archiveStatus.toggleAttribute('data-error',error);
  }
  function archiveError(error) {
    return error?.name==='QuotaExceededError' ? 'V prohlížeči není dost místa pro další fakturu.'
      : (error?.name==='Error' && error.message) || 'Místní úložiště faktur není dostupné.';
  }
  async function renderArchive() {
    const load=++archiveLoad;
    archiveEmpty.hidden=true;
    try {
      const records=await listArchivedInvoices();
      if(load!==archiveLoad) return;
      archiveList.replaceChildren();
      archiveEmpty.hidden=records.length>0;
      for(const row of records) {
        const card=el('li');
        const date=new Intl.DateTimeFormat('cs-CZ',{dateStyle:'medium'}).format(new Date(row.addedAt));
        const actions=el('div','inv-archive-actions');
        actions.append(action('OTEVŘÍT PDF',async()=>{
          archiveMessage('');
          try {await viewPdf(row.blob,archiveView,'Zpět na odeslané faktury');}
          catch {archiveMessage('PDF se nepodařilo otevřít.',true);}
        }),action('STÁHNOUT PDF',()=>downloadPdf(row.blob,row.name)),action('ODEBRAT',async()=>{
          if(archiveBusy || !window.confirm('Odebrat tuto fakturu z přehledu? Gmail ani původní soubor se nezmění.')) return;
          archiveBusy=true;
          archiveAdd.disabled=true;
          try {
            await removeArchivedInvoice(row.id);
            archiveMessage('Faktura byla odebrána.');
            await renderArchive();
          } catch(error) {archiveMessage(archiveError(error),true);}
          finally {archiveBusy=false;archiveAdd.disabled=false;}
        }));
        card.append(el('strong',null,row.name),el('p','inv-muted','Uloženo '+date),actions);
        archiveList.append(card);
      }
    } catch(error) {
      if(load===archiveLoad) archiveMessage(archiveError(error),true);
    }
  }
  function openArchive() {
    archiveMessage('');
    show('vInvoiceArchive');
    void renderArchive();
  }
  archiveAdd.addEventListener('click',()=>archiveFile.click());
  archiveFile.addEventListener('change',async()=>{
    const file=archiveFile.files[0];archiveFile.value='';
    if(!file || archiveBusy) return;
    archiveBusy=true;archiveAdd.disabled=true;
    try {
      const added=await archiveInvoice(file,file.name);
      archiveMessage(added?'Faktura byla přidána.':'Tato faktura už je v přehledu.');
      await renderArchive();
    } catch(error) {archiveMessage(archiveError(error),true);}
    finally {archiveBusy=false;archiveAdd.disabled=false;}
  });

  const mailForm=$('invMailForm'), mailView=$('vInvoiceMail'), mailStatus=$('invMailStatus');
  const draftButton=$('invDraft'), draftGoto=$('invDraftGoto'), archiveConfirm=$('invArchiveConfirm');
  const mailFields=[$('invMailTo'),$('invMailSubject'),$('invMailBody')];
  const clientId=document.querySelector('meta[name="dochazka-gmail-client-id"]')?.content.trim();
  const gmail=clientId?gmailGuest(clientId):null;
  let mailInput=null, mailPending=false, lastDraftKey='', ambiguousKey='', lastDraftPdf=null, lastDraftUrl=null, archiving=false;
  let mailEpoch=0;
  window.addEventListener('popstate', ()=>{
    mailEpoch++;
    if(mailView.classList.contains('on') && mailInput && !mailPending && !draftButton.hidden && draftButton.disabled) warmMail(mailInput);
  });
  function mailMessage(value,error=false) {
    setText(mailStatus,value);mailStatus.toggleAttribute('data-error',error);
  }
  const mailValues=()=>[mailFields[0].value.trim(),mailFields[1].value.trim(),mailFields[2].value];
  const mailKey=(input,values)=>JSON.stringify([input,...values]);
  function showDraftOutcome(saved, focus=false) {
    const url = saved ? lastDraftUrl : null;
    draftGoto.href = url || GMAIL_DRAFTS_URL;
    archiveConfirm.hidden=true;
    setText(draftGoto,saved ? 'POSLAT E-MAIL' : 'OTEVŘÍT ROZEPSANÉ');
    draftButton.hidden=true;
    draftGoto.hidden=false;
    mailMessage(saved
      ? (url
        ? 'Koncept s fakturou je uložený. Tlačítko otevře přímo koncept v Gmailu. Zprávu odešlete ručně.'
        : 'Koncept s fakturou je uložený. Najdete ho v Rozepsaných v Gmailu.')
      : 'Uložení se nepotvrdilo. Před dalším pokusem zkontrolujte Rozepsané v Gmailu.',!saved);
    if(focus) draftGoto.focus({preventScroll:true});
  }
  function showPreviousOutcome(key) {
    if(key!==lastDraftKey && key!==ambiguousKey) return false;
    showDraftOutcome(key===lastDraftKey);
    return true;
  }
  mailFields.forEach(field=>field.addEventListener('input',()=>{
    if(mailPending || draftGoto.hidden) return;
    if(showPreviousOutcome(mailKey(mailInput,mailValues()))) return;
    draftGoto.hidden=true;
    archiveConfirm.hidden=true;
    draftButton.hidden=false;
    draftButton.disabled=false;
    mailMessage('');
  }));
  function reviewEmail(input) {
    if(mailPending) return;
    mailInput=input;
    mailEpoch++;
    const {profile:p,meta:m}=input;
    const copy=invoiceMailCopy({profile:p,month:monthTitle(m.month),number:m.ref});
    $('invMailTo').value=p.invoiceTo;
    $('invMailSubject').value=copy.subject;
    $('invMailBody').value=copy.body;
    setText($('invMailFile'),invoiceFilename(m));
    draftButton.hidden=false;
    draftGoto.hidden=true;
    archiveConfirm.hidden=true;
    draftButton.disabled=true;
    mailMessage('');
    show('vInvoiceMail');
    $('invMailTitle').focus({preventScroll:true});
    if(!showPreviousOutcome(mailKey(input,mailValues()))) warmMail(input);
  }
  function warmMail(input) {
    if(!gmail) {mailMessage('Gmail není nastavený. Stáhněte fakturu a přiložte ji k e-mailu ručně.',true);return;}
    draftButton.disabled=true;
    mailMessage('Připravuji přihlášení do Gmailu…');
    gmail.warmUp().then(()=>{
      if(mailInput!==input || !mailView.classList.contains('on')) return;
      draftButton.disabled=false;mailMessage('');
    }).catch(error=>{
      if(mailInput!==input || !mailView.classList.contains('on')) return;
      draftButton.disabled=false;mailMessage(error.message,true);
    });
  }
  mailForm.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!gmail || !mailInput || mailPending) return;
    const values=mailValues();
    const [recipient,subject,body]=values;
    if(!isDraftRecipient(recipient)) {mailMessage('Zadejte jednu platnou e-mailovou adresu.',true);mailFields[0].focus();return;}
    if(!subject || /[\u0000-\u001f\u007f]/.test(subject)) {mailMessage('Zadejte platný předmět e-mailu.',true);mailFields[1].focus();return;}
    if(!globalThis.google?.accounts?.oauth2) {warmMail(mailInput);return;}
    const input=mailInput, key=mailKey(input,values);
    if(showPreviousOutcome(key)) return;
    const epoch=mailEpoch;
    const active=()=>mailEpoch===epoch && mailInput===input && mailView.classList.contains('on');
    mailPending=true;
    draftButton.disabled=true;
    draftGoto.hidden=true;
    mailFields.forEach(field=>{field.disabled=true;});
    mailMessage('Vyberte účet pro uložení konceptu.');
    let uploading=false;
    try {
      const token=await gmail.authorize();
      if(!active()) return;
      mailMessage('Ukládám koncept s fakturou…');
      const attachment=await pdfOf(input);
      const message=await makeDraft({recipient,subject,body,filename:invoiceFilename(input.meta),attachment});
      if(!active()) return;
      uploading=true;
      const draftId=await createGmailDraft(token,message);
      lastDraftUrl=await findGmailDraftUrl(token,draftId);
      lastDraftKey=key;
      lastDraftPdf={blob:attachment,name:invoiceFilename(input.meta)};
      if(active()) showDraftOutcome(true,true);
    } catch (error) {
      const uncertain=uploading && (error instanceof TypeError || error instanceof SyntaxError ||
        error?.message?.startsWith('Gmail nepotvrdil'));
      if(uncertain) ambiguousKey=key;
      if(active()) {
        if(uncertain) showDraftOutcome(false,true);
        else mailMessage(error?.message || 'Koncept se nepodařilo vytvořit.',true);
      }
    } finally {
      mailPending=false;
      mailFields.forEach(field=>{field.disabled=false;});
      draftButton.disabled=false;
      if(view.classList.contains('on')) updateTotals();
    }
  });
  draftGoto.addEventListener('click',()=>{
    if(!lastDraftPdf || !mailInput || mailKey(mailInput,mailValues())!==lastDraftKey) return;
    archiveConfirm.hidden=false;
    mailMessage('Po ručním odeslání v Gmailu můžete fakturu uložit mezi odeslané.');
  });
  archiveConfirm.addEventListener('click',async()=>{
    const entry=lastDraftPdf;
    if(!entry || archiving || archiveConfirm.hidden) return;
    archiving=true;archiveConfirm.disabled=true;
    try {
      const added=await archiveInvoice(entry.blob,entry.name);
      if(mailView.classList.contains('on') && lastDraftPdf===entry && !archiveConfirm.hidden) {
        archiveConfirm.hidden=true;
        mailMessage(added?'Faktura je v profilu v přehledu Odeslané faktury.':'Tato faktura už je mezi odeslanými.');
      }
    } catch(error) {
      if(mailView.classList.contains('on') && lastDraftPdf===entry) mailMessage(archiveError(error),true);
    } finally {archiving=false;archiveConfirm.disabled=false;}
  });
  async function runInvoice(action) {
    if(busy || generating) return;
    inputFeedback=true;
    const c=updateTotals();
    if(c.errors.length) {status.focus();return;}
    const invoiceNumber=ref.value.trim();
    if(action!=='open' && !invoiceNumber) {
      displayErrors(['Pro stažení nebo přiložení faktury k e-mailu doplňte číslo faktury.']);
      ref.focus();
      return;
    }
    inputFeedback=false;generating=true;updateTotals();
    setText(status,'Připravuji PDF…');
    const p=profile();
    const meta={month,issue:issue.value,due:due.value,ref:invoiceNumber,vs:vs.value.trim()};
    try {
      const input={profile:p,meta,rows:c.rows.map(r=>({number:r.number.trim(),description:r.description.trim(),
        quantity:r.quantity.trim(),unitCents:amountInCents(r.unit),cents:r.cents})),total:c.total};
      if(action==='mail') {
        setText(status,'');
        reviewEmail(input);
        return;
      }
      const blob=await pdfOf(input);
      if(!view.classList.contains('on')) return;
      if(action==='download') {
        downloadPdf(blob,invoiceFilename(meta));
        setText(status,'Faktura je připravená ke stažení.');
        return;
      }
      await viewPdf(blob,view,'Zpět k faktuře');
      setText(status,'');
    } catch(e) {setText(status,e?.message || 'PDF se nepodařilo vytvořit.');status.setAttribute('data-error','');}
    finally {generating=false;updateTotals();}
  }
  $('invPdf').addEventListener('click',()=>runInvoice('open'));
  $('invDownload').addEventListener('click',()=>runInvoice('download'));
  $('invEmail').addEventListener('click',()=>runInvoice('mail'));
  return {open,openProfile,openArchive};
}
