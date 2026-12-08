import hosted from './hosted.mjs';
import {secureResponse} from './platform/security.mjs';

function stagingResponse(response, url) {
  const secured = secureResponse(response, url);
  secured.headers.set('Cache-Control', 'no-store');
  secured.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return secured;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.origin !== env.APP_ORIGIN) {
      return stagingResponse(new Response('Unexpected staging origin.', {status: 421}), url);
    }
    const reportsDisabled = url.pathname === '/api/reports' && env.STAGING_PUBLIC_REPORTS !== 'enabled';
    if (request.method === 'POST' && (reportsDisabled || url.pathname === '/api/tips')) {
      return stagingResponse(Response.json({error: 'Public incident intake is disabled in staging.'}, {status: 403}), url);
    }
    return stagingResponse(await hosted.fetch(request, env, ctx), url);
  },
  scheduled: hosted.scheduled,
};
