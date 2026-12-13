import test from 'node:test';
import assert from 'node:assert/strict';
import {aresIco,aresLookup} from '../dochazka-app/ares.mjs';

const response = (data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
test('only an explicitly supplied eight-digit IČO is sent without credentials',async()=>{
  assert.equal(aresIco('0000 1234'),'00001234');
  const signal=new AbortController().signal;
  const data=await aresLookup('0000 1234',{signal,request:async (url,options)=>{
    assert.equal(url,'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/00001234');
    assert.equal(options.signal,signal);
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.body,undefined);
    return response({ico:'00001234',obchodniJmeno:'Zkušební  firma',sidlo:{textovaAdresa:'Vzorová 1, 11000 Praha'},dic:'cz00001234',email:'NEPOUŽÍT'});
  }});
  assert.deepEqual(data,{ico:'00001234',name:'Zkušební firma',address:'Vzorová 1, 110 00 Praha',dic:'CZ00001234'});
  await assert.rejects(aresLookup('1234567',{request:()=>assert.fail('invalid IČO was sent')}),/osm číslic/);
});
test('handles structured address and never guesses missing DIČ',async()=>{
  const data=await aresLookup('12345678',{request:async()=>response({ico:'12345678',obchodniJmeno:'Test',dic:'N/A',
    sidlo:{nazevObce:'Olomouc',nazevUlice:'Zkušební',cisloDomovni:3,cisloOrientacni:2,cisloOrientacniPismeno:'b',psc:77900}})});
  assert.equal(data.address,'Zkušební 3/2b, 779 00 Olomouc');
  assert.equal(data.dic,'');
});
test('wrong company, missing company, rate limit and network failure fail safely',async()=>{
  await assert.rejects(aresLookup('12345678',{request:async()=>response({ico:'87654321',obchodniJmeno:'Jiná firma'})}),/nešlo bezpečně/);
  await assert.rejects(aresLookup('12345678',{request:async()=>response({},404)}),/nenašel žádnou firmu/);
  await assert.rejects(aresLookup('12345678',{request:async()=>response({},429)}),/příliš mnoho dotazů/);
  await assert.rejects(aresLookup('12345678',{request:async()=>{throw new TypeError('network');}}),/ručně/);
});
