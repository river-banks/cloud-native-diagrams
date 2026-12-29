// What changed between two versions of a page with diagrams: writes one page, the whole new page with every changed
// drawing and paragraph marked, each with its own Before / After switch and one plain line saying what changed.
//
//   node compare.js OLD NEW --out DIR [--models-old DIR ...] [--models-new DIR ...] [--notes notes.json] [--title "..."] [--json] [--pack]
//       OLD, NEW       an HTML file, or REV:path/to/page.html in the current git repo (read from git, never checked out;
//                      the path is from the top of the repo, or from this folder when it starts with ./)
//       --out          the folder to write: index.html, the new page's images at their own paths, and the old version of the
//                      changed images under before/. It opens from disk, offline, and as a multi-file claude.ai artifact.
//       --models-old   a folder (or REV:folder) holding <image name>.json, the model a drawing was exported from; repeat it, the
//       --models-new   first match wins. With none, the models are looked for beside each image, then in models/ beside its folder.
//       --notes        {"drawing id or image name": "one line"}, shown above the line this writes, never instead of it
//       --title        the page's title; default "What changed: " and the new page's title
//       --json         print the summary as data
//       --pack         for claude.ai, when there are too many pictures to upload: they go into a few pack/*.json files (each under
//                      16 MB, a shared font once) and the page fills them in. It opens over http only, not from disk.
// It copies every file the page names, and every file those name. A name a script puts together from pieces ('img/' + n + '.svg')
// it cannot see: copy such files into --out yourself.
// A model is used only when its labels are the picture's; otherwise the line comes from the picture's own labels and says so.
// Exits 0 whether or not anything changed (the summary says which), 1 when a page cannot be read, 2 on wrong arguments.
// Needs Node only, no browser.
//   --help prints this.
require('./cli.js').help(module);
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { execFileSync } = require('child_process'), { isUtf8 } = require('buffer');
const { esc } = require('./cli.js');
const DM = require('./model.js'), D = require('./diff.js'), L = require('./layout.js');
const { parse, decode, val, walk, texts, within, remote, css, clean, srcset, splice, mend, rescope, commentEnd, refsIn, ident, framesIn, moves, lazy, ASSET, MARKUP } = require('./markup.js');
const VERSION = require('./version.js').installed();
const posix = path.posix;
class Stop extends Error { constructor(m, code = 1) { super(m); this.code = code; } }

/* ------------------------------------------------------------ reading: a folder on disk or in a git commit */
const git = (...a) => execFileSync('git', ['--literal-pathspecs', ...a], { maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] });
// A folder: get(rel, up) -> the file's bytes, or null. A path that leaves the folder is refused (null) unless `up` says it may.
function onDisk(dir) {
  return { at: dir, get(rel, up) {
    try {
      const real = fs.realpathSync(path.join(dir, rel)), root = fs.realpathSync(dir) + path.sep;
      if (!up && !real.startsWith(root === '//' ? '/' : root)) return null;
      return fs.statSync(real).isFile() ? fs.readFileSync(real) : null;
    } catch (e) { return null; }
  } };
}
function inGit(rev, dir) {
  if (!rev || rev.startsWith('-')) throw new Stop(`"${rev}" is not a git revision`, 2);
  let sha;
  try { sha = git('rev-parse', '--verify', '--quiet', rev + '^{tree}').toString().trim(); }
  catch (e) { throw new Stop(`no revision "${rev}" in this git repo`); }
  if (/^\.\.?(\/|$)/.test(dir)) dir = posix.join(git('rev-parse', '--show-prefix').toString().trim() || '.', dir);
  const seen = new Map();
  return { at: `${rev}:${dir}`, get(rel, up) {
    const p = posix.normalize(posix.join(dir, rel)), inside = posix.normalize(rel);
    if (p.startsWith('..') || p.startsWith('/') || (!up && inside.startsWith('..'))) return null;
    if (!seen.has(p)) {
      let b = null;   // a plain file only: a symlink's blob is just the path it points at
      try { const m = git('ls-tree', '--full-tree', '-z', sha, '--', p).toString().match(/^100\d+ blob ([0-9a-f]+)\t/); if (m) b = git('cat-file', 'blob', m[1]); } catch (e) { /* not there */ }
      seen.set(p, b);
    }
    return seen.get(p);
  } };
}
const isRev = a => !fs.existsSync(a) && a.indexOf(':') > 0;
const folder = a => { if (isRev(a)) { const i = a.indexOf(':'); return inGit(a.slice(0, i), a.slice(i + 1) || '.'); } if (!fs.existsSync(a) || !fs.statSync(a).isDirectory()) throw new Stop(`no folder ${a}`, 2); return onDisk(a); };
function openPage(arg) {
  const rev = isRev(arg), i = arg.indexOf(':'), p = rev ? arg.slice(i + 1) : arg;
  const src = rev ? inGit(arg.slice(0, i), posix.dirname(p)) : onDisk(path.dirname(path.resolve(arg)));
  const b = src.get(rev ? posix.basename(p) : path.basename(p));
  if (!b) throw new Stop(`cannot read ${arg}`);
  // Letters read in the wrong encoding all look alike, and a change in them would go unsaid.
  if (!isUtf8(b)) throw new Stop(`${arg} is not saved as UTF-8; save it as UTF-8 and run this again`);
  const html = b.toString('utf8').replace(/^\ufeff/, '');
  if (html.includes('id="dgcmp-data"')) throw new Stop(`${arg} is a page compare.js wrote; give it the page itself`);
  const root = parse(html), base = [...walk(root)].find(e => e.name === 'base' && e.attrs.href), at = base && local(val(base, 'href').replace(/[^/]*$/, '') || './', '', true);
  return { arg, src, html, root, left: new Map(), base: at && at !== '.' ? at.replace(/\/$/, '') : '' };   // base: the folder of its own that a <base> makes refs start from
}
// The file a ref in a page (or in a stylesheet in folder `dir`) names, relative to the page, or null for data:, #x, somewhere else, or a path out of the folder.
function local(ref, dir = '', folder = false) {
  const r = String(ref || '').trim();
  if (!r || /^(#|data:|blob:)/i.test(r) || remote(r) || /^[\\/]/.test(r)) return null;
  let p = r.replace(/[?#].*$/, '');
  try { p = decodeURIComponent(p); } catch (e) { /* as written */ }
  if (!p || /[\0\\]/.test(p)) return null;
  p = posix.normalize(posix.join(dir, p));
  return p.startsWith('..') || p.startsWith('/') || (p === '.' && !folder) ? null : p;
}
const url = (p, ref = '') => p.split('/').map(encodeURIComponent).join('/') + (String(ref).match(/#.*$/) || [''])[0];

/* ------------------------------------------------------------ the drawings on a page */
const cls = el => (val(el, 'class') || '').split(/\s+/).filter(Boolean);
const isDark = (el, name) => /[-_.]dark$/i.test(name || '') || cls(el).some(c => /^(dg-d|.*-)?dark(-.*)?$|^dg-d$/i.test(c));
const up = (el, f) => { for (let p = el; p; p = p.parent) if (f(p)) return p; return null; };
const blank = (page, n) => n.text && !page.html.slice(n.start, n.end).trim();
const textOf = (page, el) => [...texts(el)].filter(t => !t.raw).map(t => decode(page.html.slice(t.start, t.end))).join('').replace(/\s+/g, ' ').trim();
const cut = (s, n = 90) => s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '\u2026' : s;

// A PNG as its size and pixels, so a file that only carries other metadata counts as the same.
function png(b) {
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) return null;
  const parts = []; let extra = '';
  for (let i = 8; i + 12 <= b.length;) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (t === 'IDAT') parts.push(d); else if (t === 'PLTE' || t === 'tRNS') extra += t + d.toString('base64'); i += 12 + n; }
  let px; try { px = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: 1 << 28 }); } catch (e) { px = Buffer.concat(parts); }
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), print: hash(b.subarray(16, 29)) + hash(px) + extra };
}
const hash = b => require('crypto').createHash('sha256').update(b).digest('hex');

function shot(page, el, ref) {   // one picture: a file an <img> (or a <source>) names
  const rel = local(ref, page.base), file = rel || String(ref).replace(/[?#].*$/, ''), name = /^data:/i.test(ref) ? '' : posix.basename(file).replace(/\.\w+$/, '');
  const p = { el, ref, rel, name, stem: name.replace(/[-_.](dark|light)$/i, ''), dark: isDark(el, name), pic: null };
  const m = /^data:([^,]*?)(;base64)?,(.*)$/is.exec(ref);
  const b = m ? Buffer.from(m[2] ? decodeURIComponent(m[3].replace(/%(?![0-9a-f]{2})/gi, '%25')) : (() => { try { return decodeURIComponent(m[3]); } catch (e) { return m[3]; } })(), m[2] ? 'base64' : 'utf8') : rel && page.src.get(rel);
  if (!b) { p.missing = rel ? 'the file is not there' : 'its path is not inside the page\'s folder'; p.print = 'missing:' + ref; return p; }
  if (/<svg\b/i.test(b.toString('latin1', 0, 4096)) && !b.includes(0) && isUtf8(b)) {   // else it is compared as a file
    p.pic = D.picture(b.toString('utf8')); if (p.pic) { p.print = p.pic.print; return p; }
  }
  const g = png(b); p.raster = true; p.print = g ? g.print : hash(b);
  // The SVG export.js wrote beside a PNG has its words, when it is the same shape.
  const s = g && rel && page.src.get(rel.replace(/\.png$/i, '.svg')), sv = s && s !== b && isUtf8(s) && D.picture(s.toString('utf8'));
  if (sv && sv.viewBox && Math.abs(sv.viewBox[2] / sv.viewBox[3] - g.w / g.h) < .01) p.pic = sv;
  return p;
}

const HOLD = new Set(['figure', 'section', 'article']);
function drawingsOf(page) {
  const pics = [], seen = el => up(el.parent, p => p.name === 'template' || (p.name === 'svg' && el !== p));
  for (const el of walk(page.root)) {
    if ((el.name !== 'img' && el.name !== 'svg' && el.name !== 'object' && el.name !== 'embed') || seen(el)) continue;
    if (el.name === 'svg') {
      const p = D.picture(page.html.slice(el.start, el.end)), drawn = 'data-w' in el.attrs || 'data-diagrams-version' in el.attrs;
      const size = p && p.viewBox ? Math.max(p.viewBox[2], p.viewBox[3]) : 0;   // an icon has no words, however big its viewBox
      if (!p || !(drawn || (size > 64 && up(el, e => e.name === 'figure')) || (size >= 200 && (val(el, 'role') === 'img' || p.texts.length)))) continue;
      const box = up(el, e => 'data-dg' in e.attrs), name = box ? val(box, 'data-dg') : '';
      pics.push({ el, ref: '', rel: null, name, stem: name || 'inline', inline: true, dark: isDark(el), pic: p, print: p.print });
      continue;
    }
    const ref = el.name === 'object' ? val(el, 'data') : lazy(el) || val(el, 'src') || (srcset(val(el, 'srcset') || '')[0] || [])[0];
    if (!ref || (el.name !== 'img' && !/\.(svg|png)([?#]|$)/i.test(ref))) continue;
    const small = ['width', 'height'].map(k => /^\s*[\d.]+(px)?\s*$/i.test(val(el, k) || '') ? parseFloat(val(el, k)) : 0);   // 50% is not 50 px
    if (small.some(n => n > 0 && n <= 64)) continue;   // an icon beside words
    const p = shot(page, el, ref);
    if (p.pic && !p.raster && p.pic.viewBox && Math.max(p.pic.viewBox[2], p.pic.viewBox[3]) <= 64) continue;
    // The other sizes and formats it may show instead, each by what it is for: compared where both pages have one.
    const sets = [el, ...(el.parent.name === 'picture' ? el.parent.kids.filter(k => k.name === 'source' && !/dark/i.test(val(k, 'media') || '')) : [])];
    p.more = new Map(sets.flatMap(k => srcset(val(k, 'srcset') || '').map(([r, d]) => [[k.name, val(k, 'media') || '', val(k, 'type') || '', d].join('|'), shot(page, el, r).print])));
    pics.push(p);
    // The dark twin of a <picture>, or one a script swaps in from a data- attribute.
    const other = [];
    if (el.parent.name === 'picture') el.parent.kids.filter(k => k.name === 'source' && /dark/i.test(val(k, 'media') || '')).forEach(k => other.push((srcset(val(k, 'srcset') || '')[0] || [])[0]));
    for (const [n, a] of Object.entries(el.attrs)) if (/^data-.*dark/.test(n) && ASSET.test(a.value)) other.push(a.value);
    other.filter(Boolean).slice(0, 1).forEach(r => pics.push(Object.assign(shot(page, el, r), { dark: true, stem: p.stem, second: true })));
  }
  // Twins are one drawing: neighbours with one name, one of them dark.
  const units = [];
  for (const p of pics) {
    const u = units.at(-1), last = u && u.pics.at(-1);
    const near = last && (last.el === p.el || last.el.parent === p.el.parent || (up(p.el, e => e.name === 'figure') && up(p.el, e => e.name === 'figure') === up(last.el, e => e.name === 'figure')));
    if (near && last.stem === p.stem && !u.pics.some(x => x.dark === p.dark)) u.pics.push(p); else units.push({ pics: [p] });
  }
  for (const u of units) {
    const els = [...new Set(u.pics.map(p => p.el))], only = e => pics.every(p => !within(p.el, e) || u.pics.includes(p));
    let nodes = [els[0]];
    if (els.length > 1) {
      let top = els[0].parent; while (!els.every(e => within(e, top))) top = top.parent;
      const kid = e => { while (e.parent !== top) e = e.parent; return e; }, a = top.kids.indexOf(kid(els[0])), b = top.kids.indexOf(kid(els.at(-1)));
      nodes = top.kids.slice(a, b + 1);
      if (only(top) && top.kids.every(k => nodes.includes(k) || blank(page, k)) && !HOLD.has(top.name) && !/^(#root|html|body|main|td|th|li)$/.test(top.name)) nodes = [top];
    }
    // Out through wrappers that hold nothing else, a link or button round the picture, then its figure.
    for (let p; nodes.length === 1 && (p = nodes[0].parent) && /^(picture|a|button|div|span|p)$/.test(p.name) && p.kids.every(k => k === nodes[0] || blank(page, k) || (p.name === 'picture' && k.name === 'source')); ) nodes = [p];
    const link = up(nodes[0].parent, e => (e.name === 'a' || e.name === 'button') && only(e)); if (link) nodes = [link];
    const fig = up(nodes[0], e => e.name === 'figure'); if (fig && only(fig)) nodes = [fig];
    u.nodes = nodes; u.start = nodes[0].start; u.end = nodes.at(-1).end; u.parent = nodes[0].parent;
    u.ids = []; for (let e = nodes[0]; e; e = e.parent) if (HOLD.has(e.name) && val(e, 'id')) u.ids.push(val(e, 'id'));
    u.main = u.pics.find(p => !p.dark) || u.pics[0]; u.name = u.main.stem === 'inline' ? '' : u.main.stem;
    const cap = [...nodes].flatMap(n => n.text ? [] : [...walk(n)]).find(e => e.name === 'figcaption');
    u.caption = cap ? textOf(page, cap) : '';
  }
  const heads = [...walk(page.root)].filter(e => /^h[1-6]$/.test(e.name) && !seen(e));
  units.forEach(u => { const h = heads.filter(h => h.start < u.start).at(-1); u.heading = h ? textOf(page, h) : ''; });
  return units;
}

/* ------------------------------------------------------------ the words on a page */
const GLUE = '\u2060';
const INLINE = new Set('a abbr b bdi bdo big br cite code data del dfn em font i img ins kbd label mark output q s samp small span strike strong sub sup svg time tt u var wbr picture source'.split(' '));
const SKIP = new Set('script style template noscript head svg button select textarea input iframe object embed video audio canvas math title'.split(' '));
function blocksOf(page, units) {
  const out = [], own = new Map(); units.forEach(u => u.pics.forEach(p => own.set(p.el, u)));
  const unitOf = n => units.find(u => n.start >= u.start && n.end <= u.end) || null;
  const skip = e => SKIP.has(e.name) || cls(e).some(c => c === 'dg-theme' || c === 'dg-version');
  const inline = n => n.text || (INLINE.has(n.name) && !own.has(n) && !skip(n) && n.kids.every(inline)) || (n.name === 'svg' && !own.has(n));
  // A word ends at white space, a <br>, a picture or the edge of a block, not where a tag starts: "guide." is one word with its
  // "guide" in a link too. Where two tags touch (labels in a row, coloured code) the word is cut into pieces that can be marked one by
  // one, but `glued` pieces are compared as the one word they are. A <sup> or <sub> is a word apart; GLUE says that no space stood there.
  // bits: the parts of a piece, [text node, start, end].
  const raised = n => up(n.parent, e => e.name === 'sup' || e.name === 'sub');
  const words = nodes => {
    const w = [], seams = new Set(); let run = [], glue = false;
    const flush = () => {
      if (!run.length) return;
      const re = up(run[0].parent, e => e.name === 'pre') ? /\n[ \t]*\S*|(?:\t|[ \t]{2,})\S+|\S+/g : /\S+/g;   // in a <pre> the spaces are part of what it says
      const all = run.map(n => page.html.slice(n.start, n.end)), s = all.join(''); let k = 0, off = 0;   // off: where text node k starts in s
      for (let m; (m = re.exec(s));) {
        const bits = [], end = m.index + m[0].length;
        while (off + all[k].length <= m.index) off += all[k++].length;
        for (let j = k, o = off; j < all.length && o < end; o += all[j++].length) { const x = Math.max(m.index, o) - o, y = Math.min(end, o + all[j].length) - o; if (y > x) bits.push([run[j], run[j].start + x, run[j].start + y]); }
        const pieces = []; let said = false;   // said: the piece has more in it than spaces, so the next seam ends it
        for (const b of bits) { if (!pieces.length || (said && seams.has(b[0]))) { pieces.push([]); said = false; } pieces.at(-1).push(b); said = said || /\S/.test(page.html.slice(b[1], b[2])); }
        pieces.forEach((l, i) => w.push({ s: (glue && m.index === 0 && !i ? GLUE : '') + l.map(([, x, y]) => decode(page.html.slice(x, y))).join(''), glued: i > 0, node: l[0][0], last: l.at(-1)[0], start: l[0][1], end: l.at(-1)[2], bits: l }));
      }
      run = []; glue = false;
    };
    const go = n => {
      if (n.text) {
        const p = run.at(-1); if (n.raw || n.end === n.start) return;
        if (p && raised(p) !== raised(n)) { const g = /\S/.test(page.html[p.end - 1]) && /\S/.test(page.html[n.start]); flush(); glue = g; } else if (p && !within(n, p.parent) && !within(p, n.parent)) seams.add(n);
        run.push(n); return;
      }
      const apart = skip(n) || !INLINE.has(n.name) || /^(br|img|svg|picture)$/.test(n.name);
      if (apart) flush(); if (!skip(n)) n.kids.forEach(go); if (apart) flush();
    };
    nodes.forEach(go); flush(); return w;
  };
  const push = (nodes, el, slot) => {
    const w = words(nodes); if (!w.length) return;
    out.push({ nodes: el ? [el] : nodes, el, slot, words: w.map(x => x.s), at: w, key: joined(w), start: el ? el.start : nodes[0].start, end: el ? el.end : nodes.at(-1).end, parent: (el || nodes[0]).parent, unit: unitOf(el || nodes[0]) });
  };
  // A drawing that stands among words is a hole in the item, cell or paragraph round it: the block is the same with or without it.
  // Its parts are the runs of words between the holes (a row's are its cells), for when the words themselves changed.
  const hole = k => !k.text && units.some(u => u.nodes.includes(k) && !ta(k)), ta = k => [...texts(k)].some(x => !x.raw && page.html.slice(x.start, x.end).trim() && !up(x.parent, e => e.name === 'svg'));
  const flat = k => inline(k) || hole(k) || (INLINE.has(k.name) && !own.has(k) && !skip(k) && k.kids.every(flat));
  const go = el => {
    if (skip(el) || own.has(el)) return;
    const real = el.kids.filter(k => !blank(page, k)), row = el.name === 'tr' && el.kids.every(c => c.text || c.kids.every(flat));
    if (row || (el !== page.root && real.length && real.every(flat) && !/^(html|body|main|section|article|figure|ul|ol|table|tr|dl)$/.test(el.name))) {
      const holes = !el.kids.every(row ? c => c.text || c.kids.every(inline) : inline), had = out.length;
      if (!holes) return push(el.kids, el, SLOT[el.name] || 'any');
      if (row) el.kids.forEach(c => c.text || go(c)); else loose(el);
      const parts = out.splice(had); push(el.kids, el, SLOT[el.name] || 'any');
      if (out.length > had) out[had].parts = parts;
      return;
    }
    loose(el);
  };
  const loose = el => {
    let run = [];
    const flush = () => { while (run.length && blank(page, run[0])) run.shift(); while (run.length && blank(page, run.at(-1))) run.pop(); if (run.length) push(run, null, 'run'); run = []; };
    for (const k of el.kids) { if (inline(k)) run.push(k); else { flush(); go(k); } }
    flush();
  };
  go(page.root);
  return out;
}
const SLOT = { li: 'li', tr: 'tr', td: 'td', th: 'td', dt: 'dd', dd: 'dd' };
// What a block can swap with. An item's or cell's own words are that whatever stands round them in it.
const slotOf = b => { let e = b.el || b.parent; while (e && !SLOT[e.name] && !/^(ul|ol|menu|dl|table)$/.test(e.name)) e = e.parent; return (e && SLOT[e.name]) || 'any'; };
// The pieces of a block that can be told apart: its parts, or for one with no holes all its words as one run (a row's cells, each).
function partsOf(page, b) {
  if (b.parts) return b.parts;
  if (!b.el) return [b];
  const as = (el, slot) => { const at = b.at.filter(w => within(w.node, el)), nodes = [...el.kids]; while (nodes.length && blank(page, nodes[0])) nodes.shift(); while (nodes.length && blank(page, nodes.at(-1))) nodes.pop(); return at.length ? [{ nodes: slot === 'run' ? nodes : [el], el: slot === 'run' ? null : el, slot, words: at.map(x => x.s), at, key: joined(at), start: slot === 'run' ? nodes[0].start : el.start, end: slot === 'run' ? nodes.at(-1).end : el.end, parent: slot === 'run' ? el : el.parent, unit: b.unit }] : []; };
  return b.slot === 'tr' ? b.el.kids.filter(c => !c.text).flatMap(c => as(c, 'td')) : as(b.el, 'run');
}
// What a run of words says, for comparing: a word is whole here however many tags it is cut by.
const joined = at => at.map((w, i) => (i && !w.glued ? ' ' : '') + w.s).join('');
// Which words went and which came, as D.words() says it. Whole words are lined up first, so one that is only cut by other tags has not
// changed; then, between those, their pieces. A space that came or went between two pieces both pages have changes both; spaced: there is one.
const wholes = new WeakMap();
function wholeOf(at) {   // each whole word: its text, and where its pieces start and end in `at`
  if (!wholes.has(at)) { const l = []; at.forEach((w, i) => { if (w.glued && i) { const p = l.at(-1); p.s += w.s; p.end = i + 1; } else l.push({ s: w.s, start: i, end: i + 1 }); }); wholes.set(at, l); }
  return wholes.get(at);
}
function changedWords(a, b) {
  const wa = wholeOf(a), wb = wholeOf(b), gone = new Set(), fresh = new Set(); let x = 0, y = 0, kept = 0, spaced = false;
  for (const [i, j] of [...D.lcs(wa.map(w => w.s), wb.map(w => w.s)), [wa.length, wb.length]]) {
    const x1 = i < wa.length ? wa[i].start : a.length, y1 = j < wb.length ? wb[j].start : b.length;
    if (x1 > x || y1 > y) {
      const w = D.words(a.slice(x, x1).map(t => t.s), b.slice(y, y1).map(t => t.s)), out = new Set(w.gone), came = new Set(w.fresh);
      const ka = [], kb = []; for (let k = x; k < x1; k++) if (out.has(k - x)) gone.add(k); else ka.push(k); for (let k = y; k < y1; k++) if (came.has(k - y)) fresh.add(k); else kb.push(k);
      kept += ka.length + kb.length;
      for (let k = 1; k < ka.length; k++) if (ka[k] === ka[k - 1] + 1 && kb[k] === kb[k - 1] + 1 && a[ka[k]].glued !== b[kb[k]].glued) { spaced = true; for (const d of [k - 1, k]) { gone.add(ka[d]); fresh.add(kb[d]); } }
    }
    if (i < wa.length) { x = wa[i].end; y = wb[j].end; kept += x - wa[i].start + y - wb[j].start; }
  }
  const up = s => [...s].sort((p, q) => p - q), all = a.length + b.length;
  return { gone: up(gone), fresh: up(fresh), spaced, alike: all ? kept / all : 1 };
}
// For two runs of words that say the same: which piece of the second ends where piece i of the first does -> its index, or undefined.
function mates(a, b) {
  const ends = at => { let n = 0; return at.map((w, i) => n += (i && !w.glued ? 1 : 0) + w.s.length); }, to = new Map(ends(b).map((e, i) => [e, i]));
  return ends(a).map(e => to.get(e));
}
// Runs of neighbouring words, as [text node, start, end], to wrap in <ins> or <del>.
function spans(block, idx) {
  const out = [];
  for (const i of idx) { for (const [node, start, end] of block.at[i].bits) { const p = out.at(-1); if (p && p[0] === node && p[3] === i - 1) { p[2] = end; p[3] = i; } else out.push([node, start, end, i]); } }
  return out;
}

/* ------------------------------------------------------------ the model behind a drawing */
function finder(page, dirs) {
  const given = dirs.map(folder), read = b => { try { const m = JSON.parse(b.toString('utf8')); return m && Array.isArray(m.nodes) ? m : null; } catch (e) { return null; } };
  const inPage = (page.html.match(/^const MODEL = (\{.*\});$/m) || [])[1];   // a page page.js built carries its model
  return p => {   // the models to try, best first
    const names = [...new Set([p.name, p.stem])].filter(Boolean), dir = p.rel ? posix.dirname(p.rel) : null, found = [];
    const spots = given.length ? given.flatMap(g => names.map(n => [g, n + '.json', false])) : dir === null ? [] : names.map(n => [page.src, posix.join(dir, n + '.json'), false]).concat(names.map(n => [page.src, posix.join(dir, '..', 'models', n + '.json'), true]));
    for (const [g, rel, out] of spots) { const b = g.get(rel, out); if (b) { found.push({ m: read(b), file: posix.basename(rel) }); break; } }
    if (p.inline && inPage) found.push({ m: read(Buffer.from(inPage)), file: 'the model in the page' });
    return found;
  };
}
// A file that breaks the reading is a model that cannot be used, never the end of the run.
const read = new WeakMap();
async function source(find, p) {
  if (!read.has(p)) read.set(p, await (async () => {
    if (!p.pic) return { why: p.missing || 'it is a picture with no text to check a model against' };
    let first = null;
    for (const c of find(p)) { const r = await match(c, p).catch(() => ({ why: `${c.file} could not be read as a model` })); if (!r.why) return r; first = first || r; }
    return first || { why: 'no model found' };
  })());
  return read.get(p);
}
// -> { M, laid } when the model is really this picture's source, else { why }.
async function match({ m, file }, p) {
  if (!m) return { why: `${file} is not a diagram model` };
  for (const M of [m, DM.sequence && m.edges && m.edges.some(e => e.step) ? DM.sequence(m) : null]) {
    if (!M || !D.verify(M, p.pic).ok) continue;
    D.models(M, M); D.places(M, p.pic, null);   // throws here, not later, on a model with broken parts
    let laid = null; try { if (L.needsLayout(M)) laid = await L.layout(D.badged(M, p.pic)); } catch (e) { /* no outlines then */ }
    return { M, laid };
  }
  const v = D.verify(m, p.pic), bits = [v.arrows && (v.arrows[0] ? `the picture has ${v.arrows[0]} arrows, the model ${v.arrows[1]}` : `the picture marks no arrow, the model has ${v.arrows[1]}`), v.missing.length && `the picture has no "${cut(v.missing[0], 40)}"`, v.extra.length && `the model has no "${cut(v.extra[0], 40)}"`].filter(Boolean);
  return { stale: true, why: `${file} is out of date${bits.length ? ` (${bits.join('; ')})` : ''}` };
}

async function describe(a, b, findA, findB) {
  const x = a.main, y = b.main, sa = await source(findA, x), sb = await source(findB, y), r = { items: [], marks: null, from: 'model' };
  const bad = [sa.why && { side: 'before', why: sa.why, stale: !!sa.stale }, sb.why && { side: 'after', why: sb.why, stale: !!sb.stale }].filter(Boolean);
  if (!bad.length) {
    const head = p => p.pic.texts.some(t => t.kind === 'heading' || t.kind === 'kicker' || !t.kind);
    const m = D.models(sa.M, sb.M, { header: head(x) || head(y) });
    r.items = m.items; Object.assign(r, D.sentence(m.items));
    const boxes = (u, s, marks) => u.pics.map(p => { const at = p.pic && D.places(s.M, p.pic, s.laid); return at ? Object.entries(marks).filter(([k]) => at[k]).map(([k, kind]) => { const t = p.pic.tags[k], V = p.pic.viewBox, f = v => +((((v - V[0]) / V[2]) - at[k][0]) / at[k][2]).toFixed(4); return t ? { kind, r: at[k], gap: [f(t[0]), f(t[0] + t[1])] } : { kind, r: at[k] }; }) : []; });
    r.marks = { before: boxes(a, sa, m.marks.before), after: boxes(b, sb, m.marks.after) };
    r.cls = D.classOf(m.items);
    // "The words are the same" is never said of two pictures whose words differ: those are listed instead.
    if (r.cls === 'look') { const l = D.labels(x.pic, y.pic); if (l.items.length) Object.assign(r, { items: [...l.items, ...m.items.filter(i => i.type === 'colour')], line: l.line, whole: false, cls: 'words' }); }
    // The line is read against one theme's pictures; the other theme's must be drawn from the same model, or the page says they are not.
    for (const [u, find, side] of [[a, findA, 'before'], [b, findB, 'after']]) for (const p of u.pics) if (p !== u.main) { const s = await source(find, p); if (s.why) (r.bad = r.bad || []).push({ side, theme: p.dark ? 'dark' : 'light', why: s.why, stale: !!s.stale }); }
    if (r.bad) r.source = r.bad.map(x => `The ${x.theme} picture ${x.side === 'before' ? 'in Before' : 'in After'} is not what the line above describes: ${x.why}.`).join(' ');
    if (!r.bad && [...Object.keys(m.marks.before), ...Object.keys(m.marks.after)].length && ![...r.marks.before, ...r.marks.after].some(x => x.length)) r.source = 'No outlines on this one: its look does not draw the boxes where the model puts them.';
  } else {
    r.bad = bad;
    const stale = bad.some(s => s.stale);
    if (x.pic && y.pic) {
      // Each theme that changed, read on its own; once when they say the same.
      const seen = [false, true].map(dark => [dark, a.pics.find(p => p.dark === dark), b.pics.find(p => p.dark === dark)]).filter(([, p, s]) => p && s && p.pic && s.pic && !equal(p, s)).map(([dark, p, s]) => [dark, D.labels(p.pic, s.pic)]);
      const one = seen.length ? seen : [[false, D.labels(x.pic, y.pic)]], alike = one.every(o => o[1].line === one[0][1].line);
      const only = a.pics.length > 1 && one.length === 1 ? `${one[0][0] ? 'Dark' : 'Light'} picture only. ` : '';
      const l = alike ? { items: one[0][1].items, line: only + one[0][1].line, whole: one[0][1].whole } : { items: one.flatMap(([d, o]) => o.items.map(i => Object.assign({}, i, { text: `${d ? 'Dark' : 'Light'}: ${i.text}` }))), line: one.map(([d, o]) => `${d ? 'Dark' : 'Light'}: ${o.line}`).join(' '), whole: one.every(o => o[1].whole) };
      r.from = 'labels'; r.items = l.items; r.line = l.line; r.whole = l.whole; r.cls = 'labels';
      r.source = stale ? 'Read from the picture\u2019s own labels: its model is out of date, so moved boxes and arrows are not listed.' : 'Read from the picture\u2019s own labels: there is no model for both versions, so moved boxes and arrows are not listed.';
    } else { r.from = 'none'; r.line = x.missing || y.missing ? `The ${x.missing ? 'old' : 'new'} picture could not be read: ${x.missing || y.missing}.` : 'The picture changed. There is no source to read the change from.'; r.whole = true; r.cls = 'picture'; }
  }
  return r;
}

/* ------------------------------------------------------------ comparing the two pages */
const equal = (p, r) => p.print === r.print && [...(p.more || [])].every(([k, v]) => !r.more || !r.more.has(k) || r.more.get(k) === v);
const unread = (a, b) => [...a.pics, ...b.pics].some(p => p.missing);
const kindOf = b => b.el && /^(section|article|aside|div|blockquote|details|header|footer|nav)$/.test(b.el.name) && [...walk(b.el)].some(e => e.kids.length) ? 'Section' : b.el && /^(ul|ol|menu|dl|table)$/.test(b.el.name) ? (b.el.name === 'table' ? 'Table' : 'List') : ({ li: 'List item', tr: 'Table row', td: 'Table cell', dd: 'Entry' })[b.slot] || (b.el && /^h[1-6]$/.test(b.el.name) ? 'Heading' : b.el && /caption$/.test(b.el.name) ? 'Caption' : b.el && b.el.name === 'pre' ? 'Code' : 'Paragraph');
// Words as a reader is shown them. Two labels that touch get a space between them, unless that space is what changed (exact).
const plainly = s => s.replace(/\u2060/g, ''), LETTER = '[\\p{L}\\p{N}]', ends = new RegExp(LETTER + '$', 'u'), starts = new RegExp('^' + LETTER, 'u');
const shown = (at, exact) => at.map((w, i) => (!i || (w.glued && (exact || !ends.test(at[i - 1].s) || !starts.test(w.s))) ? '' : ' ') + plainly(w.s)).join(''), say = (at, exact) => cut(shown(at, exact), 80);
// The changed words, each run of neighbours in its own quotes.
const quote = (b, idx, exact) => { const runs = []; let last = -2; for (const i of idx) { if (i === last + 1) runs.at(-1).push(b.at[i]); else runs.push([b.at[i]]); last = i; } return runs.slice(0, 3).map(r => `\u201c${say(r, exact)}\u201d`).join(', ') + (runs.length > 3 ? ` and ${runs.length - 3} more.` : runs.length ? '.' : ''); };

async function diffPages(A, B, findA, findB, notes = {}) {
  const ua = A.units = drawingsOf(A), ub = B.units = drawingsOf(B), ta = blocksOf(A, ua), tb = blocksOf(B, ub), changes = [], used = new Set();
  ua.concat(ub).forEach(u => { u.print = u.pics.map(p => p.print).join('|'); });
  const pairs = D.drawings(ua, ub), toB = new Map(pairs.map(([i, j]) => [ua[i], ub[j]])), toA = new Map(pairs.map(([i, j]) => [ub[j], ua[i]]));
  const noteFor = (...us) => { for (const u of us) if (u) for (const k of [...u.ids, ...u.pics.flatMap(p => [p.name, p.rel && posix.basename(p.rel), p.stem])]) if (k && Object.hasOwn(notes, k)) { used.add(k); return notes[k]; } };
  // A model names the drawing only when it is the picture's own.
  const nameOf = async (u, find) => cut(((await source(find, u.main)).M || {}).title || val(u.main.el, 'alt') || u.caption || [u.heading, u.name].filter(Boolean).join(': ') || 'Drawing', 80);
  const inA = u => ta.filter(t => t.unit === u), inB = u => tb.filter(t => t.unit === u), whole = new Set();
  for (const [i, j] of pairs) {
    const a = ua[i], b = ub[j], twin = [];
    const theme = (u, dark) => u.pics.find(p => p.dark === dark);
    let changed = a.pics.length === 1 && b.pics.length === 1 && !equal(a.pics[0], b.pics[0]);
    if (a.pics.length > 1 || b.pics.length > 1) for (const dark of [false, true]) {
      const x = theme(a, dark), y = theme(b, dark);
      if (x && y) changed = changed || !equal(x, y); else if (x || y) twin.push({ type: 'twin', cls: 'look', text: `${dark ? 'Dark' : 'Light'} version ${y ? 'added' : 'removed'}` });
    }
    if (!changed && !twin.length) continue;
    const c = { kind: 'drawing', how: 'changed', a, b, name: await nameOf(b, findB), note: noteFor(b, a) };
    if (changed) Object.assign(c, await describe(a, b, findA, findB)); else Object.assign(c, { items: [], line: '', whole: true, cls: 'look', from: 'picture' });
    const more = [...twin], ca = inA(a).map(t => t.key).join(' '), cb = inB(b).map(t => t.key).join(' ');
    let [now, old] = [inB(b), inA(a)].map(l => l.map(t => shown(t.at)).join(' ')); if (now === old) [now, old] = [plainly(cb), plainly(ca)];
    if (ca !== cb) more.push({ type: 'caption', cls: 'words', text: !cb ? 'The words under it are gone' : ca ? `The words under it now say ${cut(now, 160)}, was ${cut(old, 160)}` : `New words under it: ${cut(now, 160)}` });
    if (more.length) { c.line = [c.line, ...twin.map(t => t.text + '.'), ca !== cb && 'The words under it changed.'].filter(Boolean).join(' '); c.whole = c.whole && ca === cb; c.items = [...c.items, ...more]; if (c.cls === 'look' && ca !== cb) c.cls = 'words'; }
    whole.add(a); whole.add(b); changes.push(c);
  }
  const gone = ua.filter(u => !toB.has(u)), fresh = ub.filter(u => !toA.has(u));
  // A figure that only lost, or only got, its picture keeps its words: the drawing is then the picture, not the figure.
  for (const [us, own, others] of [[gone, ta, tb], [fresh, tb, ta]]) for (const u of us) {
    const caps = own.filter(t => t.unit === u), fig = u.nodes.length === 1 && u.nodes[0];
    if (!caps.length || !fig || fig.name !== 'figure' || !caps.every(c => others.some(o => o.key === c.key && !(o.unit && (toA.has(o.unit) || toB.has(o.unit)))))) continue;
    const has = fig.kids.filter(k => !k.text && u.pics.some(p => within(p.el, k))), nodes = fig.kids.slice(fig.kids.indexOf(has[0]), fig.kids.indexOf(has.at(-1)) + 1);
    if (caps.some(c => nodes.some(k => !k.text && within(c.nodes[0], k)))) continue;
    Object.assign(u, { nodes, start: nodes[0].start, end: nodes.at(-1).end, parent: fig }); caps.forEach(c => { c.unit = null; });
  }
  for (const u of gone) { whole.add(u); changes.push({ kind: 'drawing', how: 'removed', a: u, name: await nameOf(u, findA), note: noteFor(u), items: [], line: 'This drawing is gone.', whole: true, cls: 'parts' }); }
  for (const u of fresh) { whole.add(u); changes.push({ kind: 'drawing', how: 'added', b: u, name: await nameOf(u, findB), note: noteFor(u), items: [], line: 'This drawing is new.', whole: true, cls: 'parts' }); }

  // The words outside the changed drawings.
  const slot = l => l.map(t => ({ key: t.key, words: t, slot: slotOf(t) })), xa = [], xb = [], twinB = new Map(), twinA = new Map(), n = { reworded: 0, added: 0, removed: 0 };
  const twins = (a, b) => { xa.push(a); xb.push(b); twinB.set(a, b); twinA.set(b, a); };
  // A block with a drawing in it that lost its partner is whole only when the drawing went, or came, with it.
  const alone = (l, u, b) => b.parts && u.some(v => toB.has(v) || toA.has(v) ? within(v.nodes[0], b.el) : false) ? b.parts.forEach(x => alone(l, u, x)) : l.push(b);
  // How alike two blocks are, for pairing them. Words under one drawing are never words under another, reworded. Words under a drawing on
  // one page only (its caption became a paragraph, say) can be those that stand by it on the other, when at least half of them are the same.
  const figureOf = e => up(e, p => p.name === 'figure'), by = (t, u, us) => (f => f && f === figureOf(u.parent))(figureOf(t.parent)) || !us.some(v => v !== u && v.start > Math.min(t.start, u.start) && v.end < Math.max(t.end, u.end));
  const alike = (a, b) => {
    const s = changedWords(a.at, b.at).alike; if (!a.unit && !b.unit) return s;
    if (a.unit && b.unit) return toB.get(a.unit) === b.unit ? s : 0;
    const u = a.unit ? toB.get(a.unit) : toA.get(b.unit); return s >= .5 && u && (a.unit ? by(b, u, ub) : by(a, u, ua)) ? s : 0;
  };
  const line = (la, lb) => D.blocks(slot(la), slot(lb), alike).forEach(([i, j]) => {
    const a = i === null ? null : la[i], b = j === null ? null : lb[j];
    if (!b) return alone(xa, ua, a); if (!a) return alone(xb, ub, b);
    // An item on one side and only its words on the other: the words are what changed, not the item.
    const kind = t => t.el ? t.el.name : '', odd = kind(a) !== kind(b) && (SLOT[kind(a)] || SLOT[kind(b)]);
    if (a.key === b.key || !(a.parts || b.parts || odd)) return twins(a, b);
    // The words round a drawing changed: piece by piece, so the drawing keeps a switch of its own. A row's cells go by column.
    const pa = partsOf(A, a), pb = partsOf(B, b), cells = b.slot === 'tr' && a.el.kids.filter(k => !k.text).length === b.el.kids.filter(k => !k.text).length;
    if (!cells) return line(pa, pb);
    const at = (r, l) => r.el.kids.filter(k => !k.text).map(c => l.find(y => y.el === c || y.parent === c) || null);
    at(a, pa).forEach((x, k) => { const y = at(b, pb)[k]; if (x && y) { if (x.key === y.key || !(x.parts || y.parts)) twins(x, y); else line(partsOf(A, x), partsOf(B, y)); } else if (x) alone(xa, ua, x); else if (y) alone(xb, ub, y); });
  });
  // A row is one block until a cell of it holds a list or such; the row it was, or became, is then read by its cells too.
  let la = ta.filter(t => !whole.has(t.unit)), lb = tb.filter(t => !whole.has(t.unit));
  const lone = D.blocks(slot(la), slot(lb), alike), oddA = lone.filter(p => p[1] === null).map(p => la[p[0]]), oddB = lone.filter(p => p[0] === null).map(p => lb[p[1]]), cell = t => t.slot !== 'tr' && slotOf(t) === 'td';
  if (oddB.some(cell)) la = la.flatMap(t => t.slot === 'tr' && oddA.includes(t) ? partsOf(A, t) : [t]);
  if (oddA.some(cell)) lb = lb.flatMap(t => t.slot === 'tr' && oddB.includes(t) ? partsOf(B, t) : [t]);
  line(la, lb);
  const links = (p, t) => t.nodes.flatMap(n => n.text ? [] : [n, ...walk(n)]).filter(e => e.name === 'a' && e.attrs.href).map(e => { const f = local(val(e, 'href'), p.base); return f || val(e, 'href'); }).join('\n');
  const relinked = [...twinB].filter(([a, b]) => a.key === b.key && links(A, a) !== links(B, b)).map(([, b]) => say(b.at));
  const same = pairs.filter(([i]) => !whole.has(ua[i])).map(([i, j]) => [ua[i], ub[j]]);
  const names = async f => { const l = []; for (const [a, b] of same) if (f(a, b)) l.push(await nameOf(b, findB)); return l; };
  relinked.push(...await names((a, b) => links(A, a) !== links(B, b) && !tb.some(t => t.unit === b && relinked.includes(say(t.at)))));
  const realt = await names((a, b) => a.pics.some((p, i) => b.pics[i] && val(p.el, 'alt') !== val(b.pics[i].el, 'alt')));
  for (const [a, b] of twinB) if (a.key !== b.key) {
    const w = changedWords(a.at, b.at); n.reworded++;
    const old = quote(a, w.gone, w.spaced), now = quote(b, w.fresh, w.spaced);
    changes.push({ kind: 'text', how: 'changed', slots: [{ a, b, gone: w.gone, fresh: w.fresh }], name: `${kindOf(b)}: ${say(b.at)}`, items: [], cls: 'words', whole: true,
      line: [now && `Added: ${now}`, old && `Removed: ${old}`].filter(Boolean).join(' ') });
  }
  // Which element of the new page an old one is: each kept word and drawing says so of everything it stands in.
  const image = new Map([[A.root, B.root]]), taken = new Set([B.root]), partner = s => s.u ? toB.get(s.u) : twinB.get(s.t);
  const tie = (x, y) => { for (; x && y && x.name === y.name; x = x.parent, y = y.parent) if (!image.has(x) && !taken.has(y)) { image.set(x, y); taken.add(y); } };
  for (const [a, b] of twinB) { if (a.key === b.key) mates(a.at, b.at).forEach((j, i) => { if (j !== undefined) tie(a.at[i].node.parent, b.at[j].node.parent); }); tie(a.el || a.parent, b.el || b.parent); }
  for (const [a, b] of toB) { if (!a.nodes[0].text && !b.nodes[0].text) tie(a.nodes[0], b.nodes[0]); tie(a.parent, b.parent); }
  for (const n of ['html', 'body']) { const x = [...walk(A.root)].find(e => e.name === n), y = [...walk(B.root)].find(e => e.name === n); if (x && y && !image.has(x)) image.set(x, y); }
  const kidsOf = e => e.kids.filter(k => !k.text);
  const imageOf = e => {   // else the one in the same place, where its parent has as many
    if (image.has(e)) return image.get(e);
    const up = e.parent && imageOf(e.parent); if (!up) return null;
    const l = kidsOf(e.parent).filter(k => k.name === e.name), m = kidsOf(up).filter(k => k.name === e.name), y = l.length === m.length ? m[l.indexOf(e)] : null;
    return y && !taken.has(y) ? y : null;
  };
  // An item, a list, a table or a section that went whole is one block, with any drawing in it, so it goes back as it was; one that
  // came whole is one too, but a new drawing in a new section keeps a switch of its own.
  const BOX = /^(li|tr|td|th|dt|dd|p|h[1-6]|ul|ol|menu|dl|table|section|article|aside|div|blockquote|details|header|footer|nav)$/, ITEM = /^(li|tr|td|th|dt|dd)$/;
  const gather = (l, twin, us, has, came) => {
    const boxes = new Map(), holds = e => us.filter(u => within(u.nodes[0], e));
    const fits = e => BOX.test(e.name) && l.every(o => !twin.has(o) || !within(o.el || o.parent, e)) && l.every(o => !twin.has(o) || !o.el || !within(e, o.el)) && holds(e).every(u => !has.has(u)) && !(came && ((holds(e).length && !ITEM.test(e.name)) || stays(e)));
    for (const t of l) if (!twin.has(t) && !t.unit) { let top = null; for (let e = t.el || t.parent; e; e = e.parent) if (fits(e)) top = e; else if (BOX.test(e.name)) break; if (top) boxes.set(top, [...(boxes.get(top) || []), t]); }
    const inside = new Set([...boxes.values()].flat());
    // Another tag that went with words and a drawing in it goes back with both.
    const along = t => !came && !twin.has(t) && t.el && !t.unit && holds(t.el).length && holds(t.el).every(u => !has.has(u)) ? Object.assign({}, t, { units: holds(t.el) }) : t;
    return l.filter(t => !inside.has(t)).map(along).concat([...boxes].map(([el, m]) => m.length === 1 && m[0].el === el && !holds(el).length ? m[0]
      : { nodes: [el], el, slot: SLOT[el.name] || 'any', words: m.flatMap(t => t.words), at: m.flatMap(t => t.at), key: '', start: el.start, end: el.end, parent: el.parent, unit: null, count: m.length, units: holds(el) }));
  };
  const keptA = gather(xa, twinB, ua, toB, false), from = new Map([...walk(A.root)].map(e => [imageOf(e), e])); from.delete(null);
  // A new box is new whole only when the old one in its place went whole too; otherwise only what is in it is new.
  const stays = e => from.has(e) && !ITEM.test(e.name) && !keptA.some(t => !twinB.has(t) && t.el && within(from.get(e), t.el));
  const keptB = gather(xb, twinA, ub, toA, true);
  // A box with nothing in it but drawings, and none like it on the other page, went or came with them. One drawing in plain wrappers
  // takes those along; an item, a cell or a box of several is a block like any other.
  const swapped = (l, twin, e) => l.some(t => !twin.has(t) && t.el && within(e, t.el));   // its place is taken by one that is new, or gone, whole
  for (const [l, us, all, has, kin] of [[keptA, gone, ua, toB, e => imageOf(e) && !swapped(keptB, twinA, imageOf(e))], [keptB, fresh, ub, toA, e => from.has(e) && !swapped(keptA, twinB, from.get(e))]]) for (const u of us) {
    if (l.some(t => (t.units || []).includes(u))) continue;
    let top = null; for (let e = u.parent; e && (BOX.test(e.name) || /^(tbody|thead|tfoot)$/.test(e.name)); e = e.parent) { if (kin(e) || l.some(t => within(t.el || t.parent, e) || (t.el && within(e, t.el))) || all.some(v => has.has(v) && within(v.nodes[0], e))) break; top = e; }
    if (!top) continue;
    const mine = all.filter(v => within(v.nodes[0], top)); let item = ITEM.test(top.name) || mine.length > 1; for (let e = u.parent; e !== top; e = e.parent) item = item || ITEM.test(e.name);
    if (item) l.push({ nodes: [top], el: top, slot: SLOT[top.name] || 'any', words: [], at: [], key: '', start: top.start, end: top.end, parent: top.parent, unit: null, count: 0, units: mine });
    else if (l === keptA) Object.assign(u, { nodes: [top], start: top.start, end: top.end, parent: top.parent });
  }
  const within1 = new Set([...keptA, ...keptB].flatMap(t => t.units || []));
  const swallowed = changes.filter(c => c.kind === 'drawing' && c.how !== 'changed' && within1.has(c.a || c.b));
  swallowed.forEach(c => changes.splice(changes.indexOf(c), 1));
  // Neighbours that came or went together are one change.
  const seqA = [...ua.filter(u => !within1.has(u)).map(u => ({ u, start: u.start })), ...keptA.map(t => ({ t, start: t.start }))].sort((p, r) => p.start - r.start);
  const seqB = [...ub.filter(u => !within1.has(u)).map(u => ({ u, start: u.start })), ...keptB.map(t => ({ t, start: t.start }))].sort((p, r) => p.start - r.start);
  const runs = (seq, twin) => { const out = []; let cur = null; for (const s of seq) { if (s.t && !twin.has(s.t) && !(s.t.unit && cur)) { if (!cur) out.push(cur = []); cur.push(s.t); if (s.t.unit) cur = null; } else cur = null; } return out; };
  const part = (g, how) => {
    const k = g.reduce((s, t) => s + (t.count ?? 1), 0), d = swallowed.filter(c => g.some(t => (t.units || []).includes(c.a || c.b))), came = how === 'added'; n[how] += k;
    const text = came ? (k > 1 ? `${D.count(k, 'new block')} of text` : 'New text') : k > 1 ? `${D.count(k, 'block')} of text removed` : 'Text removed';
    changes.push({ kind: 'text', how, slots: g.map(t => came ? { b: t } : { a: t }), name: k ? `${kindOf(g[0])}: ${say(g[0].at)}` : D.list(d.map(c => c.name)), items: [], cls: d.length ? 'parts' : 'words', whole: true, note: (d.find(c => c.note) || {}).note,
      drawings: d.map(c => c.name), line: !k ? `${d.length > 1 ? 'These drawings are' : 'This drawing is'} ${came ? 'new' : 'gone'}.` : `${text}${d.length ? `, with ${D.count(d.length, 'drawing').toLowerCase()}: ${D.list(d.map(c => c.name))}` : ''}.` });
  };
  runs(seqB, twinA).forEach(g => part(g, 'added')); runs(seqA, twinB).forEach(g => part(g, 'removed'));

  // Where something removed goes on the new page: in the image of what held it, after the last kept thing before it there, else before
  // the first kept thing after it. When what held it is not there, the same one step further out.
  const hidden = keptB.filter(t => !twinA.has(t) && t.el).map(t => t.el).concat(fresh.flatMap(u => u.nodes.filter(e => !e.text)));   // new parts, which Before does not show: nothing old goes inside one
  const place = x => {
    const child = (node, up) => { let e = node; while (e && e.parent !== up) e = e.parent; return e; };
    for (let P = x.parent, own = x; P; own = P, P = P.parent) {
      const to = imageOf(P); if (!to || hidden.some(e => within(to, e))) continue;
      let at = null, after = null;
      for (const s of seqA) {
        const old = s.u || s.t, y = partner(s); if (!y || !within(old.parent, P) && !(old.el && within(P, old.el))) continue;
        if (old.start < x.start && old.end > x.start) {   // it stands in this very block: by the word before it
          if (!old.at || old.key !== y.key) continue; const k = old.at.filter(w => w.start < x.start && within(w.node, P)).length, first = old.at.findIndex(w => within(w.node, P));
          if (k) { const w = y.at[mates(old.at, y.at)[first + k - 1]], c = w && child(w.last, to); if (c) at = c.text ? w.end : c.end; } continue;
        }
        if (y.el === to && !old.el && y.at.length) {   // bare words beside what went: they are all of the item now
          const before = old.start < x.start, w = before ? y.at.at(-1) : y.at[0], c = child(before ? w.last : w.node, to); if (!c) continue;
          if (before) at = Math.max(at || 0, c.text ? w.end : c.end); else if (after === null && old.start >= own.end) after = c.text ? w.start : c.start; continue;
        }
        const c = y.el === to ? null : y.parent === to ? y : child(y.parent, to); if (!c) continue;
        if (old.start < x.start) at = Math.max(at || 0, c.end); else if (after === null && old.start >= own.end) after = c.start;
      }
      // A box that is on both pages marks its place even with nothing kept in it.
      for (const k of kidsOf(P)) { if (k === own || (k.start < own.end && k.end > own.start)) continue; const i = imageOf(k); if (!i || i.parent !== to) continue; if (k.start < own.start) at = Math.max(at || 0, i.end); else if (after === null || i.start < after) after = i.start; }
      const fits = { ul: /^li$/, ol: /^li$/, menu: /^li$/, table: /^(tr)$/, tbody: /^tr$/, thead: /^tr$/, tfoot: /^tr$/, tr: /^t[dh]$/, dl: /^d[td]$/ }[to.name], mine = own === x ? (x.el ? x.el.name : '') : !x.el && own === x.parent ? own.name : '';   // loose words whose item is gone get one like it
      if (/^(select|svg|picture)$/.test(to.name) || (fits && !fits.test(mine))) continue;   // it cannot stand here: beside this one, then
      const first = P === A.root || P.name === 'html' ? kidsOf(to).find(k => !/^(head|title|meta|link|style|script|base|noscript|template)$/.test(k.name)) : null;
      return { at: at ?? after ?? (first ? first.start : to.name === '#root' ? to.closeStart : to.openEnd), tag: fits ? mine : 'span' };
    }
    return { at: B.html.length, tag: 'span' };
  };
  // Before hides the whole of a new or reworded block, loose words too: what falls inside one goes after it.
  const covers = keptB.filter(t => !(t.el && ITEM.test(t.el.name)) && (!twinA.has(t) || twinA.get(t).key !== t.key));
  const spot = x => { const p = place(x), t = p.tag === 'span' && covers.find(t => t.start < p.at && p.at < t.end); return t ? { at: t.end, tag: 'span' } : p; };
  for (const c of changes) {
    if (c.how !== 'removed') c.order = c.b ? c.b.start : c.slots[0].b.start;
    else if (c.kind === 'drawing') { c.place = spot(c.a); c.order = c.place.at; }
    else {
      const spots = c.slots.map(s => Object.assign(s, { place: spot(s.a) }));
      // Blocks going to one place become one slot, with a list or table of their own where they need one.
      c.slots = spots.reduce((r, s) => { const l = r.at(-1); if (l && s.place.tag === 'span' && l.place.tag === 'span' && l.place.at === s.place.at) l.all.push(s.a); else r.push({ all: [s.a], place: s.place }); return r; }, []);
      c.order = c.slots[0].place.at;
    }
  }
  const was = c => c.how === 'removed' ? (c.a || c.slots[0].all[0]).start : 0;   // two gone from one place: in their old order
  changes.sort((p, r) => p.order - r.order || (p.how === 'removed' ? -1 : 0) - (r.how === 'removed' ? -1 : 0) || was(p) - was(r));
  changes.forEach((c, i) => c.n = i);
  return { changes, pairs, compared: pairs.length, unseen: pairs.filter(([i, j]) => unread(ua[i], ub[j]) && !changes.some(c => c.a === ua[i])).length, drawn: [...ua, ...ub].flatMap(u => u.pics), relinked, realt, added: fresh.length, removed: gone.length, blocks: n, unread: [...ua.map(u => ['old', u]), ...ub.map(u => ['new', u])].flatMap(([s, u]) => u.pics.filter(p => p.missing).map(p => ({ side: s, ref: p.ref, why: p.missing }))),
    unusedNotes: Object.keys(notes).filter(k => !used.has(k)) };
}

/* ------------------------------------------------------------ writing the page */
const FETCH = { img: ['src', 'srcset'], source: ['src', 'srcset'], script: ['src', 'href', 'xlink:href'], feimage: ['href', 'xlink:href'], iframe: ['src'], frame: ['src'], embed: ['src'], object: ['data'], video: ['src', 'poster'], audio: ['src'], track: ['src'], input: ['src'], link: ['href', 'imagesrcset'], image: ['href', 'xlink:href'], use: ['href', 'xlink:href'], body: ['background'] };
// Every file the page reaches, from file to file, and the edits that keep it from fetching anything from elsewhere.
function assets(page) {
  const files = new Map(), edits = [], away = new Set(), lost = new Set(), frames = new Set(), missing = new Set(), drawn = new Set(page.units.flatMap(u => u.pics.map(p => p.el)));
  const kindOf = f => /\.css$/i.test(f) ? 'css' : /\.(m?js|json)$/i.test(f) ? 'js' : '';
  const take = (ref, dir = page.base, kind) => { const rel = local(ref, dir); if (!rel) return false; if (files.has(rel)) return true; const b = page.src.get(rel); if (!b) { missing.add(rel); return false; } files.set(rel, b); kind = kind || kindOf(rel); if (kind) { const t = b.toString('utf8'); follow(t, kind, posix.dirname(rel)); if (kind === 'css') { const c = css(t, undefined, u => away.add(u)); if (c !== t) files.set(rel, Buffer.from(c)); } } return true; };
  // What a stylesheet or script names, in the page or in a file of its own (dir). A script's own files are found from its folder, the page's from the page's.
  const follow = (t, kind, dir = page.base) => { for (const [u, sure] of refsIn(t, kind)) { const got = [...new Set(kind === 'css' ? [dir] : [dir, page.base])].filter(d => take(u, d)).length; if (!got && sure) lost.add(u); } };
  for (const el of walk(page.root)) {
    // A file in a frame is a page of its own that this page's policy does not reach. A drawing shown that way becomes a plain
    // picture, which loads nothing; any other frame is switched off.
    if (/^(object|embed|iframe|frame|portal|fencedframe)$/.test(el.name)) {
      const a = el.attrs[el.name === 'object' ? 'data' : 'src'];
      if (drawn.has(el)) { edits.push([el.start + 1, el.tag.length, 'img', 1]); if (local(a.value, page.base)) { take(a.value); if (a.name !== 'src') edits.push([a.start, a.name.length, 'src']); } if (el.end > el.openEnd) edits.push([el.openEnd, el.end - el.openEnd, '', 5]); }
      else { if (a) edits.push([a.start, a.name.length, 'data-dgcmp-off-src']); if (el.attrs.srcdoc) edits.push([el.attrs.srcdoc.start, el.attrs.srcdoc.name.length, 'data-dgcmp-off-srcdoc']); frames.add(a ? a.value : `an <${el.name}>`); }
      if (!drawn.has(el) || remote(a.value)) { if (a && remote(a.value)) { away.add(a.value); if (drawn.has(el)) edits.push([a.start, a.name.length, 'data-dgcmp-off-src']); } }
      continue;
    }
    if (up(el.parent, e => e.name === 'object' && drawn.has(e))) continue;   // what stood in for it
    const load = FETCH[el.name] || [];
    for (const [n, a] of Object.entries(el.attrs)) {
      const refs = /srcset$/.test(n) ? srcset(a.value).map(x => x[0]) : [a.value];
      if (load.includes(n) && !(el.name === 'link' && /^(canonical|alternate|author|license|help|me)$/i.test((val(el, 'rel') || '').trim()))) {
        const bad = refs.filter(remote), out = refs.filter(r => !remote(r) && r.trim() && !/^(#|data:|blob:)/i.test(r.trim()) && !local(r, page.base));
        if (bad.length || out.length) { edits.push([a.start, a.name.length, 'data-dgcmp-off-' + n.replace(':', '-')]); bad.forEach(r => away.add(r)); out.forEach(r => lost.add(r)); continue; }
        refs.forEach(r => { if (local(r, page.base) && !take(r, page.base, el.name === 'script' ? 'js' : el.name === 'link' && /stylesheet/i.test(val(el, 'rel') || '') ? 'css' : '')) lost.add(r); });
      } else if (n === 'style') { follow(a.value, 'css'); const t = css(a.value, undefined, u => away.add(u)); if (t !== a.value) edits.push([a.start, a.end - a.start, `style="${esc(t)}"`]); }
      else if (n === 'href' && /^(a|area)$/.test(el.name) && el.attrs.download) { if (local(a.value, page.base) && !take(a.value)) lost.add(a.value); }
      else if (!/^(content|alt|title|placeholder|aria-.*|id|class|name|for|value|download)$/.test(n) && ASSET.test(a.value) && local(a.value, page.base) && !take(a.value)) lost.add(a.value);
    }
    if (el.name === 'meta' && /^refresh$/i.test(val(el, 'http-equiv') || '')) edits.push([el.attrs['http-equiv'].start, 'http-equiv'.length, 'data-dgcmp-off-refresh']);
    if (el.name === 'base' && el.attrs.href && !(page.base || local(val(el, 'href'), '', true) === '.')) { edits.push([el.attrs.href.start, el.attrs.href.name.length, 'data-dgcmp-off-href']); if (remote(val(el, 'href'))) away.add(val(el, 'href')); }
    if (el.name === 'style' && el.kids[0]) { const t = page.html.slice(el.openEnd, el.closeStart), c = css(t, undefined, u => away.add(u)); follow(t, 'css'); if (c !== t) edits.push([el.openEnd, t.length, c]); }
    // Speculation rules fetch pages ahead of time, whatever the content policy says.
    if (el.name === 'script' && /^\s*speculationrules\s*$/i.test(val(el, 'type') || '')) { edits.push([el.attrs.type.start, el.attrs.type.end - el.attrs.type.start, 'type="data-dgcmp-off"']); const l = [...page.html.slice(el.openEnd, el.closeStart).matchAll(/"((?:https?:)?\/\/[^"]+)"/g)].map(m => m[1]); (l.length ? l : ['pages it would load ahead of time']).forEach(u => away.add(u)); }
    if (el.name === 'script' && !el.attrs.src) follow(page.html.slice(el.openEnd, el.closeStart), 'js');
  }
  return { files, edits, away: [...away], lost: [...lost], frames: [...frames], missing };
}

// All the styles a page starts with as one sheet: what a sheet imports stands in its place, and every url is made relative to the
// page. A sheet for some media keeps that condition; one the browser leaves off (alternate, disabled, of another title) is left out.
// Each is read on its own: one that cannot be read safely takes no other with it, and page.left keeps its [name, text].
function styles(page) {
  let title;
  return [...walk(page.root)].map(e => {
    const rel = val(e, 'rel') || '', type = (val(e, 'type') || '').trim(), t = val(e, 'title');
    if (e.name !== 'style' && !(e.name === 'link' && /(^|\s)stylesheet(\s|$)/i.test(rel))) return '';
    if ((type && !/^text\/css\b/i.test(type)) || (e.name === 'link' && (/(^|\s)alternate(\s|$)/i.test(rel) || e.attrs.disabled))) return '';
    if (t && !e.svg) { title = title ?? t; if (t !== title) return ''; }
    const s = e.name === 'style' ? sheetText(page, page.html.slice(e.openEnd, e.closeStart), page.base, [], e.svg ? IN_DRAWING : 'a style block of the old page', e.start) : sheetOf(page, local(val(e, 'href'), page.base));
    // media="print" that the page itself turns on once the file is there is a way to load it late.
    const media = /\bmedia\s*=/.test(val(e, 'onload') || '') ? '' : (val(e, 'media') || '').trim();
    return !s || !media ? s : /[{};@"'\\<\/]/.test(media.replace(/<=?(?=\s*[\d.a-z(])/gi, '').replace(/(\d)\s*\/\s*(?=\d)/g, '$1')) ? '' : `@media ${media}{${s}}`;
  }).filter(Boolean).join('\n');
}
const IN_DRAWING = 'a style block in an old drawing';
const sheetOf = (page, rel, seen = []) => { const b = rel && !seen.includes(rel) && page.src.get(rel); return b ? sheetText(page, isUtf8(b) ? b.toString('utf8').replace(/^\ufeff/, '') : null, posix.dirname(rel), [...seen, rel], rel, rel) : ''; };
// The styles of a page, for telling two pages apart: with the sheets that are left out.
const look = page => styles(page) + [...page.left.values()].map(x => '\0' + x[1]).join('');
function sheetText(page, text, dir, seen, name, key) {
  const whole = text === null ? null : mend(text); if (whole === null) { page.left.set(key, [name, text]); return ''; }
  const parts = [], t = whole.replace(/\u0001/g, '').replace(/@import\s*(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?([^;]*);?/gi, (m, q, u, when) => {
    let s = remote(u) ? m : sheetOf(page, local(u, dir), seen); if (!s || s === m) return s;
    // "layer(a) supports(b) screen": the import's own conditions, as blocks round it.
    const w = when.trim().match(/^(layer(?:\(([^)]*)\))?(?![\w-]))?\s*(?:supports\(((?:[^()]|\([^()]*\))*)\))?\s*([\s\S]*)$/i);
    if (w[4]) s = `@media ${w[4]}{${s}}`; if (w[3]) s = `@supports (${w[3]}){${s}}`; if (w[1]) s = `@layer ${w[2] || ''}{${s}}`;
    return `\u0001${parts.push(s) - 1}\u0001`;
  });
  return css(t, u => { const r = local(u, dir); return r ? url(r, u) : 'data:,'; }).replace(/\u0001(\d+)\u0001/g, (m, i) => parts[i]);
}
const scripts = page => [...walk(page.root)].filter(e => e.name === 'script').map(e => e.attrs.src ? (r => { const b = r && page.src.get(r); return b ? hash(b) : val(e, 'src'); })(local(val(e, 'src'), page.base)) : page.html.slice(e.openEnd, e.closeStart).trim()).join('\n');
// The house page tokens (pages/E-reference.html), renamed so they never meet the page's own.
function tokens() {
  const t = fs.readFileSync(path.join(__dirname, 'pages', 'E-reference.html'), 'utf8'), of = k => t.match(new RegExp(`@theme ${k} \\{([^}]*)\\}`))[1].replace(/--/g, '--dgcmp-').trim();
  return `:root{${of('light')}}\n:root[data-dgcmp-theme="dark"]{${of('dark')}}`;
}
const json = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, c => '\\u' + c.charCodeAt(0).toString(16));

// The place after the doctype, past any comments before it; 0 when there is none.
function afterDoctype(s) {
  let i = 0;
  for (;;) { while (/[\t\n\f\r ]/.test(s[i] || '')) i++; if (!s.startsWith('<!--', i)) break; const e = commentEnd(s, i); if (e < 0) return 0; i = e; }   // any other space is text, and opens the body
  const m = /^<!doctype[^>]*>/i.exec(s.slice(i, i + 1000)); return m ? i + m[0].length : 0;
}
// A drawing's own tag without what names its file or an exporter makes up: it may hide, size, style or name the picture.
function tagOf(page, e) {
  const own = Object.entries(e.attrs).filter(([n, a]) => !/^(src|srcset|data|id|aria-labelledby|data-diagrams-version|data-dgcmp.*|viewbox|xmlns.*)$/.test(n) && !(n.startsWith('data-') && ASSET.test(a.value))).map(([n, a]) => `${n}=${a.value}`).sort();
  const said = e.name === 'svg' ? e.kids.filter(k => k.name === 'title' || k.name === 'desc').map(k => textOf(page, k).replace(/\bUpdated \d{4}-\d\d-\d\d\b/g, 'Updated')) : [];
  return [e.name, ...own, ...said].join(' ').replace(/[\[\]]/g, '|');
}
// The whole page but its drawings, each by its number, and what a rebuild alone changes: equal means nothing at all is different.
function whole(page, number) {
  const cuts = page.units.flatMap((u, i) => [...new Set(u.pics.map(p => p.el))].map((e, k) => [e.start, e.end - e.start, `[drawing ${number(i)} ${k} ${tagOf(page, e)}]`]));
  for (const e of walk(page.root)) if (cls(e).includes('dg-version') || (e.name === 'meta' && /^generator$/i.test(val(e, 'name') || ''))) cuts.push([e.start, e.end - e.start, '']);
  const loose = s => s.replace(/\s+/g, ' ').replace(/ ?(\[drawing [^\]]*\]) ?/g, '$1').replace(/> </g, '><').trim();
  return splice(page.html, cuts).split(/(<pre\b[\s\S]*?<\/pre>)/i).map((s, i) => i % 2 ? s : loose(s)).join('');
}
// What is on the page but is neither a drawing nor text this compares, by the name of its element.
function skipped(page) {
  const out = [], own = new Set(page.units.flatMap(u => u.pics.map(p => p.el)));
  const file = v => { const r = local(v, page.base), b = r && page.src.get(r); return b ? hash(b) : ''; };
  const say = e => e.name + Object.entries(e.attrs).filter(([n]) => n !== 'id' && n !== 'alt').map(([n, a]) => ` ${n}=${a.value}${file(a.value)}`).sort().join('') + '>' + e.kids.map(k => k.text ? page.html.slice(k.start, k.end).trim() : say(k)).join('');
  const go = e => { for (const k of e.kids) {
    if (k.text || own.has(k) || /^(script|style|template|noscript|head|link|meta|base)$/.test(k.name) || cls(k).some(c => c === 'dg-theme' || c === 'dg-version')) continue;
    if (SKIP.has(k.name) || k.name === 'img') { out.push([k.name, say(k)]); continue; }
    if (k.attrs.style && /url\(|image-set/i.test(k.attrs.style.value)) out.push(['background', k.attrs.style.value]);
    go(k);
  } };
  go(page.root); return out;
}
const NAMES = { img: 'a small picture', svg: 'an inline picture with no words', background: 'a background', button: 'a button', select: 'a menu', textarea: 'a field', input: 'a field', iframe: 'an embedded page', object: 'an embedded file', embed: 'an embedded file', video: 'a video', audio: 'a sound', canvas: 'a canvas', math: 'a formula' };

function build(A, B, r, title, pack) {
  const { files, edits, away, lost, frames } = assets(B), put = new Map(), before = [...files.keys()].some(f => f.startsWith('before/')) ? 'before/old-page/' : 'before/';
  // From the folder the new page's refs start from, back to the page.
  const out = B.base ? '../'.repeat(B.base.split('/').length) : '';
  const old = (ref, dir = A.base) => {
    const rel = local(ref, dir), b = rel && A.src.get(rel);
    if (!b) return null;
    if (files.has(rel) && files.get(rel).equals(b)) return out + url(rel, ref);
    put.set(before + rel, b); return out + url(before + rel, ref);
  };
  const attr = (el, s) => edits.push([el.start + 1 + el.tag.length, 0, s, 2]);
  // A <span>, because a <div> would end the paragraph it is in.
  const wrap = (x, s, name = 'dgcmp-run') => { if (x.nodes.length === 1 && !x.nodes[0].text) return attr(x.nodes[0], s); edits.push([x.start, 0, `<span class="${name}"${s}>`, 2]); edits.push([x.end, 0, '</span>', 0]); };
  const holds = [], hold = (n, part, html) => holds.push(`<template data-dgcmp-old="${n}" data-dgcmp-part="${part}">${html}</template>`);
  const mark = (block, idx) => spans(block, idx).forEach(([, s, e]) => { edits.push([s, 0, '<ins class="dgcmp-w">', 3]); edits.push([e, 0, '</ins>', -1]); });
  const slot = (n, part, p) => edits.push([p.at, 0, `<${p.tag} class="dgcmp-gone" data-dgcmp="${n}" data-dgcmp-part="${part}" hidden></${p.tag}>`, 1]);
  const dels = (block, idx) => { const m = new Map(); spans(block, idx).forEach(([node, s, e]) => m.set(node, [...(m.get(node) || []), [s, e]])); return m; };
  // All old markup goes through here, so every old drawing gets the same care, wherever it stands.
  const pics = A.units.flatMap(u => u.pics.filter(p => !p.second).map(p => [p.el, '']));
  const was = styles(A), names = new Set([...was.matchAll(/#((?:[\w-]|[^\x00-\x7f]|\\[0-9a-f]{1,6}\s?|\\[^\n])+)/gi)].map(m => ident(m[1]))), anyId = /\[\s*id\b/i.test(was), ids = new Set(), now = styles(B), same = look(A) === look(B), own = framesIn(was);
  const says = id => { if (!anyId && !names.has(id)) return false; ids.add(id); return true; };
  const oldHtml = (nodes, prefix, o = {}) => clean(A.html, nodes, { prefix, src: old, says, moves: same ? null : s => moves(s, own), style: ownStyle, marks: o.marks, attrs: new Map([...pics, ...(o.attrs || [])]) });
  const oldBlock = (b, idx, prefix) => { const h = oldHtml(b.nodes, prefix, { marks: dels(b, idx) }); return b.el ? h : `<span class="dgcmp-run">${h}</span>`; };
  // A stylesheet inside an old drawing would reach the whole page: it stays with the old drawings.
  const ownStyle = t => rescope(t, '[data-dgcmp-was]') ?? (A.left.set(IN_DRAWING, [IN_DRAWING, t]), '');
  const every = b => b.words.map((_, i) => i);
  for (const c of r.changes) {
    const n = c.n, prefix = `dgcmp-${n}-`;
    if (c.kind === 'drawing') {
      if (c.b) { wrap(c.b, ` data-dgcmp="${n}" data-dgcmp-part="0"`, 'dgcmp-run dgcmp-pair'); c.b.pics.forEach((p, i) => p.second || attr(p.el, ` data-dgcmp-pic="${i}"`)); } else slot(n, 0, c.place);
      if (c.a) { const h = oldHtml(c.a.nodes, prefix, { attrs: c.a.pics.map((p, i) => [p.el, p.second ? '' : ` data-dgcmp-pic="${i}"`]).filter(x => x[1]) }); hold(n, 0, c.a.nodes.length > 1 || c.a.nodes[0].text ? `<span class="dgcmp-run dgcmp-pair">${h}</span>` : h); }
    } else c.slots.forEach((s, k) => {
      if (s.b) { wrap(s.b, ` data-dgcmp="${n}" data-dgcmp-part="${k}"`); if (s.a) { mark(s.b, s.fresh); hold(n, k, oldBlock(s.a, s.gone, prefix)); } return; }
      slot(n, k, s.place);
      // Items that have no list of their own to go back to: neighbours from one list or table share one again, of the same kind.
      const W = { li: a => [`<${/^(ol|menu)$/.test(a.parent.name) ? a.parent.name : 'ul'}>`, `</${/^(ol|menu)$/.test(a.parent.name) ? a.parent.name : 'ul'}>`], tr: () => ['<table>', '</table>'], td: () => ['<table><tr>', '</tr></table>'], dd: () => ['<dl>', '</dl>'] };
      const runs = s.all.reduce((r, a) => { const l = r.at(-1); if (l && l[0].parent === a.parent && l[0].slot === a.slot) l.push(a); else r.push([a]); return r; }, []);
      hold(n, k, runs.map(l => { const h = l.map(a => oldBlock(a, every(a), prefix)).join(''), w = s.place.tag === 'span' && W[l[0].slot] && W[l[0].slot](l[0]); return w ? w[0] + h + w[1] : h; }).join(''));
    });
  }
  // Each picture's outlines with the viewBox they are fractions of: a page's own script may crop the drawing later.
  const withBox = (u, m) => m.map((boxes, i) => ({ boxes, vb: u.pics[i].pic ? u.pics[i].pic.viewBox : null }));
  // Nothing on this page may load from anywhere but its own folder, whatever way a page found to spell it. Right after the doctype, so no tag of the page's comes before it, wherever it opens its head.
  // A packed page is made for claude.ai, whose own parts (its downloads) come from its own hosts: scripts and calls to those, and to no other, may pass.
  const claude = 'https://claude.ai https://*.claude.ai https://*.claudeusercontent.com https://*.anthropic.com', all = "'self' file: data: blob: 'unsafe-inline' 'unsafe-eval'";
  // The page is written as UTF-8, whatever the new page said it was.
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src ${all}; object-src 'none'; frame-src 'none'${pack ? `; script-src ${all} ${claude}; connect-src ${all} ${claude}` : ''}"><meta charset="utf-8">`;
  edits.push([afterDoctype(B.html), 0, policy, -9]);
  // The old page's own styles, for its old figures only: all of them when they are not the new page's, else the rules that name an id of theirs.
  const scoped = same && !ids.size ? '' : (rescope(css(was, u => old(u, '') ?? 'data:,'), '[data-dgcmp-was]', { ids, only: same, taken: now }) ?? (A.left.set('all', ['the old page\u2019s styles', was]), '')).replace(MARKUP, '\\3c ');
  const left = [...new Set([...A.left.values()].map(x => x[0]))];
  if (left.length && holds.length) r.warnings.push(`Not used in Before, because a quote, bracket or url in it is broken or it is not saved as UTF-8: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}.`);
  const data = {
    counts: { drawings: r.changes.filter(c => c.kind === 'drawing').length, texts: r.changes.filter(c => c.kind === 'text').length, unread: r.unseen, exact: r.exact }, notes: r.warnings, files: '\u0000files',
    changes: r.changes.map(c => ({ n: c.n, kind: c.kind, how: c.how, cls: c.cls, name: c.name, line: c.line, note: c.note, source: c.source, all: c.whole ? [] : c.items.map(i => i.text), marks: c.marks ? { before: withBox(c.a, c.marks.before), after: withBox(c.b, c.marks.after) } : undefined })),
  };
  const read = f => fs.readFileSync(path.join(__dirname, 'pages', f), 'utf8');
  const root = B.root, head = [...walk(root)].find(e => e.name === 'title' && !e.svg), body = [...walk(root)].find(e => e.name === 'body');
  const name = title || `What changed: ${head ? textOf({ html: B.html }, head) || decode(B.html.slice(head.openEnd, head.closeStart)).trim() || 'this page' : 'this page'}`;
  if (head) edits.push([head.openEnd, head.closeStart - head.openEnd, esc(name)]);
  const tail = `\n<!-- compared with diagrams ${esc(VERSION)} -->\n${head ? '' : `<title>${esc(name)}</title>\n`}<style>${tokens()}\n${read('_compare.css')}</style>\n${scoped ? `<style>${scoped}</style>\n` : ''}${holds.join('\n')}
<script type="application/json" id="dgcmp-data">${json(data)}</script>\n<script>(() => {\n${read('_compare.js')}\n})();</script>\n`;
  edits.push([body && body.closeStart > body.openEnd ? body.closeStart : B.html.length, 0, tail, 9]);
  return { html: splice(B.html, edits), files, before: put, away, lost, frames, base: B.base, policy: policy.length };
}

/* ------------------------------------------------------------ --pack: the pictures in a few .json files */
const PACK = 12 << 20, MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
// Moves every picture the page shows or offers into pack/*.json (new and old, light and dark apart, so what is on show loads
// first), with each embedded font once in pack/shared.json, and the refs to them into data-dgcmp-* for pages/_pack.js to fill in.
// A picture a stylesheet names stays a file: CSS cannot be handed one from a pack.
function packed(built) {
  const all = new Map([...built.files, ...built.before]), root = parse(built.html), edits = [], css = new Set();
  const inCss = (t, dir) => { for (const m of t.matchAll(/url\(\s*["']?([^"')]+)/gi)) { const f = local(m[1].trim(), dir); if (f) css.add(f); } };
  for (const e of walk(root)) { if (e.name === 'style') inCss(built.html.slice(e.openEnd, e.closeStart), built.base); if (e.attrs.style) inCss(val(e, 'style'), built.base); }
  for (const [f, b] of all) if (/\.css$/i.test(f)) inCss(b.toString('utf8'), posix.dirname(f));
  const take = [...all].filter(([f, b]) => MIME[(f.match(/\.(\w+)$/) || [])[1]?.toLowerCase()] && !css.has(f) && b.length * 1.4 < PACK), names = new Set(take.map(x => x[0]));
  if (!names.size) return;
  const dir = [...all.keys()].some(f => f.startsWith('pack/')) ? 'pack-dgcmp/' : 'pack/';   // the page may have a pack/ of its own
  for (const e of walk(root)) for (const [n, a] of Object.entries(e.attrs)) {
    if (/srcset$/.test(n) ? srcset(a.value).some(([u]) => names.has(local(u, built.base))) : /^(src|href|xlink:href|poster)$/.test(n) && names.has(local(a.value, built.base))) edits.push(/srcset$/.test(n) ? [a.start, a.end - a.start, `data-dgcmp-${n}="${esc(srcset(a.value).map(x => x.join(' ').trim()).join(', '))}"`] : [a.start, a.name.length, 'data-dgcmp-' + n.replace(':', '-')]);
  }
  const shared = [], at = new Map(), font = s => { if (!at.has(s)) { at.set(s, shared.length); shared.push(s); } return at.get(s); };
  const packs = new Map();
  for (const [f, b] of take.sort((x, y) => x[0] < y[0] ? -1 : 1)) {
    const type = MIME[f.match(/\.(\w+)$/)[1].toLowerCase()], group = `${built.before.has(f) ? 'old' : 'new'}-${/[-_.]dark\.\w+$/i.test(f) ? 'dark' : 'light'}`;
    // An SVG as pieces: text, or the number of a long data: URL kept once for all.
    const text = type === MIME.svg ? b.toString('utf8') : '', item = text && Buffer.from(text).equals(b) ? { t: type, s: text.split(/(data:(?:font|application)\/[^)"'\s]{2000,})/).map((s, i) => i % 2 ? font(s) : s) } : { t: type, b: b.toString('base64') };
    const size = JSON.stringify(item).length + f.length + 8, l = packs.get(group) || [], last = l.at(-1);
    if (last && last.size + size < PACK) { last.files[f] = item; last.size += size; } else l.push({ files: { [f]: item }, size });
    packs.set(group, l);
  }
  const out = new Map(), list = {};
  // The fonts, in as many files as they need.
  const parts = shared.reduce((p, s) => { const l = p.at(-1); if (l && l.size + s.length < PACK) { l.list.push(s); l.size += s.length; } else p.push({ list: [s], size: s.length }); return p; }, []);
  parts.forEach((p, i) => out.set(`${dir}shared${i ? '-' + (i + 1) : ''}.json`, Buffer.from(JSON.stringify(p.list))));
  const fonts = [...out.keys()];
  for (const [g, l] of packs) l.forEach((p, i) => { const f = `${dir}${g}${i ? '-' + (i + 1) : ''}.json`; out.set(f, Buffer.from(JSON.stringify(p.files))); list[f] = Object.keys(p.files); });
  names.forEach(f => { built.files.delete(f); built.before.delete(f); });
  out.forEach((b, f) => built.files.set(f, b));
  const glue = `<script>(() => {\nconst PACKS = ${json({ base: built.base, fonts, packs: list })};\n${fs.readFileSync(path.join(__dirname, 'pages', '_pack.js'), 'utf8')}\n})();</script>`;
  edits.push([afterDoctype(built.html) + built.policy, 0, glue, -8]);
  built.html = splice(built.html, edits); built.packs = [...out].map(([f, b]) => ({ file: f, bytes: b.length }));
}

/* ------------------------------------------------------------ the command */
function guard(out, pages) {
  const dir = path.resolve(out), index = path.join(dir, 'index.html');
  for (const p of pages) if (!isRev(p) && fs.existsSync(dir) && fs.realpathSync(path.dirname(path.resolve(p))) === fs.realpathSync(dir)) throw new Stop(`--out ${out} is the folder ${p} is in; give a folder of its own`, 2);
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw new Stop(`--out ${out} is a file`, 2);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) {
    if (!fs.existsSync(index) || !fs.readFileSync(index, 'utf8').includes('id="dgcmp-data"')) throw new Stop(`--out ${out} is not empty and compare.js did not write it; give an empty folder`, 2);
    // Take out what the last run wrote, and only that: a picture that left the page must not be published with it.
    let files = []; try { files = JSON.parse(fs.readFileSync(index, 'utf8').match(/id="dgcmp-data">([^<]*)</)[1]).files; } catch (e) { /* none named */ }
    if (!Array.isArray(files)) throw new Stop(`--out ${out} was written by another version of compare.js; give an empty folder`, 2);
    for (const f of files) { if (typeof f !== 'string' || f !== posix.normalize(f) || !local(url(f))) continue; const real = path.join(dir, f); try { if (fs.realpathSync(path.dirname(real)).startsWith(fs.realpathSync(dir))) fs.rmSync(real, { force: true }); for (let d = path.dirname(real); d !== dir && d.startsWith(dir) && !fs.readdirSync(d).length; d = path.dirname(d)) fs.rmdirSync(d); } catch (e) { /* gone already */ } }
  }
  return dir;
}

const CODE_CHANGED = 'The page\u2019s own scripts or data changed. Words and drawings they write are not compared.';
async function compare(oldArg, newArg, { modelsOld = [], modelsNew = [], notes = {}, title, pack = false } = {}) {
  const A = openPage(oldArg), B = openPage(newArg);
  const r = await diffPages(A, B, finder(A, modelsOld), finder(B, modelsNew), notes);
  r.warnings = [];
  if (scripts(A) !== scripts(B)) r.warnings.push(CODE_CHANGED);
    if (r.relinked.length) r.warnings.push(`Same words, but a link goes somewhere else now, in: ${r.relinked.slice(0, 5).map(s => `\u201c${s}\u201d`).join(', ')}${r.relinked.length > 5 ? ` and ${r.relinked.length - 5} more` : ''}.`);
  if (r.realt.length) r.warnings.push(`Same picture, but the words read out for it (alt) changed: ${r.realt.slice(0, 5).join(', ')}${r.realt.length > 5 ? ` and ${r.realt.length - 5} more` : ''}.`);
  // Any other file both pages use that is not the same: a background, an icon, a file to download. Not the other formats of a drawing.
  const aa = assets(A), ab = assets(B), fa = aa.files, fb = ab.files, stem = f => f.replace(/([-_.]dark)?\.\w+$/i, ''), drawn = new Set(r.drawn.filter(p => p.rel).map(p => stem(p.rel))), print = b => (isUtf8(b) && /<svg\b/i.test(b.toString('latin1', 0, 4096)) && (D.picture(b.toString('utf8')) || {}).print) || (png(b) || {}).print || hash(b);
  // styles() has only the sheets that are on when the page opens.
  if (look(A) !== look(B) || [...fb].some(([f, b]) => /\.css$/i.test(f) && fa.has(f) && !fa.get(f).equals(b))) r.warnings.push('The page\u2019s styles changed. How the rest of the page looks is not compared.');
  // A script the page's own script loads.
  if (scripts(A) === scripts(B) && [...fb].some(([f, b]) => /\.(m?js|wasm)$/i.test(f) && fa.has(f) && !fa.get(f).equals(b))) r.warnings.push(CODE_CHANGED);
  const other = [...fb].filter(([f, b]) => fa.has(f) && !drawn.has(stem(f)) && !/\.(css|m?js|wasm)$/i.test(f) && !fa.get(f).equals(b) && print(fa.get(f)) !== print(b)).map(x => x[0]);
  if (other.length) r.warnings.push(`Changed, but not a drawing on the page: ${other.slice(0, 8).join(', ')}${other.length > 8 ? ` and ${other.length - 8} more` : ''}.`);
  const count = l => l.reduce((m, [n, s]) => m.set(n + '\0' + s, (m.get(n + '\0' + s) || 0) + 1), new Map()), ca = count(skipped(A)), cb = count(skipped(B));
  const odd = [...new Set([...ca.keys(), ...cb.keys()].filter(k => ca.get(k) !== cb.get(k)).map(k => NAMES[k.split('\0')[0]] || 'something else'))];
  if (odd.length) r.warnings.push(`Not compared, but not the same: ${D.list(odd)}.`);
  const order = r.pairs.map(p => p[1]); if (order.some((j, i) => i && j < order[i - 1])) r.warnings.push('Some drawings are in another order now.');
  const from = new Map(r.pairs.map(([i, j]) => [j, i])), exact = !r.changes.length && !r.unseen && whole(A, i => i) === whole(B, j => from.get(j));
  if (!r.changes.length && !r.unseen && !exact && !r.warnings.length) r.warnings.push('Something else in the page\u2019s markup changed. It is not compared.');
  const apart = [...fa.keys()].filter(f => ab.missing.has(f)).concat([...fb.keys()].filter(f => aa.missing.has(f)));
  if (apart.length) r.warnings.push(`There for one version only, though both name it: ${apart.slice(0, 5).join(', ')}${apart.length > 5 ? ` and ${apart.length - 5} more` : ''}.`);
  r.exact = exact && !r.warnings.length;
  const built = build(A, B, r, title, pack);
  r.unread.forEach(u => r.warnings.push(`A picture on the ${u.side} page could not be read (${u.ref}): ${u.why}.`));
  if (built.away.length) r.warnings.push(`Not loaded, because this page makes no network requests: ${built.away.join(', ')}.`);
  const some = l => l.slice(0, 5).join(', ') + (l.length > 5 ? ` and ${l.length - 5} more` : ''), lost = built.lost.filter(x => !r.unread.some(u => u.ref === x));
  if (lost.length) r.warnings.push(`${D.count(lost.length, 'file')} the new page names could not be read, so ${lost.length > 1 ? 'they are' : 'it is'} missing here too: ${some(lost)}.`);
  if (built.frames.length) r.warnings.push(`Not shown, because a page inside this one could load from the network: ${some(built.frames)}.`);
  r.unusedNotes.forEach(k => r.warnings.push(`The note for "${k}" matches no changed drawing.`));
  if ([...walk(B.root)].some(e => e.name === 'meta' && /^content-security-policy$/i.test(val(e, 'http-equiv') || ''))) r.warnings.push('The new page has its own content security policy, which may stop the switches from working.');
  const C = r.changes, dr = C.filter(c => c.kind === 'drawing');
  if (pack) packed(built);
  built.html = built.html.replace('"\\u0000files"', () => json([...built.files.keys(), ...built.before.keys()].filter(f => f.toLowerCase() !== 'index.html')));
  return { built, r, summary: {
    changed: C.length > 0, identical: r.exact, drawings: { compared: r.compared - r.unseen, unread: r.unseen, changed: dr.filter(c => c.how === 'changed').length, added: r.added, removed: r.removed },
    text: { changed: r.blocks.reworded + r.blocks.added + r.blocks.removed, ...r.blocks },
    noSource: dr.filter(c => c.bad).map(c => ({ name: c.name, image: c.b.name || c.b.ids[0] || '', from: c.from, reasons: c.bad.map(({ side, theme, why, stale }) => ({ side, theme, why, stale })) })),
    changes: C.map(c => ({ kind: c.kind, how: c.how, class: c.cls, name: c.name, id: c.kind === 'drawing' ? (c.b || c.a).ids[0] || '' : '', image: c.kind === 'drawing' ? (c.b || c.a).name : '', note: c.note, line: c.line, all: c.items.map(i => i.text) })), warnings: r.warnings, packs: built.packs,
  } };
}

async function main() {
  const argv = process.argv.slice(2), one = { out: null, notes: null, title: null }, many = { 'models-old': [], 'models-new': [] }, pages = [];
  let asJson = false, pack = false;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (!k) pages.push(argv[i]);
    else if (k === 'json') asJson = true;
    else if (k === 'pack') pack = true;
    else if ((k in one || k in many) && argv[i + 1] !== undefined) { if (k in one) one[k] = argv[++i]; else many[k].push(argv[++i]); }
    else throw new Stop(k in one || k in many ? `--${k} needs a value` : `no option --${k}`, 2);
  }
  if (pages.length !== 2 || !one.out) throw new Stop('usage: node compare.js OLD NEW --out DIR [--models-old DIR ...] [--models-new DIR ...] [--notes notes.json] [--title "..."] [--json] [--pack]\n       OLD and NEW are HTML files, or REV:path/to/page.html (--help says more)', 2);
  let notes = {};
  if (one.notes) {
    try { notes = JSON.parse(fs.readFileSync(one.notes, 'utf8')); } catch (e) { throw new Stop(`${one.notes}: ${e.message}`, 2); }
    if (!notes || typeof notes !== 'object' || Array.isArray(notes) || Object.values(notes).some(v => typeof v !== 'string')) throw new Stop(`${one.notes}: must be {"drawing id or image name": "one line"}`, 2);
  }
  const { built, summary: s } = await compare(pages[0], pages[1], { modelsOld: many['models-old'], modelsNew: many['models-new'], notes, title: one.title, pack });
  const dir = guard(one.out, pages), write = (rel, b) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); };
  for (const [rel, b] of built.files) if (posix.normalize(rel).toLowerCase() !== 'index.html') write(rel, b);
  for (const [rel, b] of built.before) write(rel, b);
  write('index.html', built.html);
  s.out = path.join(one.out, 'index.html');
  if (asJson) return console.log(JSON.stringify(s, null, 1));
  const d = s.drawings, t = s.text;
  if (!s.changed) console.log(d.unread ? `No change found, but ${D.count(d.unread, 'drawing').toLowerCase()} could not be read.` : s.identical ? 'Nothing changed: no drawing and no wording is different.' : 'No drawing and no wording changed, but something else did (see the notes).');
  console.log(`Drawings: ${d.compared} compared, ${d.changed} changed, ${d.added} added, ${d.removed} removed${d.unread ? `, ${d.unread} not read` : ''}`);
  console.log(`Text blocks: ${t.changed} changed (${t.reworded} reworded, ${t.added} added, ${t.removed} removed)`);
  s.changes.filter(c => c.kind === 'drawing').forEach(c => console.log(`  ${c.name}: ${c.line}`));
  console.log(`No usable source: ${s.noSource.length || 'none'}`);
  s.noSource.forEach(x => console.log(`  ${x.name}${x.image ? ` (${x.image})` : ''}: ${x.reasons.map(y => `${y.side}${y.theme ? ` (${y.theme})` : ''}, ${y.why}`).join('; ')}`));
  s.warnings.forEach(w => console.log('note: ' + w));
  if (s.packs) console.log(`Packed: ${s.packs.length} files, ${(s.packs.reduce((n, p) => n + p.bytes, 0) / 1048576).toFixed(1)} MB. Open it over http or on claude.ai, not from disk.`);
  console.log(s.out);
}

if (require.main === module) main().catch(e => { console.error(e instanceof Stop ? e.message : e.stack || e); process.exit(e.code === 2 ? 2 : 1); });
module.exports = { compare, diffPages, openPage, finder, drawingsOf, blocksOf, local };
