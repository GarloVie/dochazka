const URL = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/';
const plain = v => typeof v === 'string' ? v.normalize('NFC').replace(/\s+/gu,' ').trim() : '';

export function aresIco(value) {
  const clean = plain(value).replace(/ /g,'');
  return /^\d{8}$/.test(clean) ? clean : '';
}

function addressFrom(sidlo) {
  const ready = plain(sidlo?.textovaAdresa);
  if (ready) return ready.replace(/\b(\d{3})(\d{2})\b(?=\s+\p{L})/gu,'$1 $2');
  const street = plain(sidlo?.nazevUlice) || plain(sidlo?.nazevCastiObce);
  const city = plain(sidlo?.nazevObce);
  const number = Number.isInteger(sidlo?.cisloDomovni) ? String(sidlo.cisloDomovni) : '';
  const orientation = Number.isInteger(sidlo?.cisloOrientacni)
    ? '/'+sidlo.cisloOrientacni+plain(sidlo.cisloOrientacniPismeno) : '';
  const zip = plain(sidlo?.pscTxt) || (Number.isInteger(sidlo?.psc) ? String(sidlo.psc) : '');
  if (!city) return '';
  const first = [street, number+orientation].filter(Boolean).join(' ');
  return [first,[zip.replace(/^(\d{3})(\d{2})$/u,'$1 $2'), city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

export async function aresLookup(value, {signal, request=globalThis.fetch}={}) {
  const ico=aresIco(value);
  if (!ico) throw new Error('Zadejte osm číslic IČO.');
  let response;
  try {
    response=await request(URL+ico,{method:'GET',mode:'cors',credentials:'omit',
      cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal,
      headers:{Accept:'application/json'}});
  } catch (error) {
    if(signal?.aborted) throw error;
    throw new Error('ARES se nepodařilo načíst. Zkontrolujte připojení nebo vyplňte údaje ručně.');
  }
  if (response.status===404) throw new Error('Pro toto IČO ARES nenašel žádnou firmu.');
  if (response.status===429) throw new Error('ARES má teď příliš mnoho dotazů. Zkuste to později nebo vyplňte údaje ručně.');
  if (!response.ok) throw new Error('ARES právě není dostupný. Údaje lze vyplnit ručně.');
  let data;
  try {data=await response.json();} catch {throw new Error('ARES vrátil nečitelnou odpověď. Údaje lze vyplnit ručně.');}
  const name=plain(data?.obchodniJmeno), address=addressFrom(data?.sidlo);
  if (aresIco(data?.ico)!==ico || !name || name.length>220 || address.length>300) {
    throw new Error('Údaje z ARES nešlo bezpečně doplnit. Zkontrolujte IČO nebo údaje vyplňte ručně.');
  }
  const dic=plain(data?.dic).toUpperCase();
  return {ico, name, address, dic:/^CZ\d{8,10}$/.test(dic)?dic:''};
}
