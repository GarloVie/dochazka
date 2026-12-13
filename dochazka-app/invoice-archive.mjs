const dbName='eah.odeslane-faktury.v1';
export const archiveLimit=5*1024*1024;

function openDb() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('invoices',{keyPath:'id'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}

async function transaction(mode,action) {
  const db=await openDb();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('invoices',mode);
      const req=action(tx.objectStore('invoices'));
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error || (req.readyState==='done' ? req.error : null) || new Error('Úložiště není dostupné.'));
    });
  } finally {db.close();}
}

export async function listArchivedInvoices() {
  const records=await transaction('readonly',store=>store.getAll());
  return records.sort((a,b)=>b.addedAt.localeCompare(a.addedAt));
}

export async function archiveInvoice(blob,name) {
  const filename=String(name ?? '').normalize('NFC').trim();
  if(!(blob instanceof Blob) || !/\.pdf$/i.test(filename) || blob.size===0 || blob.size>archiveLimit)
    throw new Error('Vyberte soubor PDF do 5 MB.');
  if(await blob.slice(0,5).text()!=='%PDF-') throw new Error('Soubor nemá platný formát PDF.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
  const id=Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
  const record={id,name:filename.length>180 ? filename.slice(0,176)+'.pdf' : filename,addedAt:new Date().toISOString(),
    blob:blob.type==='application/pdf' ? blob : blob.slice(0,blob.size,'application/pdf')};
  try {await transaction('readwrite',store=>store.add(record));}
  catch(error) {
    if(error?.name==='ConstraintError') return false;
    throw error;
  }
  return true;
}

export async function removeArchivedInvoice(id) {
  await transaction('readwrite',store=>store.delete(id));
}
