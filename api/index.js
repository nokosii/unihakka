import { api } from '../server/gateway.js';

// Native Vercel Node.js Web handler: preserve streaming bodies and cancellation.
// Vercel versions can expose either the public URL or the rewritten destination.
export function createHandler({ env = process.env, send } = {}) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const routedPath = url.searchParams.get('__caption_path');
      if (url.pathname === '/api' || url.pathname === '/api/index') {
        if (!routedPath) return Response.json({error:'not_found',message:'找不到此操作。'}, {status:404});
        url.pathname = '/api/' + routedPath;
      }
      url.searchParams.delete('__caption_path');
      return api(new Request(url, request), env, send);
    },
  };
}

export default createHandler();
