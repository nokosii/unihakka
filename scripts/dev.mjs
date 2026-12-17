import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import handler from '../api/index.js';

const port=Number(process.env.PORT || 5187);
const server=http.createServer(async(req,res)=>{
  const controller=new AbortController();
  const disconnected=()=>{if(!res.writableEnded)controller.abort();};
  req.on('aborted',disconnected);res.on('close',disconnected);
  try {
    const url=new URL(req.url,`http://localhost:${port}`);
    if(url.pathname.startsWith('/api/')){
      const parts=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>131072){res.writeHead(413);res.end('Request too large');return;}parts.push(chunk);}
      const request=new Request(url,{method:req.method,headers:req.headers,signal:controller.signal,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(parts)}:{})});
      const response=await handler.fetch(request);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
    } else {
      if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
      const files={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
      const file=files[url.pathname];if(!file){res.writeHead(404);res.end('Not found');return;}
      const body=await readFile(new URL('../dist/'+file[0],import.meta.url));
      res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:body);
    }
  } catch(error){if(!controller.signal.aborted){console.error(error.name);if(!res.headersSent)res.writeHead(500);res.end('Local preview error. Run npm run build first.');}}
  finally{req.off('aborted',disconnected);res.off('close',disconnected);}
});
server.listen(port,'127.0.0.1',()=>console.log(`Local: http://localhost:${port}`));
