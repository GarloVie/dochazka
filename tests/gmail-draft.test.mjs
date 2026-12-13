import test from 'node:test';
import assert from 'node:assert/strict';
import {createGmailDraft, findGmailDraftUrl, isDraftRecipient, makeDraft} from '../dochazka-app/gmail-draft.mjs';
test('validates single distinct recipients without accepting mail-header injection',()=>{
 assert.equal(isDraftRecipient('faktury@example.invalid'),true);
 for(const invalid of ['a@example.invalid,b@example.invalid','a@example.invalid\r\nBcc: b@example.invalid','firma']) {
   assert.equal(isDraftRecipient(invalid),false);
 }
});
test('builds a Gmail draft with PDF, subject, body and no XLSX metadata',async()=>{
 const text='Dobrý den,\nPřikládám návrh.';
 const attachment=new Blob(['%PDF-1.7\nFake'],{type:'application/pdf'});
 const draft=await makeDraft({recipient:'faktury@example.invalid',subject:'Návrh faktury č. 42',body:text,filename:'Navrh-faktury-2026-07-42.pdf',attachment});
 const data=Buffer.from(draft.message.raw,'base64url').toString('utf8');
 assert.match(data,/^To: faktury@example\.invalid\r\n/);
 assert.match(data,/Content-Type: application\/pdf; name="Navrh-faktury-2026-07-42\.pdf"/);
 assert.ok(data.includes(Buffer.from(text.replace('\n','\r\n')).toString('base64')));
 assert.ok(data.includes(Buffer.from(await attachment.arrayBuffer()).toString('base64')));
 const id=await createGmailDraft('FAKE', draft, async (url,params)=>{
  assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/drafts');assert.equal(params.method,'POST');
  assert.equal(params.headers.Authorization,'Bearer FAKE');assert.deepEqual(JSON.parse(params.body),draft);
  return new Response('{"id":"test-draft"}');
 });
 assert.equal(id,'test-draft');
 await assert.rejects(makeDraft({recipient:'faktury@example.invalid',subject:'Test',body:text,filename:'test.xlsx',attachment}),/Příloha/);
});
test('shared formatter still accepts the existing attendance XLSX format',async()=>{
 const attachment=new Blob(['PKsample'],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 const draft=await makeDraft({recipient:'dochazka@example.invalid',subject:'Výkaz',body:'Test',filename:'Vykaz.xlsx',attachment});
 assert.match(Buffer.from(draft.message.raw,'base64url').toString('utf8'),/filename="Vykaz\.xlsx"/);
});

const draftId='r-test-saved';
const viewUrl='https://mail.google.com/mail/?authuser=qa%40example.invalid#all?compose=thread-f:123%2Bmsg-a:r-456';
const rpcResponse=(draft={id:draftId,viewUrl})=>({jsonrpc:'2.0',id:1,result:{structuredContent:draft}});

test('requests only metadata of the exact newly saved Gmail draft',async()=>{
 const actual=await findGmailDraftUrl('FAKE',draftId,async (url,options)=>{
   assert.equal(url,'https://gmailmcp.googleapis.com/mcp/v1');
   assert.equal(options.method,'POST');
   assert.equal(options.redirect,'error');
   assert.equal(options.headers.Authorization,'Bearer FAKE');
   assert.deepEqual(JSON.parse(options.body),{jsonrpc:'2.0',id:1,method:'tools/call',
     params:{name:'get_draft',arguments:{draftId,messageFormat:'METADATA_ONLY'}}});
   return new Response(JSON.stringify(rpcResponse()),{headers:{'Content-Type':'application/json'}});
 });
 assert.equal(actual,viewUrl);
});

test('accepts a verified draft URL in a Google event-stream reply',async()=>{
 const value=rpcResponse();
 value.result={content:[{type:'text',text:JSON.stringify({id:draftId,viewUrl})}]};
 const events=': ping\r\n\r\nevent: message\r\ndata: '+JSON.stringify(value)+'\r\n\r\n';
 assert.equal(await findGmailDraftUrl('FAKE',draftId,async()=>new Response(events,
   {headers:{'Content-Type':'text/event-stream; charset=utf-8'}})),viewUrl);
});

test('returns no link for denied, broken, mismatched, generic, or unsafe draft replies',async()=>{
 for(const bad of [
   new Response('',{status:403}),
   new Response('{not json}'),
   new Response(JSON.stringify({jsonrpc:'2.0',id:1,error:{message:'unavailable'}})),
   new Response(JSON.stringify(rpcResponse({id:'another-draft',viewUrl}))),
   new Response(JSON.stringify(rpcResponse({id:draftId,viewUrl:'https://mail.google.com/mail/#drafts'}))),
   new Response(JSON.stringify(rpcResponse({id:draftId,viewUrl:'https://mail.google.com.attacker.invalid/mail/#drafts?compose=example'}))),
   new Response(JSON.stringify(rpcResponse({id:draftId,viewUrl:'javascript:alert(1)'}))),
 ]){
  assert.equal(await findGmailDraftUrl('FAKE',draftId,async()=>bad),null);
 }
});
