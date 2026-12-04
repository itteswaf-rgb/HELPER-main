import {demand} from './core.mjs';

const csp=[
 "default-src 'self'",
 "script-src 'self' https://challenges.cloudflare.com",
 "style-src 'self'",
 "img-src 'self' data: https://tile.openstreetmap.org",
 "frame-src https://challenges.cloudflare.com",
 "connect-src 'self' https://challenges.cloudflare.com",
 "object-src 'none'",
 "base-uri 'none'",
 "frame-ancestors 'none'",
 "form-action 'self'"
].join('; ');

export function secureResponse(response,url){
 const headers=new Headers(response.headers);
 headers.set('Content-Security-Policy',csp);
 headers.set('X-Frame-Options','DENY');
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Permissions-Policy','geolocation=(self), camera=(self), microphone=(self)');
 if(url.pathname.startsWith('/api/')){
  headers.set('Referrer-Policy','no-referrer');
  headers.set('Cross-Origin-Resource-Policy','same-origin');
  if(!headers.get('Cache-Control')?.includes('no-store'))headers.set('Cache-Control','no-store');
 }else if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 if(url.protocol==='https:')headers.set('Strict-Transport-Security','max-age=31536000');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export function httpsOrigin(value){
  let origin;
  try {origin=new URL(value);}
  catch {demand(false,503,'Service configuration is unavailable.');}
  demand(origin.protocol==='https:'&&value===origin.origin,503,'Service configuration is unavailable.');
  return origin.origin;
}

export function checkRequest(request,url,env){
 if(env.APP_ORIGIN!==undefined)demand(url.origin===httpsOrigin(env.APP_ORIGIN),421,'This request used an unexpected origin.');
 demand(url.pathname.length<=512&&url.search.length<=2048,414,'Request URL is too long.');
 if(request.method!=='POST')return;
 const origin=request.headers.get('Origin'),site=request.headers.get('Sec-Fetch-Site');
 demand((origin===null||origin===url.origin)&&(site===null||site==='same-origin'),403,'Cross-origin request denied.');
}
