import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..','artifacts','web');
const port=Number(process.env.PORT||4173);
http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const relative=decodeURIComponent(url.pathname==='/'?'/editor.html':url.pathname);const file=path.resolve(root,'.'+relative);if(!file.startsWith(root+path.sep))throw new Error('Path');const bytes=await fs.readFile(file);const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.zip':'application/zip'}[path.extname(file)]||'application/octet-stream';res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);}catch{res.writeHead(404,{'Content-Type':'text/plain'});res.end('Arquivo não encontrado.');}}).listen(port,'127.0.0.1',()=>console.log(`HexMap Studio: http://127.0.0.1:${port} (somente neste computador)`));
