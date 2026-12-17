import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {api} from '../server/gateway.js';
import {createCaptionGateway} from '../src/v2-client.mjs';
globalThis.crypto ??= webcrypto;
const env = {HAKKA_API_KEY:'hkg_test-server-secret'};
const request = (path,body={},headers={}) => new Request('https://captions.test'+path,{method:'POST',headers:{Origin:'https://captions.test',...headers},body:JSON.stringify(body)});
test('token exchange binds a signed visitor identity; key never leaves the server',async()=>{
  const users=[];
  const send=async(url,options)=>{
    assert.equal(url,'https://hakkagpt.ouob.net/api/v2/auth/tokens');
    assert.equal(options.headers.Authorization,'Bearer '+env.HAKKA_API_KEY);
    users.push(options.headers['X-User-ID']);
    return Response.json({token:'hkt_user',expires_at:'2099-01-01T00:00:00Z',internal_secret:'must-not-leak'});
  };
  const first=await api(request('/api/token'),env,send);
  const cookie=first.headers.get('Set-Cookie').split(';')[0];
  const data=await first.json();
  assert.equal(data.token,'hkt_user'); assert.ok(!JSON.stringify(data).includes('secret'));
  assert.match(first.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
  await api(request('/api/token',{}, {Cookie:cookie}),env,send);
  await api(request('/api/token',{}, {Cookie:cookie.replace(/.$/,'z')}),env,send);
  assert.equal(users[0],users[1]);assert.notEqual(users[0],users[2]);
});
test('proxy only forwards user tokens to approved v2 paths',async()=>{
  const response=await api(request('/api/v2/assistant/sessions',{}, {Authorization:'Bearer hkt_example'}),env,async(url,options)=>{
    assert.equal(url,'https://hakkagpt.ouob.net/api/v2/assistant/sessions');
    assert.equal(options.headers.get('Authorization'),'Bearer hkt_example');
    assert.equal(options.headers.get('Cookie'),null);
    return Response.json({session_id:'test'}, {status:201});
  });assert.equal(response.status,201);
  assert.equal((await api(request('/api/v2/assistant/sessions',{}, {Authorization:'Bearer '+env.HAKKA_API_KEY}),env)).status,401);
  assert.equal((await api(request('/api/token',{}, {Origin:'https://other.test'}),env)).status,403);
  assert.equal((await api(request('/api/v2/auth/tokens'),env)).status,404);
  assert.equal((await api(request('/api/connect'),env)).status,404);
});
test('SDK refreshes an expired user token once and keeps request payload intact',async()=>{
  let minted=0, sessions=0;
  const gateway=createCaptionGateway({fetcher:async(url,options)=>{
    if(url==='/api/token') return Response.json({token:'hkt_'+(++minted),user_id:'visitor',expires_at:'2099-01-01T00:00:00Z'});
    assert.equal(url,'/api/v2/assistant/sessions');
    sessions++;
    if(sessions===1)return Response.json({error:'invalid_token',message:'expired'},{status:401});
    assert.equal(new Headers(options.headers).get('Authorization'),'Bearer hkt_2');
    return Response.json({session_id:'session'});
  }});
  assert.equal((await gateway.api.createSession()).session_id,'session');
  assert.equal(minted,2);assert.equal(sessions,2);
});
