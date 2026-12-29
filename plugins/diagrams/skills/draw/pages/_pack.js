/* First on a page compare.js wrote with --pack, before the page's own scripts: the pictures are in pack/*.json, not in files of
   their own. PACKS = { base, fonts: [files], packs: { file: [the pictures in it] } }. This fetches the packs, those on show
   first, and gives every data-dgcmp-src, -srcset, -href and -poster a blob: URL. The page's own scripts see the pictures at
   their old addresses: fetch(), an image's src and a download link all answer from the packs. */
const where = new Map(Object.entries(PACKS.packs).flatMap(([p, l]) => l.map(f => [f, p]))), here = new URL('.', location.href), made = new Map(), got = new Map(), fetch0 = window.fetch.bind(window);
const from = new URL(PACKS.base ? PACKS.base.split('/').map(encodeURIComponent).join('/') + '/' : '.', here);
// The picture a ref names, from the folder the page's refs start from, or null when it is not in a pack.
const file = ref => { try { const u = new URL(ref, from); if (!u.href.startsWith(here.href)) return null; const f = decodeURIComponent(u.pathname.slice(here.pathname.length)); return where.has(f) ? f : null; } catch (e) { return null; } };
const load = p => { if (!got.has(p)) got.set(p, fetch0(new URL(p, here)).then(r => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); })); return got.get(p); };
const fonts = () => Promise.all(PACKS.fonts.map(load)).then(l => l.flat());
const blob = f => { if (!made.has(f)) made.set(f, Promise.all([load(where.get(f)), fonts()]).then(([p, shared]) => {
  const { t, s, b } = p[f];
  const x = s ? new Blob(s.map(v => typeof v === 'number' ? shared[v] : v), { type: t }) : new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: t });
  return { blob: x, url: URL.createObjectURL(x) };
})); return made.get(f); };

let said = false;
const failed = () => { if (said) return; said = true; const p = document.createElement('p'); p.setAttribute('role', 'alert'); p.style.cssText = 'margin:0; padding:12px 16px; background:#fde0e0; color:#1d1b21; font:16px/1.5 system-ui, sans-serif';
  p.textContent = location.protocol === 'file:' ? 'The pictures of this packed page load over http only. Open it on claude.ai or from a web server, or run compare.js without --pack for a copy that opens from disk.' : 'Some pictures could not be loaded. Try again in a moment.'; (document.body || document.documentElement).prepend(p); };
// The last picture asked of an image wins, whichever pack comes first. asked: image -> [how many times, the address it was given].
const asked = new WeakMap(), ours = new Set();
const want = (e, ref) => { const n = ((asked.get(e) || [0])[0]) + 1; asked.set(e, [n, ref]); return () => asked.get(e)[0] === n; };
const put = (e, ref, f) => { const still = want(e, new URL(ref, from).href); blob(f).then(x => { if (still()) { ours.add(x.url); src0.set.call(e, x.url); } }, failed); };
const NAMES = ['src', 'href', 'poster', 'xlink-href'], ASK = [...NAMES, 'srcset', 'imagesrcset'].map(n => `[data-dgcmp-${n}]`).join();
function fill(e) {
  for (const n of NAMES) { const ref = e.getAttribute('data-dgcmp-' + n), f = ref && file(ref); if (!f) continue; e.removeAttribute('data-dgcmp-' + n); if (n === 'src' && e instanceof HTMLImageElement) { put(e, ref, f); continue; } if (n === 'href') e.dataset.dgcmpFile = f; blob(f).then(x => e.setAttribute(n.replace('-', ':'), x.url + (ref.match(/#.*$/) || [''])[0]), failed); }
  for (const n of ['srcset', 'imagesrcset']) { const v = e.getAttribute('data-dgcmp-' + n); if (!v) continue; e.removeAttribute('data-dgcmp-' + n);
    Promise.all([...v.matchAll(/([^\s,]\S*[^\s,])((?:\s+[^\s,]+)*)\s*(?:,|$)/g)].map(async ([, u, d]) => { const f = file(u); return `${f ? (await blob(f)).url : u} ${d.trim()}`.trim(); })).then(l => e.setAttribute(n, l.join(', ')), failed); }
}
// A picture a script wrote as markup, or gave another address by its attribute: its refs become ours to fill.
const HAS = 'img[src],img[srcset],source[src],source[srcset],video[poster],image';
function adopt(e) {
  let any = false;
  for (const n of ['src', 'srcset', 'poster', 'href', 'xlink:href']) {
    if (/href/.test(n) && e.localName !== 'image') continue;
    const v = e.getAttribute(n); if (!v || !(n === 'srcset' ? v.split(/[\s,]+/).some(file) : file(v))) continue;
    e.setAttribute('data-dgcmp-' + n.replace(':', '-'), v); e.removeAttribute(n); any = true;
  }
  if (any) fill(e);
}
const onShow = e => e.getClientRects && e.getClientRects().length > 0;
let live = false;   // until the page is built nothing is asked for, so what is on show goes first
const every = () => { live = true; const l = [...document.querySelectorAll(ASK)]; l.sort((a, b) => onShow(b) - onShow(a)).forEach(fill); };
window.dgcmpFill = every;
document.addEventListener('DOMContentLoaded', every);

// The page's own scripts.
window.fetch = (r, o) => { const f = file(typeof r === 'string' || r instanceof URL ? r : r && r.url); return f ? blob(f).then(x => new Response(x.blob, { status: 200, headers: { 'content-type': x.blob.type } })) : fetch0(r, o); };
const src0 = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src0, 
  // A script that reads the address gets the one the page gave, not the blob's.
  get() { const a = asked.get(this), late = this.getAttribute('data-dgcmp-src'); return a && a[1] ? a[1] : late ? new URL(late, from).href : src0.get.call(this); },
  set(v) { const f = file(v); this.removeAttribute('data-dgcmp-src'); if (f) put(this, v, f); else { want(this, ''); src0.set.call(this, v); } } });
new MutationObserver(ms => ms.forEach(m => { if (m.type === 'childList') live && m.addedNodes.forEach(n => { if (n.nodeType === 1) [n, ...n.querySelectorAll(ASK)].filter(e => e.matches(ASK)).forEach(fill); });
  if (m.type === 'childList') m.addedNodes.forEach(n => { if (n.nodeType === 1) [n, ...n.querySelectorAll(HAS)].filter(e => e.matches(HAS)).forEach(adopt); });
  else if (m.attributeName !== 'src') adopt(m.target); else if (m.target.localName === 'img') { const v = m.target.getAttribute('src'); if (v && !ours.has(v) && (file(v) || (asked.get(m.target) || [])[1])) m.target.src = v; } })).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset', 'poster', 'href'] });
// A download link: through claude.ai's own downloads where the page has them, else as a file with its own name.
let cap = null;
async function save(name, f) {
  const x = await blob(f); cap = cap || (window.claude && typeof window.claude.use === 'function' ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null) : Promise.resolve(null));
  const d = await cap; if (d) return d.save({ filename: name, data: x.blob });
  const a = document.createElement('a'); a.href = x.url; a.download = name; click0.call(a);
}
const offered = a => { const f = a.dataset.dgcmpFile || file(a.getAttribute('data-dgcmp-href') || a.getAttribute('href') || ''); return f && a.hasAttribute('download') ? [a.getAttribute('download') || f.split('/').pop(), f] : null; };
const click0 = HTMLElement.prototype.click;
HTMLAnchorElement.prototype.click = function () { const q = offered(this); if (q && !this.isConnected) save(...q).catch(() => {}); else click0.call(this); };
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[download]'), q = a && offered(a); if (q && !e.defaultPrevented) { e.preventDefault(); save(...q).catch(() => {}); } });
