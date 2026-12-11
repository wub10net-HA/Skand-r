// Indkøbsliste-synk: Cloudflare Worker + KV-lager (binding hedder LIST).
// GET  /list?code=KODE  -> { items: [...] }
// PUT  /list?code=KODE  <- { items: [...] }   (flettes med det gemte; nyeste ændring pr. vare vinder)
// Koden fungerer som adgangskode: kun dem der kender den kan læse/skrive listen.
const ALLOW = [
  'https://wub10net-ha.github.io',
  'http://localhost:8000',
];
const MAX_ITEMS = 1500, TTL_DAYS = 30;

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...extra } });

// Flet to lister: pr. id vinder nyeste 'u' (ved lighed vinder sletning). Gamle slettemarkeringer ryddes.
export function merge(a, b, now = Date.now()) {
  const m = new Map();
  for (const it of [...a, ...b]) {
    if (!it || typeof it.id === 'undefined') continue;
    const cur = m.get(it.id);
    const u = it.u || 0, cu = cur ? cur.u || 0 : -1;
    if (!cur || u > cu || (u === cu && it.del && !cur.del)) m.set(it.id, it);
  }
  const cutoff = now - TTL_DAYS * 864e5;
  return [...m.values()].filter(i => !(i.del && (i.u || 0) < cutoff)).slice(0, MAX_ITEMS);
}

const clean = i => ({
  id: i.id, name: String(i.name ?? '').slice(0, 120), cat: String(i.cat ?? '').slice(0, 60),
  done: !!i.done, u: Number(i.u) || 0, ...(i.del ? { del: true } : {}),
});

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' };
    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, PUT', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (!ALLOW.includes(origin)) return json({ error: 'forbidden' }, 403);
    const url = new URL(req.url);
    const code = url.searchParams.get('code') || '';
    if (url.pathname !== '/list' || !/^[A-Za-z0-9_-]{8,64}$/.test(code)) return json({ error: 'ugyldig kode' }, 400, cors);
    const key = 'list:' + code;
    const stored = (await env.LIST.get(key, 'json')) || { items: [] };

    if (req.method === 'GET') return json({ items: stored.items }, 200, cors);
    if (req.method === 'PUT') {
      let body;
      try { body = await req.json(); } catch { return json({ error: 'ugyldig json' }, 400, cors); }
      if (!Array.isArray(body.items) || body.items.length > MAX_ITEMS) return json({ error: 'ugyldige varer' }, 400, cors);
      const items = merge(stored.items, body.items.map(clean));
      await env.LIST.put(key, JSON.stringify({ items }), { expirationTtl: 60 * 864e2 * 365 });
      return json({ items }, 200, cors);
    }
    return json({ error: 'method' }, 405, cors);
  },
};
