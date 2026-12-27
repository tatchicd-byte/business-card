import {readFile,mkdir,writeFile,rm,copyFile} from "node:fs/promises";
import {resolve} from "node:path";
const root=resolve(new URL("..",import.meta.url).pathname);
const page=await readFile(resolve(root,"index.html"),"utf8");
const handler=await readFile(resolve(root,"worker/handler.mjs"),"utf8");
await rm(resolve(root,"dist"),{recursive:true,force:true});
await mkdir(resolve(root,"dist/server"),{recursive:true});
await writeFile(resolve(root,"dist/server/index.js"),"const PAGE = "+JSON.stringify(page)+";\n"+handler);
try{await mkdir(resolve(root,"dist/.openai"),{recursive:true});await copyFile(resolve(root,".openai/hosting.json"),resolve(root,"dist/.openai/hosting.json"));}catch(e){if(e.code!=="ENOENT")throw e;}
