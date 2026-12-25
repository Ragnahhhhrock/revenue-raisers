const HOST = 'revenueraisers.30products30days.com';

// Serves the game from one address and adds security headers.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'revenuraisers.30products30days.com') {
      url.hostname = HOST;
      return Response.redirect(url.toString(), 301);
    }
    const response = await env.ASSETS.fetch(request), headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Strict-Transport-Security', 'max-age=31536000');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://30products30days.com; media-src blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
    return new Response(response.body, { status: response.status, headers });
  },
};
