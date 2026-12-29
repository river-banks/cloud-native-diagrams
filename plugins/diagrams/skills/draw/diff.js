// What changed between two versions of a drawing or a text, with no browser and no files: reading the words in an
// exported SVG, checking that a model is really the source of a picture, comparing two models, saying it in plain
// English, pairing drawings and lining up paragraphs. compare.js does the reading and writing.
// Nothing here guesses: a model that does not match its picture is not used, and a box counts as renamed only
// when it keeps its id, or its place and its connections.
// A library, not a command: --help prints this.
require('./cli.js').help(module);
const DM = require('./model.js');
const { parse, decode, val, walk, texts } = require('./markup.js');

// Letters and digits only, so a wrapped, upper-cased or bracketed label still matches its model.
const squash = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const list = (a, n = a.length) => { const x = a.slice(0, n); return x.length < 2 ? x.join('') : x.slice(0, -1).join(', ') + ' and ' + x.at(-1); };
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const count = (n, one, many = one + 's') => `${NUM[n] || n} ${n === 1 ? one : many}`;
const q = s => `'${s}'`;
const bag = a => { const m = new Map(); a.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return m; };
// What a has that b does not, counting repeats.
const minus = (a, b, key = x => x) => { const left = bag(b.map(key)); return a.filter(x => { const k = key(x), n = left.get(k) || 0; if (n) left.set(k, n - 1); return !n; }); };

/* ------------------------------------------------------------ the picture */
// picture(svg text) -> { viewBox, texts: [{ s, kind, x, y }], boxes, arrows, at: { 'n:<box id>': [x, y, w, h] }, logo: { box id: badge }, print }. print is the drawn content with what a
// redraw alone changes taken out: generated ids, the version stamp, the updated date, the embedded font and the description.
function picture(svg) {
  const from = svg.search(/<svg\b/i), src = from < 0 ? '' : svg.slice(from), root = parse(src, { xml: true }).kids.find(k => k.name === 'svg');
  if (!root) return null;
  const vb = (val(root, 'viewbox') || '').trim().split(/[\s,]+/).map(Number);
  const w = parseFloat(val(root, 'width')), h = parseFloat(val(root, 'height'));
  const viewBox = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? vb : w > 0 && h > 0 ? [0, 0, w, h] : null;
  const words = [], ids = new Map(), hidden = new Set(['title', 'desc', 'metadata', 'style', 'script']);
  const at = {}, logo = {}, tags = {}, edges = new Set(); let boxes = 0, iso = false;
  for (const el of walk(root)) {
    const is = el.name === 'g' ? (val(el, 'class') || '').split(/\s+/) : [];
    if (is.includes('node')) boxes++;
    if (is.includes('node') && el.kids.some(k => k.name === 'polygon')) iso = true;   // the isometric look marks its boxes but not its arrows
    if (is.includes('edge')) edges.add(val(el, 'data-i') ?? edges.size);
    if (is.includes('badge')) for (let p = el.parent; p; p = p.parent) if (p.name === 'g' && (val(p, 'class') || '') === 'node') logo[val(p, 'data-id')] = val(el, 'data-badge');
    if ((is.includes('node') || is.includes('boundary')) && val(el, 'data-id')) {
      const r = el.kids.find(k => k.name === 'rect'), n = r && ['x', 'y', 'width', 'height'].map(k => parseFloat(val(r, k)));
      const pill = el.kids.find(k => k.name === 'g' && val(k, 'class') === 'tag'), pr = pill && pill.kids.find(k => k.name === 'rect'), t = pr && ['x', 'width'].map(k => parseFloat(val(pr, k)));
      if (t && t.every(Number.isFinite) && val(pill, 'transform') === undefined) tags['n:' + val(el, 'data-id')] = t;   // the status tag on its top edge
      if (n && n.every(Number.isFinite)) at[(is.includes('node') ? 'n:' : 'z:') + val(el, 'data-id')] = n;
    }
    if (el.name !== 'text') continue;
    let badge = false;
    for (let p = el; p; p = p.parent) if ((val(p, 'class') || '').split(/\s+/).includes('badge')) badge = true;
    const s = [...texts(el)].filter(t => t.parent.name !== 'title').map(t => t.cdata ? src.slice(t.start, t.end) : decode(src.slice(t.start, t.end))).join(' ').replace(/\s+/g, ' ').trim();
    if (s) words.push({ s, kind: badge ? 'badge' : val(el, 'data-kind') || '', x: parseFloat(val(el, 'x')), y: parseFloat(val(el, 'y')) });
  }
  // The root's class counts only when the drawing has a stylesheet of its own, and its style without what only sizes or places it.
  const styled = [...walk(root)].some(e => e.name === 'style' && src.slice(e.openEnd, e.closeStart).replace(/@font-face\s*\{[^}]*\}/g, '').trim());
  const paint = s => s.split(';').map(d => d.trim()).filter(d => d && !/^(--dg-ink|(max-|min-)?(width|height)|display|margin[\w-]*|vertical-align)\s*:/i.test(d)).join(';');
  const say = el => {
    if (el.text) return src.slice(el.start, el.end).replace(/\s+/g, ' ').replace(/\bUpdated \d{4}-\d\d-\d\d\b/g, 'Updated').trim();
    if (hidden.has(el.name) && el.name !== 'style') return '';
    if (el.name === 'style') return src.slice(el.openEnd, el.closeStart).replace(/@font-face\s*\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    const at = Object.entries(el.attrs).filter(([n]) => !/^(data-diagrams-version|aria-labelledby|role|xmlns.*)$/.test(n) && !(el === root && /^(id|width|height|data-dg.*)$/.test(n)) && !(el === root && n === 'class' && !styled))
      .map(([n, a]) => `${n}=${(el === root && n === 'style' ? paint(a.value) : a.value).replace(/url\(\s*["']?#([^"')]+)["']?\s*\)/g, (m, id) => `url(#${same(id)})`).replace(/^#(.+)$/, (m, id) => n.endsWith('href') ? '#' + same(id) : m)}`)
      .filter(s => s !== 'style=').map(s => s.startsWith('id=') ? 'id=' + same(s.slice(3)) : s).sort();
    return `<${el.name} ${at.join(' ')}>${el.kids.map(say).join('')}</>`;
  };
  const same = id => { if (!ids.has(id)) ids.set(id, 'n' + ids.size); return ids.get(id); };
  return { viewBox, texts: words, boxes, arrows: iso ? null : edges.size, at, logo, tags, print: say(root) };
}

/* ------------------------------------------------------------ is this model the source of this picture? */
const BOX = new Set(['title']), SUB = new Set(['sub']), ZONE = new Set(['zone', 'zoneInline', 'boundary', 'isoZoneSub']), LINE = new Set(['line', 'lineSub']);
const lines = e => (Array.isArray(e.l) ? e.l : e.l ? [e.l] : []).filter(Boolean);
// What render.js writes in the key by itself.
const LEGEND = new Set(['Main path', 'Request, reply on the same line', 'Async or batch', 'To confirm', 'Planned or optional', 'Step order', 'Generic part (no product logo)']);
const notes = M => [...(M.labels || []).map(l => l.t), ...(M.panels || []).flatMap(p => (p.items || []).flat())].filter(s => typeof s === 'string' && s);
const tagOf = (M, n) => n.tag && M.tags && M.tags[n.tag] ? M.tags[n.tag].t : '';
// Checks both ways: every label of the model is drawn, and every box, zone, sub-line and line label drawn is in the model.
// -> { ok, arrows: [drawn, in the model] when the counts differ, missing: [labels of the model the picture lacks], extra: [labels of the picture the model lacks] }
function verify(M, pic) {
  if (!M || !Array.isArray(M.nodes) || !pic) return { ok: false, missing: [], extra: [] };
  // Labels say nothing about arrows, so those are counted, where the export says which they are.
  const n = (M.edges || []).length; if (pic.arrows !== null && (pic.arrows || pic.boxes) && pic.arrows !== n) return { ok: false, missing: [], extra: [], arrows: [pic.arrows, n] };
  const kinds = pic.texts.some(t => t.kind && t.kind !== 'badge'), iso = pic.texts.some(t => t.kind === 'isoZoneSub') || (kinds && !pic.texts.some(t => t.kind === 'zone') && (M.zones || []).length > 0);
  const zones = [...(M.zones || []), ...(M.panels || [])].map(z => z.t).filter(Boolean), subs = M.nodes.flatMap(n => (n.s || []).slice(0, 2)), more = M.nodes.flatMap(n => (n.s || []).slice(2));
  const said = (M.edges || []).filter(e => !e.quiet).flatMap(lines), tags = M.nodes.map(n => tagOf(M, n)).filter(Boolean);
  const all = pic.texts.map(t => squash(t.s)).join('|');
  if (!kinds) {   // an older export, or a picture from elsewhere: only that every label is in it, and the number of boxes
    const missing = [...M.nodes.map(n => n.t), ...zones, ...subs, ...said].filter(s => squash(s) && !all.includes(squash(s)));
    return { ok: !missing.length && M.nodes.length > 0 && (!pic.boxes || pic.boxes === M.nodes.length), missing, extra: [] };
  }
  const drawn = set => pic.texts.filter(t => set.has(t.kind)).map(t => t.s).filter(s => squash(s));
  const missing = [], extra = [];
  const both = (want, have, optional = [], counted) => {
    want = want.filter(s => squash(s));
    const w = new Set([...want, ...optional].map(squash)), h = new Set(have.map(squash));
    missing.push(...(counted ? minus(want, have, squash) : want.filter(s => !h.has(squash(s)))));
    extra.push(...(counted ? minus(have, want, squash) : have.filter(s => !w.has(squash(s)))));
  };
  both(M.nodes.map(n => n.t), drawn(BOX), [], true);
  // Some looks draw a zone's number or its kind in front of its name ("01 EDGE", "VPC prod").
  const plain = new Map((M.zones || []).flatMap(z => [String(z.n ?? '').padStart(2, '0'), z.kind || ''].filter(p => squash(p)).map(p => [squash(p + z.t), z.t])));
  both(zones, drawn(ZONE).map(s => zones.some(z => squash(z) === squash(s)) ? s : plain.get(squash(s)) ?? s));
  both(iso ? subs : [...subs, ...more], drawn(SUB), more);
  both(said, drawn(LINE));
  both(tags, drawn(new Set(['tag'])), Object.values(M.tags || {}).map(t => t.t));
  // The key, the side lists, the free words and the step numbers: what is drawn must be the model's, and the model's must be drawn.
  const used = new Set(M.nodes.map(n => n.tag).filter(Boolean)), flown = new Set((M.edges || []).map(e => e.f).filter(Boolean)), pick = (o, ids) => Object.entries(o || {}).filter(([k]) => ids.has(k)).map(x => x[1]);
  const key = [...pick(M.tags, used).map(t => t.m || t.t), ...pick(M.flows, flown).map(f => f.t)], free = notes(M);
  if (M.key !== false) both(key, drawn(new Set(['key'])).filter(s => !LEGEND.has(s)), Object.values(M.tags || {}).flatMap(t => [t.m, t.t]).filter(Boolean));
  missing.push(...free.filter(s => squash(s) && !all.includes(squash(s))));
  extra.push(...drawn(new Set(['free', 'isoFree', 'panelHead', 'panelItem', 'isoPanelHead', 'isoPanelItem'])).filter(s => !free.some(f => squash(f) && squash(s).endsWith(squash(f)))));
  const steps = pic.texts.filter(t => t.kind === 'step').map(t => t.s), mine = new Set((M.edges || []).filter(e => e.step).map(e => String(e.step)));
  if (steps.length) { missing.push(...[...mine].filter(s => !steps.includes(s)).map(s => 'step ' + s)); extra.push(...steps.filter(s => s !== '1' && !mine.has(s)).map(s => 'step ' + s)); }
  for (const t of drawn(new Set(['heading']))) if (squash(t) !== squash(M.title)) extra.push(t);
  return { ok: !missing.length && !extra.length && M.nodes.length > 0, missing, extra };
}

// Where each box sits in the picture, as fractions of its viewBox: { 'n:<box id>' or 'z:<zone id>': [l, t, w, h] }. Tries the
// model's own coordinates, then the box the picture drew for that id (auto layout leaves the model without any), then `laid`, the
// model laid out again. Coordinates count only when every box's name is found inside its box; null when none pass (the
// isometric look projects its boxes).
function places(M, pic, laid) {
  const V = pic && pic.viewBox;
  if (!V || !M.nodes.length) return null;
  const names = pic.texts.filter(t => !t.kind || t.kind === 'title'), four = o => [o.x, o.y, o.w, o.h];
  const own = m => o => m ? four(m.find(x => x.id === o.id) || {}) : [];
  for (const [n4, z4] of [[four, four], [n => pic.at['n:' + n.id] || [], z => pic.at['z:' + z.id] || four(z)], [own(laid && laid.nodes), own(laid && laid.zones)]]) {
    const fits = M.nodes.every(n => {
      const [x, y, w, h] = n4(n); if (![x, y, w, h].every(Number.isFinite)) return false;
      return names.some(t => squash(t.s) && (squash(t.s) === squash(n.t) || (!t.kind && squash(n.t).startsWith(squash(t.s)))) && DM.inBox([t.x, t.y], { x, y, w, h }, 1));
    });
    if (!fits) continue;
    const out = {}, put = (k, [x, y, w, h]) => {
      if (![x, y, w, h].every(Number.isFinite)) return;
      const l = Math.max(0, (x - V[0]) / V[2]), t = Math.max(0, (y - V[1]) / V[3]), r = Math.min(1, (x + w - V[0]) / V[2]), b = Math.min(1, (y + h - V[1]) / V[3]);
      if (r > l && b > t) out[k] = [l, t, r - l, b - t].map(v => +v.toFixed(5));
    };
    M.nodes.forEach(n => put('n:' + n.id, n4(n))); (M.zones || []).forEach(z => put('z:' + z.id, z4(z)));
    return out;
  }
  return null;
}

// The model as the exporter laid it out: a box with no badge of its own got one from its name, which widens it.
const badged = (M, pic) => Object.assign(JSON.parse(JSON.stringify(M)), { nodes: M.nodes.map(n => Object.assign({}, n, n.b === undefined && pic.logo[n.id] ? { b: pic.logo[n.id] } : {})) });

/* ------------------------------------------------------------ two models */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const cx = n => [n.x + n.w / 2, n.y + n.h / 2];

// Pairs of [old, new]; what is left over was removed or added. A box keeps its name (whatever its id) before it keeps its id.
function pairBoxes(A, B) {
  const a = [...(A.nodes || [])], b = [...(B.nodes || [])], pairs = [];
  const take = (x, y) => { pairs.push([x, y]); a.splice(a.indexOf(x), 1); b.splice(b.indexOf(y), 1); };
  const only = (arr, f) => { const r = arr.filter(f); return r.length === 1 ? r[0] : null; };
  [...a].forEach(x => { const y = b.find(y => y.id === x.id && y.t === x.t); if (y) take(x, y); });
  [...a].forEach(x => { if (only(a, o => o.t === x.t)) { const y = only(b, o => o.t === x.t); if (y) take(x, y); } });
  [...a].forEach(x => { const y = b.find(y => y.id === x.id); if (y) take(x, y); });
  // Neither name nor id: the same place and the same (at least one) connections.
  const to = new Map(pairs.map(([x, y]) => [x.id, y.id]));
  const links = (M, n, name) => (M.edges || []).filter(e => !e.quiet).map(e => DM.ends(M, e)).filter(([p, r]) => p && r && p !== r && (p === n || r === n)).map(([p, r]) => p === n ? '>' + name(r) : '<' + name(p)).sort();
  for (const x of [...a]) {
    const la = links(A, x, n => to.get(n.id) ?? '?' + n.id);
    if (!la.length || !Number.isFinite(x.x)) continue;
    const y = only(b, y => Number.isFinite(y.x) && Math.hypot(cx(x)[0] - cx(y)[0], cx(x)[1] - cx(y)[1]) <= 12 && Math.abs(x.w - y.w) <= 24 && Math.abs(x.h - y.h) <= 24 && same(la, links(B, y, n => n.id)));
    if (y) { take(x, y); to.set(x.id, y.id); }
  }
  return { pairs, removed: a, added: b };
}

function pairZones(A, B) {
  const a = [...(A.zones || [])], b = [...(B.zones || [])], pairs = [];
  const take = (x, y) => { pairs.push([x, y]); a.splice(a.indexOf(x), 1); b.splice(b.indexOf(y), 1); };
  for (const f of [(x, y) => x.id === y.id && x.t === y.t, (x, y) => x.t === y.t, (x, y) => x.id === y.id])
    [...a].forEach(x => { const y = b.find(y => f(x, y)); if (y) take(x, y); });
  return { pairs, removed: a, added: b };
}

// models(A, B, { header: is the title band drawn? }) -> { items: [{ type, cls, text, ... }], marks: { before: { key: kind }, after: { key: kind } } }.
// cls: parts (boxes, zones, arrows, logos, tags), words, or look (moved or restyled, nothing else). key: 'n:<box id>', 'z:<zone id>'.
function models(A, B, { header = true } = {}) {
  const items = [], before = {}, after = {};
  const add = (type, cls, text, o) => items.push(Object.assign({ type, cls, text }, o));
  const mark = (x, y, kind = 'changed') => { if (x) before[x] = before[x] || kind; if (y) after[y] = after[y] || kind; };
  const nodes = pairBoxes(A, B), zones = pairZones(A, B);
  const zoneTo = new Map(zones.pairs), inside = (M, z) => DM.parentZone(M, z), nodeTo = new Map(nodes.pairs);

  nodes.removed.forEach(n => { add('box-', 'parts', `Removed the ${n.t} box`, { name: n.t }); mark('n:' + n.id, null, 'removed'); });
  nodes.added.forEach(n => { add('box+', 'parts', `Added ${n.t}`, { name: n.t }); mark(null, 'n:' + n.id, 'added'); });
  zones.removed.forEach(z => { add('zone-', 'parts', `Removed the ${z.t} zone`, { name: z.t }); mark('z:' + z.id, null, 'removed'); });
  zones.added.forEach(z => { add('zone+', 'parts', `Added the ${z.t} zone`, { name: z.t }); mark(null, 'z:' + z.id, 'added'); });
  zones.pairs.forEach(([x, y]) => {
    const pa = inside(A, x), pb = inside(B, y);
    if ((pa ? zoneTo.get(pa) || null : null) !== pb || (!!pa && !zoneTo.has(pa))) { add('zone~', 'parts', `Moved the ${y.t} zone ${pa ? `out of ${pa.t}` : ''}${pa && pb ? ' and ' : ''}${pb ? `into ${pb.t}` : ''}`, { name: y.t }); mark('z:' + x.id, 'z:' + y.id); }
    if (x.t !== y.t) { add('rename', 'words', `Renamed the zone ${q(x.t)} to ${q(y.t)}`, { name: x.t, to: y.t }); mark('z:' + x.id, 'z:' + y.id); }
    if (!same(x.n, y.n) || !same(x.kind, y.kind)) { add('zone~', !same(x.kind, y.kind) ? 'parts' : 'words', !same(x.kind, y.kind) ? `The ${y.t} zone is now a ${y.kind || 'plain zone'}` : `The ${y.t} zone is now number ${y.n ?? 'none'}`, { name: y.t }); mark('z:' + x.id, 'z:' + y.id); }
  });
  nodes.pairs.forEach(([x, y]) => {
    const n = items.length, za = DM.zoneOf(A, x), zb = DM.zoneOf(B, y);
    if (x.t !== y.t) add('rename', 'words', `Renamed ${q(x.t)} to ${q(y.t)}`, { name: x.t, to: y.t });
    if ((za ? zoneTo.get(za) || null : null) !== zb || (!!za && !zoneTo.has(za))) add('moved', 'parts', `Moved ${y.t} ${za ? `from ${za.t} ` : ''}${zb ? `to ${zb.t}` : 'out of its zone'}`, { name: y.t });
    if (!same(x.b, y.b)) add('logo', 'parts', !y.b ? `${y.t} lost its logo` : x.b ? `${y.t} has a new logo` : `${y.t} now has a logo`, { name: y.t });
    const ta = tagOf(A, x), tb = tagOf(B, y);
    if (ta !== tb && !(x.tag === y.tag && ta && tb)) add('tag', 'parts', !ta ? `${y.t} is now tagged ${q(tb)}` : !tb ? `${y.t} is no longer tagged ${q(ta)}` : `${y.t} is tagged ${q(tb)}, was ${q(ta)}`, { name: y.t });
    if (!!x.ghost !== !!y.ghost) add('tag', 'parts', y.ghost ? `${y.t} is now planned or optional` : `${y.t} is no longer planned or optional`, { name: y.t });
    if (!same(x.s || [], y.s || [])) add('sub', 'words', !(y.s || []).length ? `${y.t} lost its line ${q(x.s.join(', '))}` : `${y.t} now says ${q(y.s.join(', '))}${(x.s || []).length ? `, was ${q(x.s.join(', '))}` : ''}`, { name: y.t });
    if (items.length > n) mark('n:' + x.id, 'n:' + y.id);
  });

  // Arrows, by the boxes they join (as paired above); two between the same boxes are told apart by label, then by order.
  const arrows = (M, map, quiet = false) => (M.edges || []).filter(e => !!e.quiet === quiet).map(e => {
    const [a, b] = DM.ends(M, e), id = n => n ? (map ? (map.has(n) ? map.get(n).id : 'old:' + n.id) : n.id) : '-';
    return { e, a, b, key: id(a) + '>' + id(b), back: id(b) + '>' + id(a) };
  });
  const ea = arrows(A, nodeTo), eb = arrows(B), way = o => o.a && o.b ? `from ${o.a.t} to ${o.b.t}` : o.a ? `from ${o.a.t}` : o.b ? `to ${o.b.t}` : 'joined to no box';
  const pairs = [], take = (x, y) => { pairs.push([x, y]); ea.splice(ea.indexOf(x), 1); eb.splice(eb.indexOf(y), 1); };
  for (const f of [(x, y) => x.key === y.key && same(lines(x.e), lines(y.e)) && same(x.e.f, y.e.f), (x, y) => x.key === y.key && same(lines(x.e), lines(y.e)), (x, y) => x.key === y.key && x.a && x.b, (x, y) => x.key === y.back && x.a && x.b && x.a !== x.b])
    [...ea].forEach(x => { const y = eb.find(y => f(x, y)); if (y) take(x, y); });
  const label = o => lines(o.e).length ? ` (${lines(o.e).join(', ')})` : '';
  ea.forEach(o => add('arrow-', 'parts', `Arrow ${way(o)} is gone${label(o)}`));
  eb.forEach(o => add('arrow+', 'parts', `New arrow ${way(o)}${label(o)}`));
  const flow = (M, e) => e.f ? (M.flows && M.flows[e.f] && M.flows[e.f].t) || e.f : '';
  const kind = e => e.dot ? 'dotted (to confirm)' : e.dash ? 'dashed (async or batch)' : 'solid';
  // The key: what each colour and each status tag in use means, paired by id and then by name.
  const inUse = (M, what, ids) => Object.entries(M[what] || {}).filter(([k]) => ids.has(k)), idsOf = (M, k, l) => new Set((M[l] || []).map(o => o[k]).filter(Boolean));
  for (const [what, k, l] of [['tags', 'tag', 'nodes'], ['flows', 'f', 'edges']]) {
    const a = inUse(A, what, idsOf(A, k, l)), b = inUse(B, what, idsOf(B, k, l)), says = t => (what === 'tags' && t.m) || t.t;
    for (const f of [(x, y) => x[0] === y[0], (x, y) => x[1].t === y[1].t]) for (const x of [...a]) {
      const y = b.find(y => f(x, y)); if (!y) continue; a.splice(a.indexOf(x), 1); b.splice(b.indexOf(y), 1);
      const [s, t] = [x[1], y[1]];
      if (what === 'tags' && s.t !== t.t) add('key', 'words', `The tag ${q(s.t)} now reads ${q(t.t)}`);
      if (says(s) !== says(t) && !(what === 'tags' && !s.m && !t.m)) add('key', 'words', `The key now says ${q(says(t))}${what === 'tags' && t.m ? ` for ${t.t}` : ''}, was ${q(says(s))}`);
      if (!same(s.c, t.c) || !same(s.k, t.k)) add('colour', 'look', `${q(t.t)} has another colour`);
    }
    // A tag that came or went is already said of its box; its meaning is the key's.
    const own = ([, t]) => what === 'flows' || t.m;
    a.filter(own).forEach(([, t]) => add('key', 'words', `The key no longer has ${q(says(t))}`)); b.filter(own).forEach(([, t]) => add('key', 'words', `New in the key: ${q(says(t))}`));
  }
  pairs.forEach(([x, y]) => {
    if (x.key !== y.key) add('turned', 'parts', `The arrow between ${y.a.t} and ${y.b.t} now points to ${y.b.t}`);
    if (!same(lines(x.e), lines(y.e))) add('label', 'words', lines(y.e).length ? `The arrow ${way(y)} now says ${q(lines(y.e).join(', '))}${lines(x.e).length ? `, was ${q(lines(x.e).join(', '))}` : ''}` : `The arrow ${way(y)} lost its label ${q(lines(x.e).join(', '))}`);
    if (!same(x.e.step, y.e.step)) add('step', 'parts', y.e.step ? `The arrow ${way(y)} is ${x.e.step ? `step ${y.e.step}, was ${x.e.step}` : `now step ${y.e.step}`}` : `The arrow ${way(y)} is no longer step ${x.e.step}`);
    if (x.e.f !== y.e.f && flow(A, x.e) !== flow(B, y.e)) add('style', 'parts', `The arrow ${way(y)} ${flow(B, y.e) ? `is now ${q(flow(B, y.e))}` : 'has no colour meaning now'}`);
    if (kind(x.e) !== kind(y.e)) add('style', 'parts', `The arrow ${way(y)} is now ${kind(y.e)}`);
    if (!!x.e.hot !== !!y.e.hot) add('style', 'parts', `The arrow ${way(y)} is ${y.e.hot ? 'now' : 'no longer'} on the main path`);
    if ((x.e.head || 'end') !== (y.e.head || 'end')) add('style', 'parts', `The line ${way(y)} ${y.e.head === 'none' ? 'has no arrowhead now' : 'has an arrowhead now'}`);
  });

  // The thin guide lines, by the boxes they join; one that went with its box is not said again.
  const qa = arrows(A, nodeTo, true), qb = arrows(B, null, true), gone = new Set(nodes.removed), fresh = new Set(nodes.added);
  for (const x of [...qa]) { const y = qb.find(y => y.key === x.key && kind(x.e) === kind(y.e) && same(lines(x.e), lines(y.e))); if (y) { qa.splice(qa.indexOf(x), 1); qb.splice(qb.indexOf(y), 1); pairs.push([x, y]); } }
  qa.filter(o => !gone.has(o.a) && !gone.has(o.b)).forEach(o => add('guide', 'parts', `The guide line ${way(o)} is gone`));
  qb.filter(o => !fresh.has(o.a) && !fresh.has(o.b)).forEach(o => add('guide', 'parts', `New guide line ${way(o)}`));

  // Words on the drawing that belong to no box or arrow.
  const frees = M => [...notes(M), ...(M.panels || []).map(p => p.t).filter(Boolean)];
  minus(frees(A), frees(B)).forEach(s => add('note-', 'words', `The note ${q(s)} is gone`));
  minus(frees(B), frees(A)).forEach(s => add('note+', 'words', `New note ${q(s)}`));
  for (const [k, name] of [['title', 'title'], ['kicker', 'line above the title'], ['type', 'type'], ['scope', 'scope']])
    if ((header || (k !== 'title' && k !== 'kicker')) && (A[k] || '') !== (B[k] || '')) add('head', 'words', B[k] ? `The ${name} is now ${q(B[k])}` : `The ${name} is gone`);

  // What no rule above names (a colour, an emphasis, a layout hint): said to be there, never what it is.
  const PLACE = ['x', 'y', 'w', 'h', 'pts', 'laidOut', 'direction'], NAMED = { node: ['id', 't', 's', 'b', 'tag', 'ghost', 'in'], zone: ['id', 't', 'n', 'kind', 'in'], edge: ['from', 'to', 'l', 'f', 'step', 'dash', 'dot', 'hot', 'head'],
    top: ['id', 'title', 'kicker', 'type', 'scope', 'updated', 'contract', 'order', 'nodes', 'zones', 'edges', 'flows', 'tags', 'labels', 'panels'] };
  const rest = (o, kind) => JSON.stringify(Object.keys(o).filter(k => !NAMED[kind].includes(k) && !PLACE.includes(k)).sort().map(k => [k, o[k]]));
  const side = M => [...(M.labels || []), ...(M.panels || [])].map(o => JSON.stringify(Object.keys(o).filter(k => !['t', 'items', ...PLACE].includes(k)).sort().map(k => [k, o[k]])));
  const other = rest(A, 'top') !== rest(B, 'top') || nodes.pairs.some(([x, y]) => rest(x, 'node') !== rest(y, 'node')) || zones.pairs.some(([x, y]) => rest(x, 'zone') !== rest(y, 'zone')) || pairs.some(([x, y]) => rest(x.e, 'edge') !== rest(y.e, 'edge'))
    || (frees(A).length === frees(B).length && !same(side(A).sort(), side(B).sort()));
  if (other) add('other', 'look', items.length ? 'Something else in its model changed, such as a colour or an emphasis' : 'The boxes, arrows and words are the same, but something else in its model changed, such as a colour or an emphasis');
  if (!items.length) {
    const spot = o => [o.x, o.y, o.w, o.h], still = [...nodes.pairs, ...zones.pairs].every(([x, y]) => same(spot(x), spot(y))) && pairs.every(([x, y]) => same(x.e.pts, y.e.pts))
      && same([...(A.labels || []), ...(A.panels || [])].map(spot), [...(B.labels || []), ...(B.panels || [])].map(spot)) && same([A.w, A.h, A.direction], [B.w, B.h, B.direction]);
    add('layout', 'look', still ? 'Redrawn: its model and its labels are the same' : 'Layout only: its model has the same boxes, arrows and words');
  }
  return { items, marks: { before, after } };
}

/* ------------------------------------------------------------ saying it */
const CAP = 4;   // sentences in the one line; the rest is behind "Show all". A sentence for several items says only what is true of each.
function sentence(items) {
  const of = t => items.filter(i => i.type === t), out = [], some = (xs, one, many) => xs.length === 1 ? one(xs[0]) : many(xs);
  const names = xs => xs.length > 3 ? `${NUM[xs.length] ? NUM[xs.length].toLowerCase() : xs.length}, among them ${list(xs.slice(0, 2))}` : list(xs);
  const say = (t, one, many) => { const xs = of(t); if (xs.length) out.push(some(xs, one, many)); };
  const plain = x => x.text;
  say('box-', plain, xs => xs.length > 3 ? `Removed ${count(xs.length, 'box', 'boxes').toLowerCase()}, among them ${list(xs.slice(0, 2).map(x => x.name))}` : `Removed the ${list(xs.map(x => x.name))} boxes`);
  say('box+', plain, xs => xs.length > 3 ? `Added ${count(xs.length, 'box', 'boxes').toLowerCase()}, among them ${list(xs.slice(0, 2).map(x => x.name))}` : `Added ${list(xs.map(x => x.name))}`);
  say('rename', plain, xs => xs.length > 2 ? `Renamed ${count(xs.length, 'part').toLowerCase()}, among them ${q(xs[0].name)} to ${q(xs[0].to)}` : `Renamed ${list(xs.map(x => `${q(x.name)} to ${q(x.to)}`))}`);
  say('zone-', plain, xs => `Removed the zones ${names(xs.map(x => x.name))}`);
  say('zone+', plain, xs => `Added the zones ${names(xs.map(x => x.name))}`);
  say('moved', plain, xs => `${names(xs.map(x => x.name))} changed zone`);
  say('arrow-', () => 'One arrow gone', xs => `${count(xs.length, 'arrow')} gone`);
  say('arrow+', () => 'One arrow added', xs => `${count(xs.length, 'arrow')} added`);
  say('turned', plain, xs => `${count(xs.length, 'arrow')} turned round`);
  // One box can have two of these (a new tag, and now planned): it is named once, and alone its own sentences say it.
  const tagged = [...new Set(of('tag').map(x => x.name))];
  if (tagged.length === 1) out.push(...new Set(of('tag').map(plain))); else if (tagged.length) out.push(`The status changed on ${names(tagged)}`);
  say('logo', plain, xs => `The logos changed on ${names(xs.map(x => x.name))}`);
  say('step', plain, xs => `The step numbers changed on ${count(xs.length, 'arrow').toLowerCase()}`);
  say('sub', plain, xs => `The lines under ${names(xs.map(x => x.name))} changed`);
  say('key', plain, xs => `${count(xs.length, 'entry', 'entries')} in the key changed`);
  say('label', plain, xs => `The labels changed on ${count(xs.length, 'arrow').toLowerCase()}`);
  const told = new Set('box- box+ rename zone- zone+ moved arrow- arrow+ turned tag logo step sub key label'.split(' '));
  items.filter(i => !told.has(i.type)).forEach(i => out.push(i.text));
  const shown = out.slice(0, CAP);
  return { line: shown.map(s => s + '.').join(' '), whole: items.every(i => shown.includes(i.text)) };
}
// parts beats words beats look
const classOf = items => items.some(i => i.cls === 'parts') ? 'parts' : items.some(i => i.cls === 'words') ? 'words' : 'look';

// The fallback: only the labels drawn in the two pictures, each exactly as drawn but for spaces and the updated date. Says nothing
// about arrows, because labels cannot.
function labels(a, b) {
  const shown = s => s.replace(/\bUpdated \d{4}-\d\d-\d\d\b/, '').replace(/[\s·]+$/, ''), tight = x => x.kind + '\0' + x.s.normalize('NFKC').replace(/\s+/g, '');
  const t = p => p.texts.filter(x => x.kind !== 'badge').map(x => ({ s: shown(x.s), kind: ['step', 'number'].includes(x.kind) ? x.kind : '' })).filter(x => x.s);
  const gone = minus(t(a), t(b), tight), fresh = minus(t(b), t(a), tight), name = x => x.kind ? `${x.kind === 'step' ? 'step' : 'number'} ${x.s}` : q(x.s);
  const items = [...gone.map(x => ({ type: 'text-', cls: 'labels', text: `The label ${name(x)} is gone`, name: x.s })), ...fresh.map(x => ({ type: 'text+', cls: 'labels', text: `New label ${name(x)}`, name: x.s }))];
  if (!items.length) return { items, whole: true, line: 'The picture changed, but none of its labels did.' };
  const some = xs => xs.length > 3 ? `${list(xs.slice(0, 3).map(name))} and ${xs.length - 3} more` : list(xs.map(name));
  return { items, whole: gone.length <= 3 && fresh.length <= 3, line: [gone.length && `Labels gone: ${some(gone)}.`, fresh.length && `New labels: ${some(fresh)}.`].filter(Boolean).join(' ') };
}

/* ------------------------------------------------------------ lining things up */
// Longest common subsequence of two arrays of strings -> [[i, j]] in order.
function lcs(a, b) {
  const out = [];
  const go = (a0, a1, b0, b1) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]);
    const tail = [];
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) tail.push([--a1, --b1]);
    const n = a1 - a0, m = b1 - b0;
    if (n && m) {
      if (n * m <= 4e6) {
        const W = m + 1, t = new Uint16Array((n + 1) * W);
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * W + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
        for (let i = 0, j = 0; i < n && j < m;) { if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]); else if (t[(i + 1) * W + j] >= t[i * W + j + 1]) i++; else j++; }
      } else {   // too big for the table: split at the entries found once on each side, in order
        const once = (x, s, e) => { const c = new Map(); for (let i = s; i < e; i++) c.set(x[i], c.has(x[i]) ? -1 : i); return c; };
        const ca = once(a, a0, a1), cb = once(b, b0, b1), at = [];
        for (const [k, i] of ca) if (i >= 0 && cb.get(k) >= 0) at.push([i, cb.get(k)]);
        // longest run rising on both sides
        const best = [], from = new Map();
        at.sort((x, y) => x[0] - y[0]).forEach(p => { let lo = 0, hi = best.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (best[mid][1] < p[1]) lo = mid + 1; else hi = mid; } from.set(p, lo ? best[lo - 1] : null); best[lo] = p; });
        const run = []; for (let p = best.at(-1); p; p = from.get(p)) run.unshift(p);
        let i = a0, j = b0;
        if (run.length) { for (const [x, y] of run) { go(i, x, j, y); out.push([x, y]); i = x + 1; j = y + 1; } go(i, a1, j, b1); }
      }
    }
    out.push(...tail.reverse());
  };
  go(0, a.length, 0, b.length);
  return out;
}

// Which words went and which came: { gone: [index in a], fresh: [index in b], alike: 0..1 }.
function words(a, b) {
  const keep = lcs(a, b), ka = new Set(keep.map(p => p[0])), kb = new Set(keep.map(p => p[1]));
  return { gone: a.map((_, i) => i).filter(i => !ka.has(i)), fresh: b.map((_, i) => i).filter(i => !kb.has(i)), alike: a.length + b.length ? 2 * keep.length / (a.length + b.length) : 1 };
}

// blocks(old, new), each [{ key: the text, slot: what it can swap with (li, tr, td, dd, any), words }]: exact matches first, then, between
// them, a pair with at least 40% of its words in common, as `alike` counts it (or the only one on each side with 25%) -> [[i | null, j | null]] in the new order.
function blocks(a, b, alike = (x, y) => words(x, y).alike) {
  const exact = lcs(a.map(x => x.slot + '\0' + x.key), b.map(x => x.slot + '\0' + x.key)), out = [];
  const gap = (i0, i1, j0, j1) => {
    let i = i0;
    for (let j = j0; j < j1; j++) {
      let best = -1, score = i1 - i0 === 1 && j1 - j0 === 1 ? .25 : .4;
      for (let k = i; k < Math.min(i1, i + 40); k++) if (a[k].slot === b[j].slot) { const s = alike(a[k].words, b[j].words); if (s >= score && s > (best < 0 ? 0 : score)) { best = k; score = s; } }
      if (best < 0) { out.push([null, j]); continue; }
      for (; i < best; i++) out.push([i, null]);
      out.push([i++, j]);
    }
    for (; i < i1; i++) out.push([i, null]);
  };
  let i = 0, j = 0;
  for (const [x, y] of exact) { gap(i, x, j, y); out.push([x, y]); i = x + 1; j = y + 1; }
  gap(i, a.length, j, b.length);
  return out;
}

// Pairs drawings, each { ids: [enclosing ids, nearest first], name, print }: by an id that holds one drawing on both pages, then by image
// name, then by a nearest id holding the same number on both, then by being the same picture, then by position between two paired neighbours -> [[i, j]].
function drawings(a, b) {
  const to = new Map(), back = new Map(), take = (i, j) => { to.set(i, j); back.set(j, i); };
  const holds = l => { const m = new Map(); l.forEach((d, i) => d.ids.forEach(id => m.set(id, [...(m.get(id) || []), i]))); return m; };
  const ha = holds(a), hb = holds(b);
  // The nearest id of every drawing before any outer one, so a section never takes a figure that has its own match.
  for (let k = 0; k < Math.max(0, ...a.map(d => d.ids.length)); k++) a.forEach((d, i) => { const id = d.ids[k], x = ha.get(id), y = hb.get(id); if (id && !to.has(i) && x.length === 1 && y && y.length === 1 && !back.has(y[0])) take(i, y[0]); });
  const free = (l, used, f) => l.map((d, i) => i).filter(i => !used.has(i) && f(l[i]));
  const near = (d, e) => d.ids.length && d.ids[0] === e.ids[0];
  for (const f of [(d, e) => near(d, e), () => true]) a.forEach((d, i) => { if (to.has(i) || !d.name) return; const j = free(b, back, e => e.name === d.name && f(d, e))[0]; if (j !== undefined) take(i, j); });
  for (const id of new Set(a.map(d => d.ids[0]).filter(Boolean))) {
    if ((ha.get(id) || []).length !== (hb.get(id) || []).length) continue;
    const x = free(a, to, d => d.ids[0] === id), y = free(b, back, d => d.ids[0] === id);
    if (x.length === y.length) x.forEach((i, k) => take(i, y[k]));
  }
  // The very same picture, in order: all that tells two drawings with no id and no name apart, and a place to count from for the rest.
  a.forEach((d, i) => { if (to.has(i) || !d.print) return; const j = free(b, back, e => e.print === d.print)[0]; if (j !== undefined) take(i, j); });
  if (a.length === 1 && b.length === 1 && !to.size) take(0, 0);
  for (const [i, j] of [...to].sort((p, r) => p[0] - r[0])) {
    let n = 1;
    while (i + n < a.length && !to.has(i + n)) n++;
    if (n > 1 && to.get(i + n) === j + n && Array.from({ length: n - 1 }, (_, k) => j + 1 + k).every(k => !back.has(k))) for (let k = 1; k < n; k++) take(i + k, j + k);
  }
  return [...to].sort((p, r) => p[0] - r[0]);
}

module.exports = { squash, picture, verify, places, badged, pairBoxes, models, sentence, classOf, labels, lcs, words, blocks, drawings, list, count };
