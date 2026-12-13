/** Default office copy. Saved templates take precedence and are never modified. */
export function invoiceMailCopy({profile, month, number}) {
  const values = {mesic:month, cislo:number||'', jmeno:profile.sellerName||''};
  const numberSuffix = number ? ' č. '+number : '';
  const render = value => String(value).replace(/\{(mesic|cislo|jmeno)\}/g, (_, key)=>values[key]);
  return {
    subject: profile.invoiceSubject ? render(profile.invoiceSubject) : 'Faktura'+numberSuffix+' za '+month,
    body: profile.invoiceBody ? render(profile.invoiceBody) :
      'Dobrý den,\n\nv příloze zasílám fakturu'+numberSuffix+' za '+month+'.\n\nS pozdravem'+
      (values.jmeno?'\n'+values.jmeno:'')
  };
}
