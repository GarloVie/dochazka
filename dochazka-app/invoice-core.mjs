/* Deterministic Czech POHODA/EAH import. Financial arithmetic uses integer haléře. */
const EAH_ICO = '28394348';
const AMOUNT = String.raw`(?:\d{1,3}(?: \d{3})+|\d+),\d{2}`;
const ROW = new RegExp(String.raw`^(.+?) +(\d+(?:[,.]\d{1,3})?) +(${AMOUNT}) +(${AMOUNT}) +(${AMOUNT})$`, 'u');
const text = s => String(s ?? '').normalize('NFC').replace(/[\s\u00a0\u202f]+/gu, ' ').trim();

export function amountInCents(value) {
  const match = text(value).match(/^(\d+|\d{1,3}(?: \d{3})+)(?:[,.](\d{1,2}))?$/u);
  if (!match) return null;
  const cents = Number(match[1].replace(/ /g, '')) * 100 + Number((match[2] || '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 99_999_999_999 ? cents : null;
}

function quantityInThousandths(value) {
  const match = text(value).match(/^(\d{1,6})(?:[,.](\d{1,3}))?$/);
  if (!match) return null;
  return Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
}

export function priceLine(quantity, unit) {
  const thousandths = quantityInThousandths(quantity);
  const cents = amountInCents(unit);
  if (!thousandths || cents === null) return null;
  const rounded = (BigInt(thousandths) * BigInt(cents) + 500n) / 1000n;
  return rounded <= 99_999_999_999n ? Number(rounded) : null;
}

export const priceInput = cents => (cents / 100).toFixed(2).replace('.', ',');
export const money = cents => new Intl.NumberFormat('cs-CZ', {style:'currency', currency:'CZK'}).format(cents / 100);

export function isoDate(value) {
  const s = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1900-01-01' || s > '2199-12-31') return '';
  const d = new Date(s + 'T12:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s ? s : '';
}
export function localDate(d = new Date()) {
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map((n,i)=>String(n).padStart(i ? 2 : 4,'0')).join('-');
}
export function plusDays(value, days) {
  if (!isoDate(value) || !Number.isInteger(days) || days < 0 || days > 365) return '';
  const d = new Date(value + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d.toISOString().slice(0, 10));
}
export function czechDate(value) {
  if (!isoDate(value)) return '';
  const [y,m,d] = value.split('-');
  return d + '.' + m + '.' + y;
}

export function pdfTextLines(items) {
  const tokens = items.filter(i => typeof i.str === 'string' && Array.isArray(i.transform))
    .map(i=>({x:i.transform[4],y:i.transform[5],s:text(i.str)})).filter(i=>i.s);
  tokens.sort((a,b)=>b.y-a.y || a.x-b.x);
  const rows = [];
  for (const token of tokens) {
    const last = rows.at(-1);
    if (!last || Math.abs(last.y-token.y) > 2.2) rows.push({y:token.y, items:[token]});
    else last.items.push(token);
  }
  return rows.map(row=>text(row.items.sort((a,b)=>a.x-b.x).map(i=>i.s).join(' '))).filter(Boolean);
}

export function parsePohodaOrder(pages) {
  const lines = pages.flat().map(text).filter(Boolean);
  const doc = lines.join(' ');
  const number = doc.match(/\bOBJEDNÁVKA č\.\s*([0-9]{6,14})(?![0-9])/iu)?.[1];
  if (!number || !/Europe Automotive Holding/iu.test(doc) ||
      !new RegExp(String.raw`IČ\s*:?\s*${EAH_ICO}(?!\d)`, 'u').test(doc) ||
      !/systém POHODA/iu.test(doc)) {
    throw new Error('Soubor není rozpoznán jako objednávka EAH z POHODY.');
  }
  if (/\b(?:EUR|GBP|USD|PLN)\b|€/u.test(doc) || !/\bKč\s+Celkem\b/iu.test(doc)) {
    throw new Error('Lze načíst jen objednávky v českých korunách.');
  }
  const ids = [...new Set([...doc.matchAll(/(?:^|\s)IČ\s*:\s*(\d{8})(?!\d)/gu)].map(m=>m[1]))].filter(id=>id!==EAH_ICO);
  const supplierIco = ids.length === 1 ? ids[0] : '';
  if (!supplierIco) throw new Error('V objednávce nelze jednoznačně přečíst IČO dodavatele.');
  const start = lines.findIndex(line=>/Objednáváme u Vás/iu.test(line));
  const end = lines.findIndex((line,i)=>i>start && /^Součet položek\b/iu.test(line));
  const grand = lines.find(line=>/\bCELKEM K ÚHRADĚ(?:\s|$)/iu.test(line));
  const sourceTotal = amountInCents(grand?.match(new RegExp(String.raw`${AMOUNT}\s*(?:Kč)?$`,'u'))?.[0]?.replace(/\s*Kč$/u,''));
  if (start < 0 || end <= start + 1 || sourceTotal === null) throw new Error('V PDF není čitelná položka nebo celková částka.');
  const grouped = lines.slice(start+1,end);
  if (grouped.slice(0,-1).some(l=>new RegExp(AMOUNT,'u').test(l))) {
    throw new Error('Objednávka zřejmě obsahuje více položek. Zadejte ji ručně.');
  }
  const row = grouped.join(' ').match(ROW);
  if (!row || row[1].length > 180) throw new Error('Položku nebo její cenu nelze spolehlivě oddělit.');
  const [,description,quantity,unit,net,gross] = row;
  const unitCents = amountInCents(unit);
  if (sourceTotal <= 0 || [priceLine(quantity,unit),amountInCents(net),amountInCents(gross)].some(n=>n!==sourceTotal)) {
    throw new Error('Položka, jednotková cena a celková částka nesouhlasí.');
  }
  const date = doc.match(/Datum objednávky:\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})/iu);
  const orderDate = date ? isoDate(date[3]+'-'+date[2].padStart(2,'0')+'-'+date[1].padStart(2,'0')) : '';
  const term = Number(doc.match(/splatnost\s+(\d{1,3})\s*(?:dní|dnů)/iu)?.[1]) || 0;
  return {number, description, quantity, unit:priceInput(unitCents), sourceTotal, orderDate, term, buyerIco:EAH_ICO, supplierIco};
}

export function checkInvoice(profile, meta, rows, blockedFiles = 0) {
  const errors = [];
  const cleanIco = s=>text(s).replace(/ /g,'');
  if (!profile.sellerName || !profile.sellerAddress || !/^\d{8}$/.test(cleanIco(profile.sellerIco))) errors.push('Doplňte jméno, adresu a osmimístné IČO dodavatele.');
  if (!profile.buyerName || !profile.buyerAddress || !/^\d{8}$/.test(cleanIco(profile.buyerIco))) errors.push('Doplňte název, adresu a osmimístné IČO odběratele.');
  if (profile.vat !== 'no') errors.push('Faktury lze připravit pouze pro neplátce DPH.');
  if (!/^(?:\d{1,6}-)?\d{2,10}\/\d{4}$/.test(text(profile.account).replace(/ /g,''))) errors.push('Zadejte číslo účtu včetně kódu banky, např. 123456789/0100.');
  if (!isoDate(meta.issue) || !isoDate(meta.due) || meta.due < meta.issue) errors.push('Splatnost nesmí být před datem vystavení. Zkontrolujte obě data.');
  if (meta.vs && !/^\d{1,10}$/.test(meta.vs)) errors.push('Variabilní symbol může mít nejvýše 10 číslic.');
  if (profile.ks && !/^\d{4}$/.test(profile.ks)) errors.push('Konstantní symbol musí mít čtyři číslice. Pole může zůstat prázdné.');
  if (blockedFiles) errors.push('U nepřečtených objednávek zadejte položky ručně nebo soubory vyřaďte.');
  if (!rows.length) errors.push('Přidejte alespoň jednu položku.');
  const seen = new Set();
  let total = 0;
  const priced = rows.map(r=>{
    const cents = priceLine(r.quantity,r.unit);
    if (!text(r.description) || !/^\d{6,14}$/.test(text(r.number)) || cents === null || cents <= 0) errors.push('Zkontrolujte číslo objednávky, popis, množství a kladnou cenu položky.');
    if (r.number && seen.has(text(r.number))) errors.push('Stejné číslo objednávky se nemůže použít dvakrát.');
    seen.add(text(r.number));
    if (r.buyerIco && cleanIco(profile.buyerIco) !== r.buyerIco) errors.push('IČO odběratele nesouhlasí s objednávkou.');
    if (r.supplierIco && cleanIco(profile.sellerIco) !== r.supplierIco) errors.push('IČO dodavatele nesouhlasí s objednávkou.');
    if (r.sourceTotal != null && cents !== r.sourceTotal) errors.push('Částka nesouhlasí s objednávkou. Pro změnu zvolte Upravit ručně.');
    total += cents ?? 0;
    return {...r, cents};
  });
  return {errors:[...new Set(errors)], total, rows:priced};
}
