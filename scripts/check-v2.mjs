// Run with one JSON object on stdin: {"apiKey":"..."}. Never put keys in arguments.
import {webcrypto} from 'node:crypto';
import {createHandler} from '../api/index.js';
import {createCaptionGateway} from '../src/v2-client.mjs';
globalThis.crypto ??= webcrypto;
let input='';for await(const chunk of process.stdin)input+=chunk;
const {apiKey}=JSON.parse(input);
const handler=createHandler({env:{HAKKA_API_KEY:apiKey}});
let cookie='';
const gateway=createCaptionGateway({fetcher:async(path,options={})=>{
  const headers=new Headers(options.headers);headers.set('Origin','https://captions.test');if(cookie)headers.set('Cookie',cookie);
  const response=await handler.fetch(new Request('https://captions.test'+path,{...options,headers}));
  const issued=response.headers.get('Set-Cookie');if(issued)cookie=issued.split(';')[0];
  return response;
}});
const session=await gateway.api.createSession();
const pass=await gateway.api.voicePass(session.session_id,'hak');
const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
try {
  const translation=await gateway.translate('𠊎今晡日愛去學校，暗晡正轉屋下。',controller.signal);
  console.log(JSON.stringify({sessionCreated:!!session.session_id,voicePass:!!pass.token,voiceUrl:pass.url,translation:translation.text}));
} finally {clearTimeout(timer);}
