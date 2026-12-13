
const utf8 = new TextEncoder();
const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const formats = new Map([['xlsx',xlsxMime],['pdf','application/pdf']]);
const draftsEndpoint = 'https://gmail.googleapis.com/gmail/v1/users/me/drafts';

function b64(bytes) {
  let binary = '';
  for (let i=0;i<bytes.length;i+=0x4000) binary += String.fromCharCode(...bytes.subarray(i,i+0x4000));
  return btoa(binary);
}
const wrap = str => str.match(/.{1,76}/g)?.join('\r\n') || '';
function header(value) {
  const clean=String(value).trim();
  if (!clean || /[\u0000-\u001f\u007f]/.test(clean)) throw new TypeError('Neplatný předmět.');
  const words=[];
  let part='';
  for (const char of clean) {
    if (utf8.encode(part+char).length > 42) { words.push(part); part=''; }
    part+=char;
  }
  if (part) words.push(part);
  return words.map(word=>'=?UTF-8?B?'+b64(utf8.encode(word))+'?=').join('\r\n ');
}

export const isDraftRecipient = recipient => /^[^\s@,;<>:"()\\[\]\r\n\x00-\x1f\x7f]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(String(recipient ?? ''));

export async function makeDraft({recipient,subject,body,filename,attachment}) {
  if (!isDraftRecipient(recipient)) throw new TypeError('Neplatný příjemce.');
  const suffix = String(filename).match(/^[A-Za-z0-9_-]+\.(xlsx|pdf)$/i)?.[1]?.toLowerCase();
  const contentType = formats.get(suffix);
  if (!contentType) throw new TypeError('Neplatný název přílohy.');
  if (!(attachment instanceof Blob) || !attachment.size || attachment.type!==contentType) throw new TypeError('Příloha není platný soubor vybraného typu.');
  const boundary='=_Dochazka_'+crypto.randomUUID();
  const lines=[
    'To: '+recipient, 'Subject: '+header(subject), 'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="'+boundary+'"', '',
    '--'+boundary, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    wrap(b64(utf8.encode(String(body).replace(/\r\n|\r|\n/g,'\r\n')))), '',
    '--'+boundary, 'Content-Type: '+contentType+'; name="'+filename+'"',
    'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment; filename="'+filename+'"', '',
    wrap(b64(new Uint8Array(await attachment.arrayBuffer()))), '', '--'+boundary+'--',''
  ];
  const raw=b64(utf8.encode(lines.join('\r\n'))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
  return {message:{raw}};
}

// The caller must receive a Google access token from an explicit user interaction.
// No mail, refresh tokens, or report contents are persisted here.
export async function createGmailDraft(accessToken, payload, request=fetch) {
  if (!accessToken) throw new Error('Nejdřív povolte přístup ke Gmailu.');
  const response=await request(draftsEndpoint,{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if (!response.ok) throw new Error('Gmail koncept neuložil. Zkuste to znovu nebo přílohu vložte ručně.');
  const draft=await response.json();
  if (!draft.id) throw new Error('Gmail nepotvrdil uložení konceptu. Zkontrolujte složku Rozepsané.');
  return draft.id;
}
