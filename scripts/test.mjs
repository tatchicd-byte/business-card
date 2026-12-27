import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
const app=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const map=new Map();
const env={BUCKET:{async get(k){return map.has(k)?{json:async()=>JSON.parse(map.get(k))}:null},async put(k,v){map.set(k,v)},async delete(k){map.delete(k)}}};
async function req(path,method='GET',body,token){
 const headers={origin:'https://cards.example',...(token?{authorization:'Bearer '+token}:{})};
 const r=await app.fetch(new Request('https://cards.example'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env);
 return r;
}
const card={name:'テスト </script><script>alert(1)</script>',affiliation:'テスト',background:'#ffffff',logo:'data:image/webp;base64,AA==',backgroundPhoto:'data:image/webp;base64,AA=='};
const created=await req('/api/cards','POST',card);assert.equal(created.status,201);
const share=await created.json();assert.match(share.id,/^[0-9a-f]{32}$/);assert.match(share.manageKey,/^[0-9a-f]{64}$/);
const view=await req('/card/'+share.id);assert.equal(view.status,200);const page=await view.text();assert.ok(page.includes('data-view="shared"'));assert.ok(page.includes('id="shared-data"'));assert.ok(!page.includes(share.manageKey));assert.ok(!page.includes('テスト </script>'));assert.ok(page.includes('backgroundPhoto'));
const denied=await req('/api/cards/'+share.id,'PUT',card,'0'.repeat(64));assert.equal(denied.status,403);
assert.equal((await req('/api/cards/'+share.id,'PUT',{...card,name:'更新済'},share.manageKey)).status,200);
assert.ok((await (await req('/card/'+share.id)).text()).includes('更新済'));
assert.equal((await req('/api/cards/'+share.id,'DELETE',null,share.manageKey)).status,200);
assert.equal((await req('/card/'+share.id)).status,404);
assert.equal((await req('/api/cards','POST',{...card,backgroundPhoto:'https://example.com/photo.png'})).status,400);
assert.equal((await req('/api/cards','POST',{...card,logo:'data:image/webp;base64,'+'a'.repeat(250001)})).status,400);
const home=await req('/');assert.equal(home.status,200);assert.ok((await home.text()).includes('共有する'));
console.log('Share create, read-only view, authorization, update, revoke, invalid photo, and root verified.');
