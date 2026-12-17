const GATEWAY = 'https://hakkagpt.ouob.net';
const PREFIX = '/api/v2/assistant';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const json = (data, status=200, headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const allowed = (path, method) => {
  if (!path.startsWith(PREFIX + '/')) return false;
  const relative = path.slice(PREFIX.length);
  if (method === 'POST') return ['/sessions','/text/stream','/text/cancel','/voice/pass'].includes(relative);
  if (method !== 'GET') return false;
  return relative === '/sessions' || new RegExp(`^/sessions/${UUID}/(messages|pending|requests/${UUID}(/stream)?)$`,'i').test(relative);
};
async function cookieUser(request, key) {
  const signingKey = await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const raw = request.headers.get('Cookie')?.split(';').map(item=>item.trim()).find(item=>item.startsWith('caption_visitor='))?.slice(16);
  if (raw && raw.length < 150) {
    const [id,signature] = raw.split('.');
    if (new RegExp(`^${UUID}$`,'i').test(id) && /^[0-9a-f]{64}$/.test(signature || '')) {
      const bytes=Uint8Array.from(signature.match(/../g),part=>parseInt(part,16));
      if (await crypto.subtle.verify('HMAC',signingKey,bytes,new TextEncoder().encode(id))) return {userId:'captions-'+id};
    }
  }
  const id=crypto.randomUUID();
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',signingKey,new TextEncoder().encode(id)));
  const signature=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  return {userId:'captions-'+id,cookie:`caption_visitor=${id}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400`};
}
export async function api(request, env, send=(input,init)=>fetch(input,init)) {
  const url=new URL(request.url);
  if (url.pathname !== '/api/token' && !allowed(url.pathname,request.method)) return json({error:'not_found',message:'找不到此操作。'},404);
  if (url.pathname === '/api/token' && request.method !== 'POST') return json({error:'method_not_allowed',message:'不支援此操作。'},405);
  const origin=request.headers.get('Origin');
  if ((origin && origin !== url.origin) || (request.method !== 'GET' && origin !== url.origin)) return json({error:'invalid_origin',message:'不允許此來源。'},403);
  if (!env.HAKKA_API_KEY) return json({error:'not_configured',message:'尚未設定 hakkaGPT v2 API 金鑰。'},503);
  try {
    if (url.pathname === '/api/token') {
      const identity=await cookieUser(request,env.HAKKA_API_KEY);
      const response=await send(GATEWAY+'/api/v2/auth/tokens',{method:'POST',headers:{Authorization:'Bearer '+env.HAKKA_API_KEY,'X-User-ID':identity.userId},redirect:'manual',signal:AbortSignal.timeout(15000)});
      if (!response.ok) { await response.body?.cancel(); return json({error:'token_unavailable',message:'無法取得 hakkaGPT v2 權杖，請稍後重試。'},502); }
      const data=await response.json();
      if (!data.token?.startsWith('hkt_') || !data.expires_at) return json({error:'invalid_token_response',message:'語音平台權杖回應不完整。'},502);
      return json({token:data.token,expires_at:data.expires_at,user_id:identity.userId},200,identity.cookie ? {'Set-Cookie':identity.cookie}:{});
    }
    const authorization=request.headers.get('Authorization');
    if (!/^Bearer hkt_[a-zA-Z0-9._-]+$/.test(authorization || '')) return json({error:'invalid_token',message:'請重新取得服務權杖。'},401);
    if (Number(request.headers.get('Content-Length')) > 131072) return json({error:'body_too_large',message:'請求過長。'},413);
    const headers = new Headers({Authorization:authorization});
    for (const name of ['Content-Type','Accept']) if(request.headers.get(name)) headers.set(name,request.headers.get(name));
    let body;
    if (request.method === 'POST') { body=await request.arrayBuffer(); if(body.byteLength>131072)return json({error:'body_too_large',message:'請求過長。'},413); }
    const response=await send(GATEWAY+url.pathname+url.search,{method:request.method,headers,body,redirect:'manual',signal:request.signal});
    const out=new Headers({'Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
    for(const name of ['Content-Type','X-Request-ID']) if(response.headers.get(name))out.set(name,response.headers.get(name));
    return new Response(response.body,{status:response.status,headers:out});
  } catch (error) {
    console.error('hakkagpt_gateway_request_failed', {name:error?.name,code:error?.cause?.code,message:String(error?.message||'').replace(/(?:hkg_|hkt_)[a-zA-Z0-9._-]+/g,'[redacted]')});
    return json({error:'gateway_unavailable',message:'hakkaGPT v2 暫時無法連線，請稍後重試。'},503);
  }
}
