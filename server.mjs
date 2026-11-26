import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const files={'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/dist/app.js':['dist/app.js','text/javascript; charset=utf-8'],'/dist/parser.js':['dist/parser.js','text/javascript; charset=utf-8'],'/dist/render.js':['dist/render.js','text/javascript; charset=utf-8']};
const port=Number(process.env.PORT||3000);
createServer(async(req,res)=>{const file=files[req.url?.split('?')[0]];if(!Array.isArray(file)){res.writeHead(404);res.end('Not found');return;}try{const body=await readFile(new URL('./public/'+file[0],import.meta.url));res.writeHead(200,{'Content-Type':file[1],'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'"});res.end(body);}catch{res.writeHead(500);res.end('Build missing. Run npm run build.');}}).listen(port,'127.0.0.1',()=>console.log(`MathFlow: http://localhost:${port}`));
