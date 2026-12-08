// Skandér – lille Cloudflare Worker der slår stregkoder (EAN/UPC) op og tillader browserkald (CORS).
// Kun din egen side må bruge den. Svar caches i 30 dage, så den daglige grænse hos UPCitemdb rækker længere.
const ALLOW = [
  'https://wub10net-ha.github.io',
  'http://localhost:8000',
];

const json = (obj, status, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...extra } });

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' };

    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400' } });
    }
    if (!ALLOW.includes(origin)) return json({ error: 'forbidden' }, 403);

    const code = new URL(req.url).searchParams.get('upc') || '';
    if (!/^\d{8,14}$/.test(code)) return json({ error: 'ugyldig stregkode' }, 400, cors);

    const cache = caches.default;
    const key = new Request('https://skander.cache/upc/' + code);
    const hit = await cache.match(key);
    if (hit) return new Response(hit.body, { status: hit.status, headers: { 'Content-Type': 'application/json', ...cors } });

    const r = await fetch('https://api.upcitemdb.com/prod/trial/lookup?upc=' + code, { headers: { 'User-Agent': 'skander-private/1.0' } });
    const body = await r.text();
    if (r.ok) {
      ctx.waitUntil(cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=2592000' } })));
    }
    return new Response(body, { status: r.status, headers: { 'Content-Type': 'application/json', ...cors } });
  },
};
