import test from 'node:test';
import assert from 'node:assert/strict';
import {amountInCents,checkInvoice,isoDate,parsePohodaOrder,pdfTextLines,plusDays,priceLine} from '../dochazka-app/invoice-core.mjs';

const order = (str='Zkušební zakázka', value='47 775,00') => [[
  'Europe Automotive Holding, a.s. OBJEDNÁVKA č. 2002601234',
  'IČ: 28394348 Dodavatel: Test',
  'Forma úhrady: Příkazem (splatnost 30 dní) IČ: 12345678',
  'Datum objednávky: 24.07.2026',
  'Označení dodávky Množství J.cena Sleva Cena Kč Celkem',
  'Objednáváme u Vás:',
  str + ' 1 ' + value+' '+value+' '+value,
  'Součet položek '+value+' '+value,
  'CELKEM K ÚHRADĚ '+value,
  'Ekonomický a informační systém POHODA'
]];
const profile={sellerName:'Vzor',sellerAddress:'Vzorová 1',sellerIco:'12345678',
 buyerName:'EAH',buyerAddress:'Praha',buyerIco:'28394348',account:'123456789/0100',vat:'no'};
const meta={issue:'2026-07-31',due:'2026-08-31',vs:'123'};

test('Czech grouping, separators, and exact cent multiplication',()=>{
 assert.equal(amountInCents('47\u00a0775,00'),4777500);
 assert.equal(amountInCents('17\u202f325,00'),1732500);
 assert.equal(amountInCents('1 23,04'),null);
 assert.equal(amountInCents('-10'),null);
 assert.equal(priceLine('1,005','1,00'),101);
 assert.equal(priceLine('0','1'),null);
});
test('text items are grouped by geometry, not PDF reading order',()=>{
 const token=(str,x,y)=>({str,transform:[1,0,0,1,x,y]});
 assert.deepEqual(pdfTextLines([token('last',30,50),token('IČ:',2,100),token('second',20,50),token('12345678',30,99.5)]),
 ['IČ: 12345678','second last']);
});
test('matches sample pattern, one per EAH order, checks totals',()=>{
 const p=parsePohodaOrder(order());
 assert.equal(p.description,'Zkušební zakázka');
 assert.equal(p.supplierIco,'12345678');assert.equal(p.buyerIco,'28394348');
 assert.equal(p.orderDate,'2026-07-24');assert.equal(p.term,30);
 assert.equal(p.sourceTotal,4777500);assert.equal(p.unit,'47775,00');
 const q={...parsePohodaOrder(order('Druhá zakázka','17 325,00')),number:'2002605678'};
 assert.equal(checkInvoice(profile,meta,[p,q]).total,6510000);
 assert.deepEqual(checkInvoice(profile,meta,[p,q]).errors,[]);
});
test('fails closed for mismatch, missing issuer, foreign currency, and multiple rows',()=>{
 let data=order();data[0][8]='CELKEM K ÚHRADĚ 47 774,99';
 assert.throws(()=>parsePohodaOrder(data),/nesouhlasí/);
 data=order();data[0][2]='Forma úhrady: Příkazem (splatnost 30 dní)';
 assert.throws(()=>parsePohodaOrder(data),/IČO dodavatele/);
 assert.throws(()=>parsePohodaOrder(order('Vzor EUR')),/korun/);
 data=order();data[0].splice(7,0,data[0][6]);
 assert.throws(()=>parsePohodaOrder(data),/více položek/);
});
test('duplicates, unresolved files, and identity mismatch block draft',()=>{
 const p=parsePohodaOrder(order());
 assert.match(checkInvoice(profile,meta,[p,p]).errors.join(' '),/dvakrát/);
 assert.match(checkInvoice({...profile,sellerIco:'11111111'},meta,[p]).errors.join(' '),/dodavatele nesouhlasí/);
 assert.match(checkInvoice({...profile,vat:'yes'},meta,[p],1).errors.join(' '),/neplátce.*nepřečtených/);
});
test('payment term calculation does not assume weekend shifts',()=>{
 assert.equal(plusDays('2026-07-31',30),'2026-08-30');
 assert.equal(isoDate('2026-02-31'),'');
 assert.equal(isoDate('2026-12-01'),'2026-12-01');
});
