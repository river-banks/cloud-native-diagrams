/* Runs last on a page compare.js wrote, after the page's own scripts: puts each old drawing and paragraph beside its
   new one, hidden, and wires the Before / After switches, the outlines and the bar. Everything it needs is in the page:
   #dgcmp-data (what changed), <template data-dgcmp-old> (the old markup, cleaned by markup.js) and data-dgcmp="n"
   on what is new. Words from either page are only ever set as text. It hears the `dg-theme` event of _toggle.js, and watches data-theme and class for pages with
   a toggle of their own. */
const DATA = JSON.parse(document.getElementById('dgcmp-data').textContent), ROOT = document.documentElement;
const KIND = { parts: 'Boxes or arrows', words: 'Wording only', look: 'Layout or look only', labels: 'Labels, no source', picture: 'Picture, no source' };
const SIGN = { added: 'Added', removed: 'Removed', changed: 'Reworded or changed' };
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (cls, text, on) => { const b = make('button', cls, text); b.type = 'button'; b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); on(); }); return b; };   // it may sit inside a link
const hide = (e, off) => e && e.toggleAttribute('data-dgcmp-hide', off);
const seen = c => c.side === 'after' ? c.slots[0].a : c.slots[0].b;   // the version on show
const what = c => `${c.kind === 'drawing' ? 'Drawing' : 'Text'} ${c.how}${c.kind === 'drawing' && c.how === 'changed' ? ': ' + KIND[c.cls].toLowerCase() : ''}`;

// The Before / After pair: on(side) when pressed, set(side) to show which is on (null: neither).
function flip(label, on) {
  const e = make('span', 'dgcmp-sw'), bs = ['before', 'after'].map(side => { const b = button('', side === 'before' ? 'Before' : 'After', () => on(side)); b.dataset.side = side; return b; });
  e.setAttribute('role', 'group'); e.setAttribute('aria-label', label); e.append(...bs);
  return { el: e, set: side => bs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.side === side))) };
}

/* ---------------- one change: its parts on the new page (a) and on the old one (b) */
const changes = DATA.changes.map(c => {
  c.slots = [...document.querySelectorAll(`[data-dgcmp="${c.n}"]`)].map(a => {
    const t = document.querySelector(`template[data-dgcmp-old="${c.n}"][data-dgcmp-part="${a.dataset.dgcmpPart}"]`);
    let b = null;
    if (t) {
      const f = document.importNode(t.content, true), kids = [...f.children];
      if (c.how === 'removed' && c.kind === 'text') { b = make(a.localName, 'dgcmp-was'); const same = kids.length === 1 && kids[0].localName === a.localName && a.localName !== 'span'; if (same) b = kids[0]; else b.append(f); }
      else b = kids[0] || make('div', 'dgcmp-ghost');
      b.setAttribute('data-dgcmp-was', '');
    } else if (c.how === 'added') {
      b = make(/^(li|tr|td|th|dt|dd)$/.test(a.localName) ? a.localName : c.kind === 'drawing' ? 'div' : 'span');
      if (c.kind === 'drawing') b.className = 'dgcmp-ghost'; else b.className = 'dgcmp-gone', b.style.display = /^(li|tr|td|th|dt|dd)$/.test(a.localName) ? '' : 'block';
    }
    if (c.how === 'removed') { a.hidden = false; if (c.kind === 'drawing') a.className = 'dgcmp-gone dgcmp-ghost'; }
    return { a, b };
  });
  c.side = 'after';
  return c;
}).filter(c => c.slots.length);
const lost = DATA.changes.length - changes.length;

function drawing(c) {
  const s = c.slots[0], head = make('div', 'dgcmp-ui dgcmp-head'), row = make('div', 'dgcmp-row');
  // Something that cannot hold the head (an image, a link, a row of items) gets a block of its own round it.
  const holder = e => { if (e.classList.contains('dgcmp-ghost')) return e; const d = getComputedStyle(e).display; if (!/^(img|svg|picture|object|embed|a|button|p|span)$/i.test(e.localName) && /^(block|flow-root|list-item)$/.test(d)) return e; const h = make('div', 'dgcmp-hold'); e.replaceWith(h); h.append(e); return h; };
  s.a.after(s.b); s.a = holder(s.a); s.b = holder(s.b); s.a.after(s.b);
  c.sw = flip(`${c.name}: which version to show`, side => show(c, side, true));
  row.append(c.sw.el, make('b', '', c.how === 'changed' ? KIND[c.cls] : c.how === 'added' ? 'New drawing' : 'Drawing removed'));
  c.key = make('span', 'dgcmp-key'); row.append(c.key);
  head.append(row);
  if (c.note) head.append(make('p', 'dgcmp-note', c.note));
  if (c.line) head.append(make('p', 'dgcmp-what', c.line));
  if (c.source) head.append(make('p', 'dgcmp-src', c.source));
  if (c.all.length) {
    const d = make('details'), u = make('ul'), sum = make('summary', '', `Show all ${c.all.length} change${c.all.length > 1 ? 's' : ''}`);
    c.all.forEach(t => u.append(make('li', '', t))); d.append(sum, u); d.addEventListener('toggle', () => level(c)); head.append(d);
  }
  c.head = head;
  // The outlines: a layer over each picture, placed by fractions of the picture, so any size and either theme fits.
  c.layers = [];
  for (const side of ['before', 'after']) (c.marks && c.marks[side] || []).forEach(({ boxes, vb }, i) => {
    const pic = (side === 'after' ? s.a : s.b).querySelector(`[data-dgcmp-pic="${i}"]`) || null;
    if (!pic || !boxes.length) return;
    const at = pic.parentElement.localName === 'picture' ? pic.parentElement : pic, layer = make('div', 'dgcmp-boxes'), full = layer.appendChild(make('div'));
    layer.setAttribute('aria-hidden', 'true');
    boxes.forEach(({ kind, r, gap }) => {
      const b = make('i', `dgcmp-k-${kind}`), line = b.appendChild(make('b'));
      // The line stops where a status tag sits on the box's top edge, so the tag's word stays clear.
      if (gap) { const [p, s] = [`calc(${gap[0] * 100}% - 4px)`, `calc(${gap[1] * 100}% + 4px)`]; line.style.clipPath = `polygon(0 0, ${p} 0, ${p} 12px, ${s} 12px, ${s} 0, 100% 0, 100% 100%, 0 100%)`; }
      [b.style.left, b.style.top, b.style.width, b.style.height] = r.map(v => v * 100 + '%'); full.append(b); });
    at.after(layer);
    if (getComputedStyle(layer.parentElement).position === 'static') layer.parentElement.style.position = 'relative';
    c.layers.push({ side, pic, layer, vb, kinds: [...new Set(boxes.map(b => b.kind))] });
  });
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => fit(c)); c.layers.forEach(l => ro.observe(l.pic)); }
  c.layers.forEach(l => l.pic.localName === 'svg' && new MutationObserver(() => fit(c)).observe(l.pic, { attributes: true, attributeFilter: ['viewBox', 'style', 'width', 'height'] }));
  [s.a, s.b].forEach(e => e.querySelectorAll('img').forEach(i => i.addEventListener('load', () => { level(c); fit(c); })));
}
// Puts each layer over the drawn part of its picture (an SVG keeps its shape inside a box of another shape).
function fit(c) {
  c.layers.forEach(({ pic, layer, vb: was }) => {
    const r = pic.getBoundingClientRect(), p = layer.parentElement, pr = p.getBoundingClientRect(), k = p.offsetWidth ? pr.width / p.offsetWidth : 1;
    layer.style.visibility = r.width && r.height ? '' : 'hidden';
    if (!r.width || !r.height) { layer.style.width = layer.style.height = '0px'; return; }
    const cs = getComputedStyle(pic), n = v => parseFloat(v) || 0;
    let x = (r.left - pr.left) / k - p.clientLeft + p.scrollLeft + n(cs.paddingLeft) + n(cs.borderLeftWidth), y = (r.top - pr.top) / k - p.clientTop + p.scrollTop + n(cs.paddingTop) + n(cs.borderTopWidth);
    let w = r.width / k - n(cs.paddingLeft) - n(cs.paddingRight) - n(cs.borderLeftWidth) - n(cs.borderRightWidth), h = r.height / k - n(cs.paddingTop) - n(cs.paddingBottom) - n(cs.borderTopWidth) - n(cs.borderBottomWidth);
    const vb = pic.viewBox && pic.viewBox.baseVal, ratio = vb && vb.width ? vb.width / vb.height : pic.naturalWidth && pic.naturalHeight ? pic.naturalWidth / pic.naturalHeight : 0;
    if (ratio && Math.abs(w / h / ratio - 1) > .005) { if (w / h > ratio) { x += (w - h * ratio) / 2; w = h * ratio; } else { y += (h - w / ratio) / 2; h = w / ratio; } }
    // A drawing the page's script has cropped or zoomed (a changed viewBox): the layer still covers the whole drawing, cut to what shows.
    const cropped = was && vb && vb.width && [vb.x, vb.y, vb.width, vb.height].some((v, i) => Math.abs(v - was[i]) > .5), s = cropped ? w / vb.width : 0;
    layer.style.overflow = cropped ? 'hidden' : '';
    layer.firstChild.style.cssText = cropped ? `left:${(was[0] - vb.x) * s}px; top:${(was[1] - vb.y) * s}px; width:${was[2] * s}px; height:${was[3] * s}px` : '';
    Object.assign(layer.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    layer.classList.toggle('dgcmp-small', w < 560);
  });
}
// Both versions take the height of the taller one, so a flip moves nothing on the page.
function level(c) {
  if (c.kind !== 'drawing') return;
  // In a canvas that scrolls sideways the head is as wide as the window onto it, and stays in view.
  let box = seen(c); while (box && box !== document.body && !/auto|scroll|hidden|clip/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
  c.head.style.maxWidth = box && box !== document.body && box !== seen(c) ? box.clientWidth + 'px' : '';
  if (c.how === 'removed') return;
  const had = c.head.contains(document.activeElement) ? document.activeElement : null;
  const { a, b } = c.slots[0], both = [a, b], on = c.side === 'after' ? a : b, need = [];
  both.forEach(e => e.style.minHeight = '');
  both.forEach(e => { both.forEach(x => hide(x, x !== e)); e.prepend(c.head); need.push(e.offsetHeight); });
  const h = Math.max(...need);
  both.forEach(e => { const s = getComputedStyle(e), pad = s.boxSizing === 'border-box' ? 0 : ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((n, k) => n + (parseFloat(s[k]) || 0), 0); e.style.minHeight = Math.max(0, h - pad) + 'px'; });
  both.forEach(x => hide(x, x !== on)); on.prepend(c.head);
  if (had && had !== document.activeElement) had.focus({ preventScroll: true });
}

function words(c) {
  c.sw = flip(`${c.name}: which version to show`, side => show(c, side, true));
  c.tx = make('span', 'dgcmp-ui dgcmp-tx'); c.say = make('small'); c.tx.append(c.say, c.sw.el);
  c.slots.forEach(s => {
    s.a.after(s.b);
    for (const [e, kind] of [[s.a, c.how], [s.b, c.how]]) {
      const cell = e.localName === 'tr' ? e.cells[0] || e.appendChild(make('td')) : e, line = make('i', `dgcmp-edge dgcmp-k-${kind}`);
      if (getComputedStyle(cell).position === 'static') cell.style.position = 'relative';
      if (cell.localName === 'span' && getComputedStyle(cell).display === 'inline') cell.style.display = 'inline-block';
      line.setAttribute('aria-hidden', 'true'); cell.append(line);
    }
  });
}
const cellOf = e => e.localName === 'tr' ? e.cells[e.cells.length - 1] : e;

function show(c, side, keep) {
  const had = keep && document.activeElement;
  c.side = side;
  c.slots.forEach(s => { hide(s.a, side === 'before'); hide(s.b, side === 'after'); });
  const on = side === 'after' ? c.slots[0].a : c.slots[0].b;
  if (c.kind === 'drawing') {
    on.prepend(c.head); fit(c);
    c.key.replaceChildren();
    const kinds = [...new Set(c.layers.filter(l => l.side === side).flatMap(l => l.kinds))];
    kinds.forEach(k => { const s = make('span'); s.append(make('i', `dgcmp-k-${k}`), SIGN[k]); c.key.append(s); });
    if (kinds.length) { const b = button('dgcmp-link', ROOT.hasAttribute('data-dgcmp-plain') ? 'Show outlines' : 'Hide outlines', () => { ROOT.toggleAttribute('data-dgcmp-plain'); changes.forEach(x => x.key && x.key.querySelectorAll('.dgcmp-link').forEach(l => l.textContent = ROOT.hasAttribute('data-dgcmp-plain') ? 'Show outlines' : 'Hide outlines')); }); c.key.append(b); }
  } else {
    c.say.textContent = c.how === 'added' ? (side === 'before' ? 'Not in the old version' : 'New') : c.how === 'removed' ? (side === 'before' ? '' : c.line) : '';
    c.say.hidden = !c.say.textContent;
    cellOf(on).append(c.tx);
  }
  c.sw.set(side);
  if (had && had.isConnected && had !== document.activeElement && had !== document.body) had.focus({ preventScroll: true });
  if (bar) bar.sync();
}

let bar = null;
changes.forEach(c => (c.kind === 'drawing' ? drawing : words)(c));
changes.forEach(c => { show(c, 'after'); level(c); });

/* ---------------- the old pictures' light and dark files: a script of the page that found its pictures as it loaded never sees them */
const twin = new Map(), loose = [];   // new picture -> [old one, its first address]; old ones with no new one
changes.forEach(c => c.slots.forEach(s => {
  const imgs = e => e.localName === 'img' ? [e] : [...e.querySelectorAll('img')], a = imgs(s.a).filter(i => !s.b.contains(i)), b = imgs(s.b);
  b.forEach((o, i) => {
    const n = o.dataset.dgcmpPic === undefined ? (a.length === b.length ? a[i] : null) : a.find(x => x.dataset.dgcmpPic === o.dataset.dgcmpPic);
    if (n) twin.set(n, [o, o.src]); else if ([...o.attributes].some(x => /^data-(?!dgcmp).*dark$/.test(x.name))) loose.push([o, o.src]);
  });
}));
const at = v => { try { return new URL(v, document.baseURI).href; } catch (e) { return v; } };
const give = (img, to) => { if (to && at(to) !== img.src) img.src = to; };
// The new picture shows the file one of its data- values names: the old one shows its own file of that name. Any other: its first.
function follow(n) {
  const [o, first] = twin.get(n), on = [...n.attributes].filter(x => /^data-(?!dgcmp)/.test(x.name) && x.value && at(x.value) === n.src).map(x => x.name);
  if (![...n.attributes].some(x => /^data-(?!dgcmp)/.test(x.name))) return;
  give(o, on.map(k => o.getAttribute(k)).find(Boolean) || first);
}
twin.forEach((o, n) => { follow(n); new MutationObserver(() => follow(n)).observe(n, { attributes: true, attributeFilter: ['src'] }); });

/* ---------------- the bar */
const TOP = 72;   // where Previous and Next put a change, under a page's own sticky header
bar = (() => {
  const el = make('div', 'dgcmp-ui dgcmp-bar'), line = make('div', 'dgcmp-line'), n = DATA.counts, sr = make('span', 'dgcmp-sr');
  el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'What changed'); sr.setAttribute('aria-live', 'polite');
  const plural = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`, total = n.drawings + n.texts;
  const long = total ? `${[n.drawings && plural(n.drawings, 'drawing'), n.texts && plural(n.texts, 'text change')].filter(Boolean).join(', ')}` : n.exact ? 'Nothing changed' : n.unread ? 'No change found' : 'No drawing or wording changed', short = total ? plural(total, 'change') : long;
  let cur = -1, at = -1, only = false;
  const shown = () => changes.filter(c => !(only && c.cls === 'words'));
  const list = make('div', 'dgcmp-list'), count = make(total || DATA.notes.length ? 'button' : 'span', 'dgcmp-count');
  count.append(make('span', 'dgcmp-long', long), make('span', 'dgcmp-short', short));
  list.hidden = true; list.id = 'dgcmp-list';
  const open = on => { list.hidden = !on; count.setAttribute('aria-expanded', String(on)); };
  if (count.localName === 'button') { count.type = 'button'; count.setAttribute('aria-controls', 'dgcmp-list'); count.addEventListener('click', () => open(list.hidden)); open(false); }
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && !list.hidden) { open(false); count.focus(); } });
  const go = (c, focus) => {
    for (let p = seen(c); p; p = p.parentElement) if (p.localName === 'details') p.open = true;
    const r = seen(c).getBoundingClientRect(); window.scrollTo({ top: Math.max(0, scrollY + r.top - TOP), behavior: 'instant' });
    cur = changes.indexOf(c); at = scrollY; sr.textContent = `Change ${shown().indexOf(c) + 1} of ${shown().length}: ${c.name}`;
    if (focus) (c.sw.el.querySelector('[aria-pressed="true"]') || c.sw.el.firstChild).focus({ preventScroll: true });
  };
  // From where the reader is: after a jump the next in the list, after a scroll the next on the page.
  const step = d => {
    const l = shown(); if (!l.length) return;
    let i;
    if (cur >= 0 && Math.abs(scrollY - at) < 4 && l.includes(changes[cur])) i = l.indexOf(changes[cur]) + d;
    else { const y = l.map(c => seen(c).getBoundingClientRect().top); i = d > 0 ? y.findIndex(t => t > TOP + 4) : y.findLastIndex(t => t < TOP - 4); if (i < 0) i = d > 0 ? l.length : -1; }
    go(l[(i + l.length) % l.length]);
  };
  if (total) {
    const tick = make('input'), lab = make('label'); tick.type = 'checkbox'; lab.append(tick, 'Hide wording-only changes');
    const ol = make('ol'), items = changes.map(c => {
      const li = make('li'), b = button('', '', () => { open(false); go(c, true); });
      b.append(make('small', '', what(c)), make('b', '', c.name), make('span', '', c.note || c.line || '')); li.append(b); ol.append(li); return li;
    });
    tick.addEventListener('change', () => { only = tick.checked; items.forEach((li, i) => li.hidden = only && changes[i].cls === 'words'); });
    if (changes.some(c => c.cls === 'words')) list.append(lab);
    list.append(ol);
  }
  const notes = make('div', 'dgcmp-notes');
  [...DATA.notes, ...(lost ? [`${plural(lost, 'change')} could not be shown: the page's own script replaced that part of the page.`] : [])].forEach(t => notes.append(make('p', '', t)));
  list.append(notes); line.append(count);
  const all = flip('Whole page: which version to show', side => every(side));
  if (total) {
    const nav = make('span', 'dgcmp-nav'), arrow = (d, name, sign) => { const b = button('', '', () => step(d)); b.setAttribute('aria-label', `${name} change`); b.append(make('span', 'dgcmp-long', name), make('span', 'dgcmp-short', sign)); return b; };
    nav.append(arrow(-1, 'Previous', '\u2191'), arrow(1, 'Next', '\u2193')); line.append(all.el, nav);
  }
  el.append(list, line, sr); document.body.append(el);
  // Room under the page's end, so the bar never covers its last line.
  const room = () => { document.body.style.paddingBottom = ''; const p = parseFloat(getComputedStyle(document.body).paddingBottom) || 0; document.body.style.paddingBottom = p + line.offsetHeight + 16 + 'px'; };
  room(); addEventListener('resize', room);
  return { sync: () => all.set(changes.every(c => c.side === 'after') ? 'after' : changes.every(c => c.side === 'before') ? 'before' : null) };
})();
bar.sync();
if (window.dgcmpFill) window.dgcmpFill();   // --pack: the old pictures are on the page now too

// The whole page at once. What the reader is looking at stays where it is.
function every(side) {
  const mine = e => e.closest('[data-dgcmp],[data-dgcmp-was],.dgcmp-ui,.dgcmp-ghost,.dgcmp-hold');
  let keep = null, was = 0, c0 = null;
  for (let y = 8; y < innerHeight - 60 && !keep; y += 24) { const e = document.elementFromPoint(innerWidth / 2, y); if (e && e !== document.body && e !== ROOT && !mine(e) && !e.querySelector('[data-dgcmp]')) keep = e; }
  if (!keep) { c0 = changes.find(c => { const r = seen(c).getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }); if (c0) keep = seen(c0); }
  if (keep) was = keep.getBoundingClientRect().top;
  ROOT.style.overflowAnchor = 'none';
  changes.forEach(c => show(c, side));
  if (c0) keep = seen(c0);
  if (keep) window.scrollBy({ top: keep.getBoundingClientRect().top - was, behavior: 'instant' });
  requestAnimationFrame(() => requestAnimationFrame(() => ROOT.style.overflowAnchor = ''));
}

/* ---------------- the theme on show, read off the page itself, and new sizes */
function theme() {
  const solid = e => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g); return m && (m.length < 4 || +m[3] > .5) ? m.map(Number) : null; };
  // With no ground of its own a page sits on the browser's, which is dark only when its color-scheme says so.
  const probe = document.body.appendChild(make('i')); probe.style.backgroundColor = 'Canvas';
  const g = solid(document.body) || solid(ROOT) || solid(probe) || [255, 255, 255], t = .2126 * g[0] + .7152 * g[1] + .0722 * g[2] < 110 ? 'dark' : 'light'; probe.remove();
  if (ROOT.dataset.dgcmpTheme !== t) ROOT.dataset.dgcmpTheme = t;
  loose.forEach(([o, first]) => { const k = [...o.attributes].find(x => /^data-(?!dgcmp)/.test(x.name) && x.name.endsWith(t) && x.value); give(o, k ? k.value : first); });
  // The coloured edge sits in the margin, or on the text's own edge when there is none.
  document.querySelectorAll('.dgcmp-edge').forEach(e => { const r = e.parentElement.getBoundingClientRect(); if (r.width) { const n = e.parentElement.localName, gap = n === 'li' ? 30 : 12; e.style.setProperty('--dgcmp-x', r.left > gap && !/^t[dh]$/.test(n) ? -gap + 'px' : '-3px'); } });
}
let due = 0;
const again = () => { cancelAnimationFrame(due); due = requestAnimationFrame(() => { theme(); changes.forEach(c => { level(c); if (c.layers) fit(c); }); }); };
theme();
document.addEventListener('dg-theme', again); addEventListener('resize', again); addEventListener('load', again);
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', again);
[ROOT, document.body].forEach(e => new MutationObserver(ms => { if (ms.some(m => m.attributeName !== 'data-dgcmp-theme')) again(); }).observe(e, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode', 'data-color-scheme'] }));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
