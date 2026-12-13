import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceMailCopy} from '../dochazka-app/invoice-mail-copy.mjs';

test('default copy includes a supplied invoice number, month and signature',()=>{
 const result=invoiceMailCopy({profile:{sellerName:'Zkušební autor'},month:'červenec 2026',number:'20260008'});
 assert.equal(result.subject,'Faktura č. 20260008 za červenec 2026');
 assert.equal(result.body,'Dobrý den,\n\nv příloze zasílám fakturu č. 20260008 za červenec 2026.\n\nS pozdravem\nZkušební autor');
});
test('a missing invoice number does not leave an empty label',()=>{
 const result=invoiceMailCopy({profile:{},month:'prosinec 2026',number:''});
 assert.equal(result.subject,'Faktura za prosinec 2026');
 assert.equal(result.body,'Dobrý den,\n\nv příloze zasílám fakturu za prosinec 2026.\n\nS pozdravem');
});
test('custom subject and body win and are not rewritten in storage',()=>{
 const profile={invoiceSubject:'Náš doklad {cislo}',invoiceBody:'Dobrý den. {mesic} / {jmeno}',sellerName:'Zkušební autor',invoiceTo:'faktury@example.invalid'};
 const result=invoiceMailCopy({profile,month:'červenec 2026',number:'20260008'});
 assert.deepEqual(result,{subject:'Náš doklad 20260008',body:'Dobrý den. červenec 2026 / Zkušební autor'});
 assert.equal(profile.invoiceSubject,'Náš doklad {cislo}');
 assert.equal(profile.invoiceTo,'faktury@example.invalid');
});
