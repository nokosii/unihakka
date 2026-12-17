import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../api/index.js';

const origin='https://captions.vercel.app';
const sid='11111111-1111-4111-8111-111111111111';
const env={HAKKA_API_KEY:'hkg_test-only'};
const headers={Origin:origin,Authorization:'Bearer hkt_test','Content-Type':'application/json'};

test('Vercel rewrite preserves the original v2 API path and query parameters',async()=>{
  const handler=createHandler({env,send:async(url,options)=>{
    assert.equal(url,`https://hakkagpt.ouob.net/api/v2/assistant/sessions/${sid}/messages?limit=10&cursor=next`);
    assert.equal(options.headers.get('Authorization'),'Bearer hkt_test');
    return Response.json({items:[]});
  }});
  const response=await handler.fetch(new Request(origin+`/api?__caption_path=v2/assistant/sessions/${sid}/messages&limit=10&cursor=next`,{headers}));
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{items:[]});
});

test('public pathname takes precedence over a caller-supplied rewrite query',async()=>{
  const handler=createHandler({env,send:async(url)=>{
    assert.equal(url,'https://hakkagpt.ouob.net/api/v2/assistant/sessions');
    return Response.json({session_id:sid},{status:201});
  }});
  const response=await handler.fetch(new Request(origin+'/api/v2/assistant/sessions?__caption_path=token',{method:'POST',headers,body:'{}'}));
  assert.equal(response.status,201);
});

test('Vercel handler delivers SSE immediately and propagates client cancellation',async()=>{
  let release, upstreamSignal;
  const gate=new Promise(resolve=>{release=resolve;});
  const handler=createHandler({env,send:async(url,options)=>{
    upstreamSignal=options.signal;
    const stream=new ReadableStream({
      async start(controller){
        controller.enqueue(new TextEncoder().encode('event: accepted\ndata: {}\n\n'));
        await gate;
        if(!options.signal.aborted)controller.enqueue(new TextEncoder().encode('event: final\ndata: {"status":"completed"}\n\n'));
        controller.close();
      },
    });
    return new Response(stream,{headers:{'Content-Type':'text/event-stream'}});
  }});
  const controller=new AbortController();
  const request=new Request(origin+'/api?__caption_path=v2/assistant/text/stream',{method:'POST',headers,body:JSON.stringify({session_id:sid,text:'你好'}),signal:controller.signal});
  const response=await handler.fetch(request);
  assert.equal(response.headers.get('Content-Type'),'text/event-stream');
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  const reader=response.body.getReader();
  try {
    const first=await reader.read();
    assert.match(new TextDecoder().decode(first.value),/event: accepted/);
    assert.equal(upstreamSignal.aborted,false);
    controller.abort();
    assert.equal(upstreamSignal.aborted,true);
  } finally {release();await reader.cancel();reader.releaseLock();}
});

test('unrecognised rewritten paths remain blocked',async()=>{
  const handler=createHandler({env,send:()=>{throw new Error('must not reach upstream');}});
  const response=await handler.fetch(new Request(origin+'/api?__caption_path=v2/auth/tokens',{method:'POST',headers,body:'{}'}));
  assert.equal(response.status,404);
});
