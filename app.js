// Skandér – søg eller scan en film og hent alle detaljer fra TMDB.
const $ = s => document.querySelector(s);
const IMG = 'https://image.tmdb.org/t/p/';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- lager ----------
const store = {
  get key() { return localStorage.getItem('tmdbKey') || ''; },
  set key(v) { localStorage.setItem('tmdbKey', v.trim()); },
  get omdb() { return localStorage.getItem('omdbKey') || ''; },
  set omdb(v) { localStorage.setItem('omdbKey', v.trim()); },
  get pending() { try { return JSON.parse(localStorage.getItem('pending') || '[]'); } catch { return []; } },
  savePending(p) { localStorage.setItem('pending', JSON.stringify(p)); },
  get fmt() { return localStorage.getItem('lastFmt') || 'bluray'; },
  set fmt(v) { localStorage.setItem('lastFmt', v); },
  get worker() { return localStorage.getItem('worker') || ''; },
  set worker(v) { localStorage.setItem('worker', v.trim().replace(/\/+$/, '')); },
  get lib() { try { return JSON.parse(localStorage.getItem('lib') || '{}'); } catch { return {}; } },
  save(l) { localStorage.setItem('lib', JSON.stringify(l)); }
};

// ---------- API ----------
async function tmdb(path, params = {}) {
  const k = store.key;
  if (!k) throw new Error('NOKEY');
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('language', 'da-DK');
  for (const [a, b] of Object.entries(params)) u.searchParams.set(a, b);
  const opt = {};
  if (k.length > 40) opt.headers = { Authorization: 'Bearer ' + k };
  else u.searchParams.set('api_key', k);
  const r = await fetch(u, opt);
  if (r.status === 401) throw new Error('BADKEY');
  if (!r.ok) throw new Error('TMDB ' + r.status);
  return r.json();
}

// Stregkode -> produkttitler (gratis prøve-API; dækning af danske udgaver varierer)
async function lookupBarcode(code) {
  if (!store.worker) throw new Error('Ingen Worker-adresse sat under ⚙️');
  const r = await fetch(store.worker + '?upc=' + encodeURIComponent(code));
  if (r.status === 429) throw new Error('RATE');
  if (!r.ok) throw new Error('LOOKUP ' + r.status);
  const j = await r.json();
  return (j.items || []).map(i => i.title).filter(Boolean);
}

function cleanTitle(t) {
  return t
    .replace(/\[.*?\]|\(.*?\)/g, ' ')
    .replace(/\b(blu[- ]?ray|bluray|dvd|4k|uhd|ultra hd|hd|3d|steelbook|widescreen|region \w+|special edition|collector'?s edition|digital copy|\d+[- ]?discs?|disc set|nordic|import|ntsc|pal|komplet|komplette|boks|box|boxset|box set|samling|collection|complete|seasons?|sæsoner?|danish|dansk|danske)\b/gi, ' ')
    .replace(/[+&|/,:–-]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// Flere søgeforslag ud fra produkttitlen: hele den rensede titel, delene før "+" osv., og gradvist kortere titler.
function titleCandidates(raw) {
  const out = [];
  const add = x => { if (x.length < 4) return; x = cleanTitle(x).replace(/[()\[\]]/g, ' ').replace(/\s+/g, ' ').trim(); if (/[\p{L}\p{N}]{2,}/u.test(x) && !out.includes(x)) out.push(x); };
  add(raw);
  for (const part of raw.split(/\s[+&|\/–-]\s|\s*[\[(]/)) add(part);
  const words = cleanTitle(raw).split(' ');
  for (let n = words.length - 1; n >= 1; n--) add(words.slice(0, n).join(' '));
  return out;
}

// ---------- IMDb-rating via OMDb (valgfri) ----------
async function omdbRatings(imdbId) {
  const cache = JSON.parse(localStorage.getItem('omdbCache') || '{}');
  const hit = cache[imdbId];
  if (hit && Date.now() - hit.t < 7 * 864e5) return hit.d;
  const r = await fetch(`https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(store.omdb)}`);
  const j = await r.json();
  if (j.Response === 'False') throw new Error(j.Error || 'OMDb');
  const d = {
    imdb: j.imdbRating !== 'N/A' ? j.imdbRating : '',
    votes: j.imdbVotes !== 'N/A' ? j.imdbVotes : '',
    rt: (j.Ratings || []).find(x => x.Source === 'Rotten Tomatoes')?.Value || '',
    meta: j.Metascore !== 'N/A' ? j.Metascore : ''
  };
  cache[imdbId] = { t: Date.now(), d };
  try { localStorage.setItem('omdbCache', JSON.stringify(cache)); } catch {}
  return d;
}
async function showExtRatings(imdbId) {
  const el = $('#extRatings');
  if (!el || !imdbId || !store.omdb) return;
  try {
    const d = await omdbRatings(imdbId);
    const parts = [d.imdb && `IMDb ★ ${d.imdb}${d.votes ? ` (${d.votes})` : ''}`, d.rt && `🍅 ${d.rt}`, d.meta && `Metacritic ${d.meta}`].filter(Boolean);
    if ($('#extRatings') === el) el.textContent = parts.join(' · ');
  } catch (e) { if ($('#extRatings') === el) el.textContent = 'IMDb-rating kunne ikke hentes (' + e.message + ')'; }
}

// ---------- samling: stregkoder og formater ----------
const FMT = { dvd: 'DVD', bluray: 'Blu-ray', '4k': '4K' };
const codesOf = e => [...new Set([...(e.barcodes || []), e.barcode].filter(Boolean))];
const findByCode = code => Object.values(store.lib).find(e => codesOf(e).includes(code));
function addToLib(r, code, fmt) {
  const l = store.lib, key = keyOf(r.type, r.id);
  const e = l[key] || { id: r.id, type: r.type || 'movie', title: r.title, year: (r.release_date || r.year || '').slice(0, 4), poster: r.poster_path || r.poster, added: Date.now() };
  e.owned = true;
  if (code) e.barcodes = [...new Set([...codesOf(e), code])];
  if (fmt) e.formats = [...new Set([...(e.formats || []), fmt])];
  l[key] = e; store.save(l); renderLib();
  return e;
}
function queueCode(code, title) {
  const p = store.pending;
  if (!p.some(x => x.code === code)) { p.push({ code, title: title || '', added: Date.now() }); store.savePending(p); }
  renderPending();
}
const plainText = x => x.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

// ---------- film og serier ----------
const keyOf = (type, id) => (type === 'tv' ? 'tv' + id : String(id));
const norm = r => ({ ...r, type: r.media_type || 'movie', title: r.title || r.name, release_date: r.release_date || r.first_air_date });
async function searchMulti(q) {
  const d = await tmdb('/search/multi', { query: q, include_adult: 'false' });
  const results = d.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv').map(norm);
  return { total: results.length, results };
}

// ---------- UI-hjælp ----------
function msg(text, err = false) { const m = $('#msg'); m.textContent = text; m.className = 'msg' + (err ? ' err' : ''); }
function explain(e) {
  if (e.message === 'NOKEY') { $('#settings').showModal(); return 'Tilføj din TMDB API-nøgle under ⚙️ først.'; }
  if (e.message === 'BADKEY') return 'TMDB afviste nøglen – tjek den i ⚙️.';
  if (e.message === 'RATE') return 'Stregkode-opslag er sat på pause (daglig grænse). Prøv at søge på titel.';
  return 'Noget gik galt: ' + e.message;
}
function card(m, flags) {
  const poster = m.poster_path || m.poster;
  const year = m.year || (m.release_date || '').slice(0, 4);
  const b = flags ? `<div class="badges">${flags.owned ? '<span title="Ejer">📀</span>' : ''}${flags.seen ? '<span title="Set">👁</span>' : ''}${flags.wish ? '<span title="Ønskeliste">⭐</span>' : ''}${(flags.formats || []).map(f => `<span>${FMT[f] || f}</span>`).join('')}</div>` : '';
  const kind = m.type === 'tv' ? ' · Serie' : '';
  return `<div class="card" data-id="${m.id}" data-type="${m.type || 'movie'}">${b}${poster ? `<img loading="lazy" src="${IMG}w342${poster}" alt="">` : `<div class="noimg">${esc(m.title)}</div>`}<div class="t">${esc(m.title)}<small>${esc(year)}${kind}</small></div></div>`;
}
function showResults(list) {
  const lib = store.lib;
  $('#results').innerHTML = list.map(m => card(m, lib[keyOf(m.type, m.id)])).join('');
  if (!list.length) msg('Ingen film eller serier fundet.');
}

// ---------- søgning ----------
async function searchTitle(q, barcode) {
  msg('Søger…');
  try {
    const d = await searchMulti(q);
    pendingBarcode = barcode || null;
    showResults(d.results);
    if (d.results.length) msg(barcode ? `Stregkode ${barcode} → "${q}". Vælg den rigtige udgave:` : `${d.total} resultater`);
  } catch (e) { msg(explain(e), true); }
}
let pendingBarcode = null;

$('#searchForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#q').value.trim(); if (q) searchTitle(q); });

async function handleBarcode(code) {
  code = code.replace(/\D/g, '');
  if (code.length < 8) return msg('Ugyldig stregkode.', true);
  // Har vi allerede scannet den før?
  const known = findByCode(code);
  if (known) return openDetail(known.id, null, known.type);
  msg(`Slår stregkode ${code} op…`);
  let titles;
  try { titles = await lookupBarcode(code); }
  catch (e) {
    pendingBarcode = code;
    $('#q').focus();
    return msg(`Stregkode ${code} er læst, men automatisk opslag virker ikke herfra (${e.message}). Skriv filmens titel og søg – så gemmes stregkoden på filmen.`, true);
  }
  try {
    if (!titles.length) { msg(`Stregkoden ${code} blev ikke fundet. Søg på titel i stedet.`, true); $('#q').focus(); pendingBarcode = code; return; }
    const m = await findMatches(titles);
    if (m.rel.length) { $('#q').value = m.q; pendingBarcode = code; showResults([...m.rel, ...m.results.filter(r => !m.rel.includes(r))]); return msg(`Stregkode ${code} → "${m.t}". Vælg den rigtige film eller serie:`); }
    if (m.results.length) { $('#q').value = m.q; pendingBarcode = code; showResults(m.results); return msg(`Stregkode ${code} → "${m.t}". Intet sikkert match – tjek listen eller søg manuelt:`); }
    msg(`Fandt produktet ("${titles[0]}"), men ingen filmmatch. Søg manuelt.`, true);
    $('#q').value = cleanTitle(titles[0]); pendingBarcode = code;
  } catch (e) { msg(explain(e), true); }
}
// Finder TMDB-match til produkttitler. rel = resultater hvis titel står i produkttitlen.
async function findMatches(titles) {
  let fallback = null;
  for (const t of titles) {
    const rawPlain = plainText(t);
    for (const q of titleCandidates(t)) {
      const { results } = await searchMulti(q);
      if (!results.length) continue;
      const rel = results.filter(r => { const x = plainText(r.title); return x.length >= 3 && rawPlain.includes(x); });
      if (rel.length) return { q, t, results, rel };
      fallback ??= { q, t, results, rel: [] };
    }
  }
  return fallback || { q: cleanTitle(titles[0] || ''), t: titles[0] || '', results: [], rel: [] };
}
// Auto-valg: kun hvis resultatet er entydigt (ét relevant match, eller et der er klart mest populært)
function autoPick(m) {
  const rel = [...m.rel].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  if (!rel.length) return null;
  if (rel.length === 1 || (rel[0].popularity || 0) >= 2 * (rel[1].popularity || 0)) return rel[0];
  return null;
}
$('#eanForm').addEventListener('submit', e => { e.preventDefault(); handleBarcode($('#ean').value); });

// ---------- detaljer ----------
$('#results').addEventListener('click', e => { const c = e.target.closest('.card'); if (c) openDetail(+c.dataset.id, pendingBarcode, c.dataset.type); });
$('#libGrid').addEventListener('click', e => { const c = e.target.closest('.card'); if (c) openDetail(+c.dataset.id, null, c.dataset.type); });

async function openDetail(id, barcode, type = 'movie') {
  const dlg = $('#detail');
  dlg.innerHTML = '<p class="msg" style="padding:16px">Henter…</p>';
  dlg.showModal();
  try {
    const m = await tmdb('/' + type + '/' + id, { append_to_response: 'credits,videos,watch/providers,' + (type === 'tv' ? 'content_ratings,external_ids' : 'release_dates'), include_video_language: 'da,en,null' });
    renderDetail({ ...m, type }, barcode);
  } catch (e) { dlg.innerHTML = `<p class="msg err" style="padding:16px">${esc(explain(e))}</p><div class="actions"><button onclick="this.closest('dialog').close()">Luk</button></div>`; }
}

function renderDetail(m, barcode) {
  const tv = m.type === 'tv', key = keyOf(m.type, m.id);
  const title = m.title || m.name, origTitle = m.original_title || m.original_name, date = m.release_date || m.first_air_date || '';
  const imdb = m.imdb_id || m.external_ids?.imdb_id;
  const lib = store.lib, cur = lib[key] || {};
  const dir = tv ? (m.created_by || []).map(c => c.name).join(', ') : (m.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).join(', ');
  const writers = [...new Set((m.credits?.crew || []).filter(c => ['Screenplay', 'Writer', 'Story'].includes(c.job)).map(c => c.name))].join(', ');
  const cast = (m.credits?.cast || []).slice(0, 12);
  const trailer = (m.videos?.results || []).filter(v => v.site === 'YouTube' && v.type === 'Trailer').sort((a, b) => (b.iso_639_1 === 'da') - (a.iso_639_1 === 'da'))[0];
  const dk = m['watch/providers']?.results?.DK || {};
  const prov = [...(dk.flatrate || []), ...(dk.rent || []), ...(dk.buy || [])].map(p => p.provider_name);
  const cert = tv ? (m.content_ratings?.results || []).find(r => r.iso_3166_1 === 'DK')?.rating : (m.release_dates?.results || []).find(r => r.iso_3166_1 === 'DK')?.release_dates?.map(r => r.certification).find(Boolean);
  const rt = tv ? m.episode_run_time?.[0] : m.runtime;
  const mins = rt ? (rt >= 60 ? `${Math.floor(rt / 60)}t ${rt % 60}m` : `${rt} min`) : '';
  const tvInfo = tv ? [m.number_of_seasons && `${m.number_of_seasons} sæsoner`, m.number_of_episodes && `${m.number_of_episodes} afsnit`, m.status].filter(Boolean).join(', ') : '';
  const money = n => n ? '$' + n.toLocaleString('da-DK') : '';
  const meta = [tv && 'Serie', date.slice(0, 4), tvInfo, mins, cert && 'Aldersgr. ' + cert, m.vote_average ? `★ ${m.vote_average.toFixed(1)} (${m.vote_count})` : ''].filter(Boolean).join(' · ');
  const chips = a => a?.length ? `<div class="chips">${a.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
  const sec = (t, h) => h ? `<h3>${t}</h3>${h}` : '';
  const dlg = $('#detail');
  dlg.innerHTML = `
    <div class="d-head">
      ${m.poster_path ? `<img src="${IMG}w342${m.poster_path}" alt="">` : ''}
      <div><h2>${esc(title)}</h2>
        ${origTitle && origTitle !== title ? `<div class="meta">${esc(origTitle)}</div>` : ''}
        <div class="meta">${esc(meta)}</div>
        <div class="meta" id="extRatings"></div>
        ${m.tagline ? `<p><em>${esc(m.tagline)}</em></p>` : ''}
        ${[...new Set([...codesOf(cur), barcode].filter(Boolean))].length ? `<div class="meta">Stregkode: ${esc([...new Set([...codesOf(cur), barcode].filter(Boolean))].join(', '))}</div>` : ''}
      </div>
    </div>
    <div class="actions">
      <button data-f="owned" class="${cur.owned ? 'on' : ''}">📀 Ejer</button>
      <button data-f="seen" class="${cur.seen ? 'on' : ''}">👁 Set</button>
      <button data-f="wish" class="${cur.wish ? 'on' : ''}">⭐ Ønskes</button>
    </div>
    <div class="actions fmts">
      ${Object.entries(FMT).map(([k, n]) => `<button data-fmt="${k}" class="${(cur.formats || []).includes(k) ? 'on' : ''}">${n}</button>`).join('')}
    </div>
    <div class="actions"><input id="shelf" placeholder="Hylde / placering (fx Stue, hylde 2)" value="${esc(cur.shelf || '')}"></div>
    <div class="d-body">
      ${sec('Handling', m.overview ? `<p>${esc(m.overview)}</p>` : '')}
      ${sec('Genrer', chips((m.genres || []).map(g => g.name)))}
      ${sec(tv ? 'Skabere' : 'Instruktør', dir ? `<p>${esc(dir)}</p>` : '')}
      ${sec('Manuskript', writers ? `<p>${esc(writers)}</p>` : '')}
      ${sec('Medvirkende', cast.length ? `<div class="cast">${cast.map(c => `<div>${c.profile_path ? `<img loading="lazy" src="${IMG}w185${c.profile_path}" alt="">` : '<img alt="">'}<br>${esc(c.name)}<br><small>${esc(c.character || '')}</small></div>`).join('')}</div>` : '')}
      ${sec('Kan ses på (DK)', chips([...new Set(prov)]))}
      ${sec('Produktion', chips((m.production_companies || []).map(c => c.name)))}
      ${sec('Sprog', chips((m.spoken_languages || []).map(l => l.name || l.english_name)))}
      ${sec('Budget / indtjening', (m.budget || m.revenue) ? `<p>${money(m.budget) || '–'} / ${money(m.revenue) || '–'}</p>` : '')}
      ${sec('Links', `<p>${trailer ? `<a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${esc(trailer.key)}">▶ Trailer</a> · ` : ''}<a target="_blank" rel="noopener" href="https://www.themoviedb.org/${tv ? 'tv' : 'movie'}/${m.id}">TMDB</a>${imdb ? ` · <a target="_blank" rel="noopener" href="https://www.imdb.com/title/${esc(imdb)}">IMDb</a>` : ''}</p>`)}
    </div>
    <div class="actions"><button onclick="this.closest('dialog').close()">Luk</button></div>`;
  showExtRatings(imdb);
  const edit = fn => {
    const l = store.lib;
    const e = l[key] || { id: m.id, type: m.type, title, year: date.slice(0, 4), poster: m.poster_path, added: Date.now() };
    fn(e);
    if (barcode) e.barcodes = [...new Set([...codesOf(e), barcode])];
    if (e.owned || e.seen || e.wish) l[key] = e; else delete l[key];
    store.save(l); renderLib();
    if (barcode) pendingBarcode = null;
    return e;
  };
  dlg.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    const e = edit(e => { e[b.dataset.f] = !e[b.dataset.f]; });
    b.classList.toggle('on', !!e[b.dataset.f]);
  });
  dlg.querySelectorAll('[data-fmt]').forEach(b => b.onclick = () => {
    const f = b.dataset.fmt;
    const e = edit(e => { const s = new Set(e.formats || []); s.has(f) ? s.delete(f) : s.add(f); e.formats = [...s]; if (e.formats.length) e.owned = true; });
    b.classList.toggle('on', (e.formats || []).includes(f));
    dlg.querySelector('[data-f=owned]').classList.toggle('on', !!e.owned);
  });
  $('#shelf').onchange = ev => { const v = ev.target.value.trim(); edit(e => { e.shelf = v; if (v) e.owned = true; }); dlg.querySelector('[data-f=owned]').classList.toggle('on', !!(store.lib[key]?.owned)); };
}

// ---------- samling ----------
function renderLib() {
  const l = Object.values(store.lib), f = $('#filter').value, q = $('#libq').value.toLowerCase();
  const list = l.filter(m => (f === 'all' || m[f]) && m.title.toLowerCase().includes(q)).sort((a, b) => a.title.localeCompare(b.title, 'da'));
  $('#libGrid').innerHTML = list.map(m => card(m, m)).join('');
  $('#libEmpty').hidden = !!l.length;
  $('#count').textContent = l.length ? `(${l.length})` : '';
}
$('#filter').onchange = $('#libq').oninput = renderLib;

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  $('#tab-search').hidden = b.dataset.tab !== 'search';
  $('#tab-lib').hidden = b.dataset.tab !== 'lib';
});

// ---------- scanner ----------
let stream, scanning = false, zxingControls, batchMode = false;
const recent = new Map();
function logLine(text) {
  const li = document.createElement('li'); li.textContent = text;
  $('#batchLog').prepend(li); return li;
}
async function onBatchCode(raw) {
  const code = String(raw).replace(/\D/g, '');
  if (code.length < 8 || recent.get(code) > Date.now() - 8000) return;
  recent.set(code, Date.now());
  navigator.vibrate?.(60);
  const fmt = $('#batchFmt').value; store.fmt = fmt;
  const known = findByCode(code);
  if (known) { addToLib(known, null, fmt); return logLine(`↺ ${known.title} – allerede i samlingen${fmt ? ' (+' + FMT[fmt] + ')' : ''}`); }
  const li = logLine(`… ${code}`);
  try {
    const titles = await lookupBarcode(code);
    if (!titles.length) { queueCode(code, ''); return li.textContent = `? ${code} – ikke fundet, gemt til senere`; }
    const m = await findMatches(titles), pick = autoPick(m);
    if (pick) { addToLib(pick, code, fmt); li.textContent = `✓ ${pick.title} (${(pick.release_date || '').slice(0, 4)}) – ${FMT[fmt]}`; }
    else { queueCode(code, titles[0]); li.textContent = `? ${code} "${titles[0]}" – usikkert, gemt til senere`; }
  } catch (e) { queueCode(code, ''); li.textContent = `! ${code} – ${e.message === 'RATE' ? 'daglig grænse nået' : e.message === 'NOKEY' ? 'mangler TMDB-nøgle' : e.message}, gemt til senere`; }
}
async function startScan(batch = false) {
  const dlg = $('#scanner'), video = $('#video');
  batchMode = batch === true; recent.clear();
  $('#batchBox').hidden = !batchMode; $('#batchLog').innerHTML = '';
  if (batchMode) $('#batchFmt').value = store.fmt;
  dlg.showModal(); scanning = true; $('#scanMsg').textContent = batchMode ? 'Hurtig-scan: hold én stregkode ad gangen foran kameraet' : 'Ret kameraet mod stregkoden';
  const onCode = code => { if (batchMode) onBatchCode(code); else { stopScan(); handleBarcode(code); } };
  try {
    let native = false;
    if ('BarcodeDetector' in window) {
      try { native = (await BarcodeDetector.getSupportedFormats()).includes('ean_13'); } catch {}
    }
    if (native) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      video.srcObject = stream; await video.play();
      const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      (async function loop() {
        if (!scanning) return;
        try { const r = await det.detect(video); if (r[0]) { onCode(r[0].rawValue); if (!batchMode) return; } } catch {}
        setTimeout(loop, 150);
      })();
    } else {
      $('#scanMsg').textContent = 'Henter scanner-bibliotek…';
      const [{ BrowserMultiFormatReader }, lib] = await Promise.all([
        import('https://esm.sh/@zxing/browser@0.1.5'),
        import('https://esm.sh/@zxing/library@0.21.3').catch(() => null)
      ]);
      let hints;
      if (lib) {
        hints = new Map();
        hints.set(lib.DecodeHintType.POSSIBLE_FORMATS, [lib.BarcodeFormat.EAN_13, lib.BarcodeFormat.EAN_8, lib.BarcodeFormat.UPC_A, lib.BarcodeFormat.UPC_E]);
        hints.set(lib.DecodeHintType.TRY_HARDER, true);
      }
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 100 });
      zxingControls = await reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }, video, r => { if (r && scanning) onCode(r.getText()); });
      $('#scanMsg').textContent = (batchMode ? 'Hurtig-scan: ' : '') + 'hold stregkoden 15–25 cm fra kameraet, fladt og med godt lys';
    }
  } catch (e) {
    $('#scanMsg').textContent = 'Kunne ikke starte scanneren (' + (e.name || e.message) + '). Tjek kamera-tilladelsen, eller skriv stregkoden manuelt.';
  }
}
function stopScan() {
  scanning = false;
  zxingControls?.stop(); zxingControls = null;
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  $('#scanner').close();
}
$('#scanBtn').onclick = () => startScan(false);
$('#batchBtn').onclick = () => startScan(true);
$('#scanClose').onclick = stopScan;
$('#scanner').addEventListener('cancel', () => { scanning = false; zxingControls?.stop(); stream?.getTracks().forEach(t => t.stop()); });
$('#batchFmt').onchange = e => { store.fmt = e.target.value; };

// ---------- mangler match ----------
let resolving = null, resolveResults = [];
function renderPending() {
  const p = store.pending;
  $('#pendingBox').hidden = !p.length; $('#pendingCount').textContent = p.length;
  $('#pendingList').innerHTML = p.map(x => `<div class="pend" data-code="${esc(x.code)}"><div><b>${esc(x.code)}</b><small>${esc(x.title || 'ikke fundet i stregkode-databasen')}</small></div><button data-act="find">Find film</button><button data-act="del" title="Fjern">✕</button></div>`).join('');
}
$('#pendingList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const code = b.closest('.pend').dataset.code;
  if (b.dataset.act === 'del') { store.savePending(store.pending.filter(x => x.code !== code)); return renderPending(); }
  const item = store.pending.find(x => x.code === code);
  resolving = code; $('#resolveCode').textContent = code;
  $('#resolveQ').value = cleanTitle(item?.title || ''); $('#resolveFmt').value = store.fmt;
  $('#resolveGrid').innerHTML = ''; $('#resolve').showModal();
  if ($('#resolveQ').value) $('#resolveForm').requestSubmit();
});
$('#resolveForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#resolveQ').value.trim(); if (!q) return;
  $('#resolveGrid').innerHTML = '<p class="msg">Søger…</p>';
  try { resolveResults = (await searchMulti(q)).results; $('#resolveGrid').innerHTML = resolveResults.map(m => card(m, store.lib[keyOf(m.type, m.id)])).join('') || '<p class="msg">Ingen fund.</p>'; }
  catch (err) { $('#resolveGrid').innerHTML = `<p class="msg err">${esc(explain(err))}</p>`; }
});
$('#resolveGrid').addEventListener('click', e => {
  const c = e.target.closest('.card'); if (!c) return;
  const r = resolveResults.find(x => x.id === +c.dataset.id && x.type === c.dataset.type); if (!r) return;
  const fmt = $('#resolveFmt').value; store.fmt = fmt;
  addToLib(r, resolving, fmt);
  store.savePending(store.pending.filter(x => x.code !== resolving));
  renderPending(); $('#resolve').close();
});
$('#resolveClose').onclick = () => $('#resolve').close();

// ---------- indstillinger / backup ----------
$('#settingsBtn').onclick = () => { $('#keyInput').value = store.key; $('#workerInput').value = store.worker; $('#omdbInput').value = store.omdb; $('#settings').showModal(); };
$('#settingsSave').onclick = () => { store.key = $('#keyInput').value; store.worker = $('#workerInput').value; store.omdb = $('#omdbInput').value; $('#settings').close(); msg(''); };
$('#settingsClose').onclick = () => $('#settings').close();
$('#exportBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ lib: store.lib, pending: store.pending }, null, 1)], { type: 'application/json' }));
  a.download = 'skander-samling.json'; a.click();
};
$('#importBtn').onclick = () => $('#importFile').click();
$('#importFile').onchange = async e => {
  try {
    const j = JSON.parse(await e.target.files[0].text());
    const lib = j.lib || j;
    store.save({ ...store.lib, ...lib });
    if (j.pending) store.savePending([...store.pending, ...j.pending.filter(x => !store.pending.some(p => p.code === x.code))]);
    renderLib(); renderPending(); $('#settings').close();
  } catch { alert('Ugyldig fil.'); }
};

if (!store.key) msg('Tilføj din gratis TMDB API-nøgle under ⚙️ for at komme i gang.');
renderLib(); renderPending();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
window.skander = { onBatchCode, handleBarcode };
