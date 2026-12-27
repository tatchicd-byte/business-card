const MAX_BODY = 1_200_000;
const LIMITS={name:80,affiliation:150,postal:24,address:250,phone:50,mobile:50,email:200,instagram:500,website:500,logo:250000,background:7,backgroundPhoto:800000};
const CARD_ID=/^[a-f0-9]{32}$/;
const MANAGE=/^[a-f0-9]{64}$/;
const IMAGE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const COLOR=/^#[a-f0-9]{6}$/i;
const HEADERS={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow","content-security-policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...HEADERS,"content-type":"application/json; charset=utf-8"}});
const html=(body,status=200)=>new Response(body,{status,headers:{...HEADERS,"content-type":"text/html; charset=utf-8"}});
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,"0")).join("");
const hash=async key=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,"0")).join("");
const escJson=value=>JSON.stringify(value).replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
const notFound=()=>html('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>名刺が見つかりません</title><style>body{font-family:system-ui,sans-serif;max-width:440px;margin:60px auto;padding:24px;color:#222}h1{font-size:24px}p{line-height:1.7}</style><h1>名刺が見つかりません</h1><p>共有が停止されたか、リンクが間違っている可能性があります。</p></html>',404);
const keyFor=id=>"shared-cards/"+id+".json";
async function readBody(request){
  const advertised=Number(request.headers.get("content-length")||"0");
  if(advertised>MAX_BODY)throw new Error("名刺データが大きすぎます。");
  if(!request.body)throw new Error("名刺データがありません。");
  const reader=request.body.getReader(),decoder=new TextDecoder();let size=0,value="";
  while(true){const {value:chunk,done}=await reader.read();if(done)break;size+=chunk.byteLength;if(size>MAX_BODY){await reader.cancel();throw new Error("名刺データが大きすぎます。");}value+=decoder.decode(chunk,{stream:true});}
  value+=decoder.decode();
  let obj;try{obj=JSON.parse(value);}catch{throw new Error("名刺データの形式が正しくありません。");}
  if(!obj||Array.isArray(obj)||typeof obj!=="object")throw new Error("名刺データの形式が正しくありません。");
  const card={};
  for(const [field,max] of Object.entries(LIMITS)){
    const v=obj[field]??"";
    if(typeof v!=="string"||v.length>max)throw new Error("入力内容または写真のサイズを確認してください。");
    if((field==="logo"||field==="backgroundPhoto")&&v&&!IMAGE.test(v))throw new Error("対応していない画像形式です。");
    if(field==="background"&&!COLOR.test(v))throw new Error("背景色が正しくありません。");
    card[field]=v;
  }
  return card;
}
async function fetchRecord(bucket,id){const object=await bucket.get(keyFor(id));return object?await object.json():null;}
function sameOrigin(request,url){const origin=request.headers.get("origin");return (!origin||origin===url.origin)&&(!request.headers.get("sec-fetch-site")||["same-origin","none"].includes(request.headers.get("sec-fetch-site")));}
async function handle(request,env){
  const url=new URL(request.url),path=url.pathname,method=request.method;
  if(path==="/"||path==="/index.html"){
    if(method!=="GET"&&method!=="HEAD")return json({error:"メソッドが許可されていません。"},405);
    return method==="HEAD"?new Response(null,{headers:{...HEADERS,"content-type":"text/html; charset=utf-8"}}):html(PAGE);
  }
  if(path==="/robots.txt")return new Response("User-agent: *\nDisallow: /card/\nDisallow: /api/\n",{headers:{"content-type":"text/plain; charset=utf-8"}});
  const cardMatch=path.match(/^\/card\/([a-f0-9]{32})\/?$/);
  const apiMatch=path.match(/^\/api\/cards\/([a-f0-9]{32})$/);
  if(cardMatch&&(method==="GET"||method==="HEAD")){
    if(!env.BUCKET)return html("共有ストレージが利用できません。",503);
    const record=await fetchRecord(env.BUCKET,cardMatch[1]);
    if(!record)return notFound();
    const page=PAGE.replace('<html lang="ja">','<html lang="ja" data-view="shared">').replace("<!--SHARED_DATA-->",'<script type="application/json" id="shared-data">'+escJson(record.card)+'</script>');
    return method==="HEAD"?new Response(null,{headers:{...HEADERS,"content-type":"text/html; charset=utf-8"}}):html(page);
  }
  if(path!=="/api/cards"&&!apiMatch)return notFound();
  if(!env.BUCKET)return json({error:"共有ストレージが設定されていません。"},503);
  if(!sameOrigin(request,url))return json({error:"許可されていないアクセスです。"},403);
  if(method==="POST"&&path==="/api/cards"){
    let card;try{card=await readBody(request);}catch(e){return json({error:e.message},400);}
    const id=randomHex(16),manageKey=randomHex(32);
    await env.BUCKET.put(keyFor(id),JSON.stringify({card,manageHash:await hash(manageKey)}),{httpMetadata:{contentType:"application/json"}});
    return json({id,manageKey},201);
  }
  if(apiMatch&&(method==="PUT"||method==="DELETE")){
    const id=apiMatch[1],record=await fetchRecord(env.BUCKET,id);
    if(!record)return json({error:"共有リンクは存在しません。"},404);
    const auth=request.headers.get("authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"";
    if(!MANAGE.test(token)||await hash(token)!==record.manageHash)return json({error:"共有を管理する権限がありません。"},403);
    if(method==="DELETE"){await env.BUCKET.delete(keyFor(id));return json({ok:true});}
    let card;try{card=await readBody(request);}catch(e){return json({error:e.message},400);}
    await env.BUCKET.put(keyFor(id),JSON.stringify({card,manageHash:record.manageHash}),{httpMetadata:{contentType:"application/json"}});
    return json({id});
  }
  return json({error:"メソッドが許可されていません。"},405);
}
export default {async fetch(request,env){try{return await handle(request,env);}catch{return json({error:"共有サーバーでエラーが発生しました。もう一度お試しください。"},500);}}};
