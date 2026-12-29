// Reading a page's HTML (or an SVG file) without a browser: a tree whose every node knows where it sits in the
// source, so compare.js can add a few attributes to a page and leave every other byte alone, and a cleaner that
// writes a piece of an old page out again as inert markup. No npm dependency.
// A library, not a command: --help prints this.
require('./cli.js').help(module);

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW = new Set('script style textarea title xmp iframe noembed noframes noscript'.split(' '));
const CLOSES_P = new Set('address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table ul'.split(' '));
const SCOPE = new Set('html table td th caption button object template foreignobject svg'.split(' '));
// start tag -> [the open tags it ends, where to stop looking]
const ENDS = { li: [['li'], ['ul', 'ol', 'menu']], dt: [['dt', 'dd'], ['dl']], dd: [['dt', 'dd'], ['dl']], option: [['option'], ['select', 'datalist']],
  tr: [['tr'], ['table']], td: [['td', 'th'], ['tr', 'table']], th: [['td', 'th'], ['tr', 'table']],
  thead: [['thead', 'tbody', 'tfoot'], ['table']], tbody: [['thead', 'tbody', 'tfoot'], ['table']], tfoot: [['thead', 'tbody', 'tfoot'], ['table']] };

// The named characters a page is likely to use: the whole of Latin-1 and Greek, the usual signs, and the few that hide a script.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", Tab: '\t', NewLine: '\n', colon: ':', sol: '/', lpar: '(', rpar: ')', num: '#', lbrack: '[', rbrack: ']' };
const names = (from, list) => list.split(' ').forEach((n, i) => { NAMED[n] = String.fromCodePoint(from + i); });
names(160, 'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml');
names(0x391, 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho'); names(0x3a3, 'Sigma Tau Upsilon Phi Chi Psi Omega');
names(0x3b1, 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega');
Object.entries({ 2002: 'ensp', 2003: 'emsp', 2009: 'thinsp', '200c': 'zwnj', '200d': 'zwj', 2013: 'ndash', 2014: 'mdash', 2018: 'lsquo', 2019: 'rsquo', '201a': 'sbquo', '201c': 'ldquo', '201d': 'rdquo', '201e': 'bdquo', 2020: 'dagger', 2021: 'Dagger', 2022: 'bull', 2026: 'hellip', 2030: 'permil', 2032: 'prime', 2033: 'Prime', 2039: 'lsaquo', '203a': 'rsaquo', '20ac': 'euro', 2122: 'trade',
  2190: 'larr', 2191: 'uarr', 2192: 'rarr', 2193: 'darr', 2194: 'harr', '21d0': 'lArr', '21d2': 'rArr', '21d4': 'hArr', 2200: 'forall', 2202: 'part', 2203: 'exist', 2205: 'empty', 2207: 'nabla', 2208: 'isin', 2209: 'notin', '220f': 'prod', 2211: 'sum', 2212: 'minus', '221a': 'radic', '221d': 'prop', '221e': 'infin', 2227: 'and', 2228: 'or', 2229: 'cap', '222a': 'cup', '222b': 'int', 2234: 'there4', '223c': 'sim', 2245: 'cong', 2248: 'asymp', 2260: 'ne', 2261: 'equiv', 2264: 'le', 2265: 'ge', 2282: 'sub', 2283: 'sup', 2286: 'sube', 2287: 'supe', '22c5': 'sdot',
  152: 'OElig', 153: 'oelig', 160: 'Scaron', 161: 'scaron', 178: 'Yuml', 192: 'fnof', 2713: 'check', 2717: 'cross', '25ca': 'loz' }).forEach(([h, n]) => { NAMED[n] = String.fromCodePoint(parseInt(h, 16)); });
NAMED.shy = '';
const code = n => { try { return n ? String.fromCodePoint(n) : '\ufffd'; } catch (e) { return '\ufffd'; } };
const decode = s => String(s).replace(/&(?:#x([0-9a-f]+);?|#(\d+);?|(\w+);)/gi, (m, h, d, n) => h ? code(parseInt(h, 16)) : d ? code(+d) : Object.hasOwn(NAMED, n) ? NAMED[n] : m);

// Where the comment that starts at i ends, as a browser reads it (<!-->, <!---> and --!> end one too); -1 when it never does.
function commentEnd(s, i, xml) {
  if (!xml) { const m = /^-?>/.exec(s.slice(i + 4, i + 6)); if (m) return i + 4 + m[0].length; }
  const re = xml ? /-->/g : /--!?>/g; re.lastIndex = i + 4; return re.exec(s) ? re.lastIndex : -1;
}

// parse(src) -> the root element. An element is { name (lower case), tag (as written), attrs: {name: {raw, value, start, end}},
// start, openEnd, closeStart, end, kids, parent, svg }; text is { text: true, start, end, parent }. xml: no HTML rules.
function parse(src, { xml = false } = {}) {
  const root = { name: '#root', tag: '', attrs: {}, start: 0, openEnd: 0, closeStart: src.length, end: src.length, kids: [], parent: null, svg: xml };
  let cur = root, i = 0;
  const text = (a, b, cdata) => { if (b > a) cur.kids.push({ text: true, start: a, end: b, parent: cur, cdata }); };
  const close = (el, at, end) => { while (cur !== el) { cur.closeStart = cur.end = at; cur = cur.parent; } el.closeStart = at; el.end = end; cur = el.parent; };
  const implied = (names, stops, at) => { for (let e = cur; e !== root; e = e.parent) { if (names.includes(e.name)) return close(e, at, at); if (stops.has ? stops.has(e.name) : stops.includes(e.name)) return; } };
  const attr = /[\s/]*([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { text(i, src.length); break; }
    const c = src[lt + 1] || '';
    if (src.startsWith('<!--', lt)) { text(i, lt); const e = commentEnd(src, lt, xml); i = e < 0 ? src.length : e; continue; }
    if (cur.svg && src.startsWith('<![CDATA[', lt)) { text(i, lt); const e = src.indexOf(']]>', lt); text(lt + 9, e < 0 ? src.length : e, true); i = e < 0 ? src.length : e + 3; continue; }
    if (c === '!' || c === '?') { text(i, lt); const e = src.indexOf('>', lt); i = e < 0 ? src.length : e + 1; continue; }
    if (c === '/' && /[a-z]/i.test(src[lt + 2] || '')) {
      text(i, lt);
      const e = src.indexOf('>', lt), end = e < 0 ? src.length : e + 1, name = src.slice(lt + 2, end).match(/^[^\s/>]+/)[0].toLowerCase();
      for (let o = cur; o !== root; o = o.parent) { if (o.name === name) { close(o, lt, end); break; } if (!xml && (o.name === 'td' || o.name === 'th') && !/^(t[drh]|table|tbody|thead|tfoot|body|html)$/.test(name)) break; }
      i = end; continue;
    }
    if (!/[a-z]/i.test(c)) { text(i, lt + 1); i = lt + 1; continue; }
    text(i, lt);
    const tag = src.slice(lt + 1).match(/^[^\s/>]+/)[0], name = tag.toLowerCase(), attrs = {};
    let p = lt + 1 + tag.length;
    for (;;) {
      attr.lastIndex = p; const m = attr.exec(src);
      if (!m) break;
      const n = m[1].toLowerCase(), v = m[2] ?? m[3] ?? m[4] ?? '';
      if (!Object.hasOwn(attrs, n)) attrs[n] = { raw: v, value: decode(v), name: m[1], start: attr.lastIndex - m[0].trimStart().replace(/^\/+\s*/, '').length, end: attr.lastIndex };
      p = attr.lastIndex;
    }
    const g = src.indexOf('>', p), openEnd = g < 0 ? src.length : g + 1, selfClose = src[openEnd - 2] === '/';
    if (!xml && !cur.svg) {
      if (CLOSES_P.has(name)) implied(['p'], SCOPE, lt);
      if (Object.hasOwn(ENDS, name)) implied(...ENDS[name], lt);
    }
    const svg = xml || name === 'svg' || (cur.svg && cur.name !== 'foreignobject');
    const el = { name, tag, attrs, start: lt, openEnd, closeStart: openEnd, end: openEnd, kids: [], parent: cur, svg };
    cur.kids.push(el); i = openEnd;
    if (svg ? selfClose : VOID.has(name)) continue;
    if (!svg && RAW.has(name)) {
      const re = new RegExp(`</${name}(?=[\\s/>])`, 'gi'); re.lastIndex = openEnd;
      const m = re.exec(src), at = m ? m.index : src.length, e = m ? src.indexOf('>', at) : -1;
      if (at > openEnd) el.kids.push({ text: true, raw: true, start: openEnd, end: at, parent: el });
      el.closeStart = at; el.end = i = e < 0 ? src.length : e + 1; continue;
    }
    cur = el;
  }
  while (cur !== root) { cur.closeStart = cur.end = src.length; cur = cur.parent; }
  return root;
}

const val = (el, k) => el.attrs[k] ? el.attrs[k].value : undefined;
function* walk(el) { for (const k of el.kids) if (!k.text) { yield k; yield* walk(k); } }
const texts = function* (el) { for (const k of el.kids) if (k.text) yield k; else yield* texts(k); };
const within = (n, el) => { for (let p = n; p; p = p.parent) if (p === el) return true; return false; };

/* ------------------------------------------------------------ writing a piece of an old page out as inert markup */
const DROP = new Set('script noscript iframe frame frameset object embed applet base meta link template xmp plaintext noembed noframes math portal fencedframe'.split(' '));
const UNWRAP = new Set(['form', 'html', 'body', 'head', '#root']);
const IDREF = new Set('for form list headers aria-labelledby aria-describedby aria-controls aria-owns aria-details aria-activedescendant popovertarget commandfor'.split(' '));
const LOADS = new Set(['src', 'srcset', 'poster', 'data', 'background', 'lowsrc']);
// A '<' that could open or close a tag: in CSS it is written \3c, while the one in (width <= 40em) stays. Inside an <svg> a
// browser reads a <style> as markup, so escaping only </ would not do.
const MARKUP = /<(?=[a-z/!?<]|$)/gi;
const ASSET = /^[^\s<>"']+\.(svg|png|jpe?g|gif|webp|avif|pdf|json|zip|csv|txt|mmd|drawio|mp4|webm|woff2?)([?#][^\s]*)?$/i;   // a value that names a file
const CODE = /^[^\s<>"']+\.(m?js|css|wasm)([?#][^\s]*)?$/i;   // the same for what a script loads
// A ref the browser would fetch from somewhere else: any scheme but data: and blob:, or //host.
const remote = u => { const s = String(u).replace(/[\u0000-\u0020]+/g, ''); return /^[\\/]{2}/.test(s) || (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^(data|blob):/i.test(s)); };
const scripty = u => /^(javascript|vbscript|data:(?!image\/(png|jpe?g|gif|webp|avif)))/i.test(String(u).replace(/[\u0000-\u0020\u00a0]+/g, '')) || /javascript:/i.test(String(u).replace(/[\u0000-\u0020]+/g, ''));
// CSS with the remote files it names taken out, each told to dropped; url(x) for a local x goes through map. CSS has more ways
// to spell a url than this knows, so compare.js also writes a content policy that stops whatever is left.
function css(text, map = u => u, dropped = () => {}) {
  return String(text)
    .replace(/@import\s*(?:url\(\s*)?(["']?)([^"')\s;]+)\1[^;]*;?/gi, (m, q, u) => { if (!remote(u)) return m; dropped(u); return ''; })
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')]*))\s*\)/gi, (m, a, b, c) => {
      const u = (a ?? b ?? c).trim();
      if (!u || /^(#|data:)/i.test(u)) return m;
      if (remote(u)) { dropped(u); return 'url("data:,")'; }
      const to = map(u); return to === u ? m : `url("${to.replace(/["\\\n\r\f]/g, encodeURIComponent)}")`;
    })
    .replace(/((?:image-set|image|src)\(\s*|,\s*)(["'])([^"']+)\2/gi, (m, before, q, u) => { if (!remote(u)) return m; dropped(u); return `${before}${q}data:,${q}`; });
}

// One stylesheet as a browser reads it -> the same rules with every brace in its pair, no comments and each plain url(x) as
// url("x"), so what reads it next needs to know only strings. A '}' too many costs the rule after it, and what is still open at
// the end is closed, as in a browser. null when a quote, bracket or url is broken: where such a rule ends is not safe to say.
// Read one character at a time: a repeated group in a regex runs out of stack on a font of some MB, or tries every way to split it.
// Each gives the place just after what it read; string and plain give -1 when it is broken.
const HEX = /[0-9a-f]/i, SPACE = /\s/, LETTER = /[\w\u0080-\uffff-]/;
const escaped = (s, i) => { let k = i + 1; if (!HEX.test(s[k] || '')) return k + 1; while (k < i + 7 && HEX.test(s[k] || '')) k++; return SPACE.test(s[k] || '') ? k + 1 : k; };
const word = (s, i) => { while (i < s.length && (LETTER.test(s[i]) || (s[i] === '\\' && i + 1 < s.length && s[i + 1] !== '\n'))) i = s[i] === '\\' ? escaped(s, i) : i + 1; return i; };
const string = (s, i) => { const q = s[i++]; for (; i < s.length && s[i] !== '\n'; i++) { if (s[i] === q) return i + 1; if (s[i] === '\\') i++; } return -1; };
const plain = (s, i) => { while (i < s.length && !/[\s"'()\x00-\x1f\x7f]/.test(s[i])) { if (s[i] !== '\\') i++; else if (i + 1 < s.length && s[i + 1] !== '\n') i = escaped(s, i); else return -1; } return i; };
function mend(text) {
  const s = lines(text), open = []; const rules = []; let out = '', bad = false, i = 0;   // out: the rule being read
  const space = k => { while (k < s.length && SPACE.test(s[k])) k++; return k; };
  const done = () => { if (!bad) rules.push(out); out = ''; bad = false; };
  while (i < s.length) {
    const c = s[i];
    if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; out += ' '; continue; }
    if (!open.length && !out.trim() && /^(<!--|-->)/.test(s.slice(i, i + 4))) { i += c === '<' ? 4 : 3; continue; }   // an old habit CSS skips between rules
    if (c === '"' || c === "'") { const e = string(s, i); if (e < 0) return null; out += s.slice(i, e); i = e; continue; }
    const e = word(s, i);
    if (e > i) {
      const w = s.slice(i, e), hash = i > 0 && '#@'.includes(s[i - 1]); out += w; i = e;
      if (hash || s[i] !== '(' || ident(w).toLowerCase() !== 'url') continue;
      const from = space(i + 1); if (s[from] === '"' || s[from] === "'") continue;
      const end = plain(s, from), shut = end < 0 ? -1 : space(end); if (shut < 0 || s[shut] !== ')') return null;
      out += `("${s.slice(from, end)}")`; i = shut + 1; continue;
    }
    if (c === '\\' && i === s.length - 1) return null;
    i++;
    if ('([{'.includes(c)) open.push(c);
    else if (c === ')' || c === ']') { if (open.pop() !== (c === ')' ? '(' : '[')) return null; }
    else if (c === '}') { if (!open.length) { bad = true; out += c; continue; } if (open.pop() !== '{') return null; }
    out += c;
    if (open.length) continue;
    if (c === '}') done(); else if (c === ';') { if (/^\s*@/.test(out)) done(); else bad = true; }
  }
  if (open.some(c => c !== '{')) return null;
  if (open.length) out += '}'.repeat(open.length); else if (/^\s*@/.test(out) && !bad) out += ';'; else bad = true;
  done(); return rules.join('');
}

// Another page's stylesheet made to apply inside `scope` only -> CSS, or null when it cannot be read safely (see mend()). A rule for :root, html or body alone keeps its variables, set on the scope
// and still under its own condition (:root[data-theme="dark"]); @font-face, which no scope may hold, stays outside.
//   ids    the ids the old markup had: it carries prefixed ones now, and says the old one in data-dgcmp-id. A rule that names
//          one finds it there too, and weighs the same.
//   only   leave out every rule that names none of them
//   taken  the new page's styles: an @property goes outside too when they do not name it
// Its @keyframes go outside as well, under a name of their own (moves() gives an animation that name).
function rescope(text, scope, { ids = new Set(), only = false, taken } = {}) {
  const src = mend(text); if (src === null) return null;
  const faces = [], when = [], own = framesIn(src); let i = 0;
  const outside = s => faces.push(when.reduceRight((t, w) => `${w}{${t}}`, s));
  // Reads to one of `stops` outside quotes and brackets; -1 when the text ends first or is broken.
  const to = stops => { let d = 0; for (; i < src.length; i++) { const c = src[i]; if (c === '\\') i++; else if (c === '"' || c === "'") { for (i++; i < src.length && src[i] !== c; i++) { if (src[i] === '\\') i++; else if (src[i] === '\n') return -1; } if (i >= src.length) return -1; } else if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') { if (--d < 0) return -1; } else if (!d && stops.includes(c)) return i; } return -1; };
  const split = (s, by) => { const out = []; let d = 0, q = '', at = 0; for (let k = 0; k < s.length; k++) { const c = s[k]; if (c === '\\') k++; else if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (c === by && !d) { out.push(s.slice(at, k)); at = k + 1; } } return [...out, s.slice(at)].map(x => x.trim()).filter(Boolean); };
  const alone = s => /^(html|body|:root)(?![\w-])/i.test(s) && !/[\s>+~]/.test(s.replace(/\([^)]*\)|\[[^\]]*\]/g, ''));
  const named = s => s.replace(/"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'|\[\s*id\s*([~|^$*]?=[^\]]*)?\]|\[|#((?:[\w-]|[^\x00-\x7f]|\\[0-9a-f]{1,6}\s?|\\[^\n])+)/gi, (m, has, id) => {
    if (/^\[\s*id/i.test(m)) return ids.size ? `:is(${m},[data-dgcmp-id${has || ''}])` : m;
    const own = id && ident(id); return own && ids.has(own) ? `:is(${m},[data-dgcmp-id="${own.replace(/[\\"<\x00-\x1f\x7f]/g, c => `\\${c.charCodeAt(0).toString(16)} `)}"])` : m;
  });
  // The same for the rules nested in a rule: what stands before each '{'.
  const nested = s => { if (!ids.size || !s.includes('{')) return s; let out = '', cur = ''; for (const [t] of s.matchAll(/"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'|[{};]|[^{};"']+|["']/g)) { if (!/^[{};]$/.test(t)) { cur += t; continue; } out += (t === '{' ? named(cur) : cur) + t; cur = ''; } return out + cur; };
  // A plain selector in @scope means one under its root. This one means the root too, and may name what stands round it.
  const reach = s => { let d = 0, q = ''; const sub = ':where(:scope,:scope *)'; for (let k = 0; k < s.length; k++) { const c = s[k]; if (c === '\\') k++; else if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; else if (!d && c === ':' && /^(::|:(before|after|first-line|first-letter)(?![\w-]))/i.test(s.slice(k, k + 14))) return s.slice(0, k) + sub + s.slice(k); } return s + sub; };
  const list = inner => {
    let out = '';
    for (;;) {
      const a = i; const e = to('{};');
      if (e < 0) return src.slice(a).trim() || inner ? null : out;
      const head = src.slice(a, e).trim(), c = src[e]; i = e + 1;
      if (c === '}') return inner ? out : null;   // words with no rule are nothing
      if (c === ';') { if (!only && /^@layer\b/i.test(head)) out += `${head};\n`; continue; }   // @layer a, b; sets which layer wins; not @import or @charset
      if (/^@(media|supports|container|layer)\b/i.test(head)) { const c = /^@(media|supports)/i.test(head); if (c) when.push(head); const body = list(true); if (c) when.pop(); if (body === null) return null; if (body || (!only && /^@layer/i.test(head))) out += `${head}{${body}}\n`; continue; }
      const b = i; for (let d = 1; d;) { const k = to('{}'); if (k < 0) return null; d += src[k] === '{' ? 1 : -1; i = k + 1; }
      const was = src.slice(b, i - 1), body = nested(only ? was : moves(was, own));
      if (/^@font-face\b/i.test(head)) { if (!only) outside(`@font-face{${was}}`); continue; }
      const f = FRAMES.exec(head), p = /^@property\s+(--[^\s{]+)$/i.exec(head); FRAMES.lastIndex = 0;
      if (f && !only) outside(`@${f[1] || ''}keyframes ${MOVE}${nameOf(f[2])}{${was}}`);
      if (p && !only && taken !== undefined && !taken.includes(p[1])) outside(`${head}{${was}}`);
      if (head.startsWith('@') || !head) continue;
      const all = split(head, ','), root = all.filter(alone), rest = all.filter(s => !alone(s)).map(s => [s, named(s)]).filter(([s, t]) => !only || s !== t || body !== was).map(x => reach(x[1])), vars = root.length && !only ? split(body, ';').filter(d => d.startsWith('--')) : [];
      if (vars.length) out += `${root.map(s => s + ' :scope').join(', ')}{${vars.join('; ')}}\n`;
      if (rest.length) out += `${rest.join(', ')}{${body}}\n`;
    }
  };
  const out = list(false);
  return out === null ? null : [...faces, out && `@scope (${scope}) {\n${out}}`].filter(Boolean).join('\n');
}

// An id as a stylesheet spells it (\31 a) -> the id.
const ident = s => s.replace(/\\([0-9a-f]{1,6})\s?|\\([\s\S])/gi, (m, hex, c) => c || (n => n && n < 0x110000 ? String.fromCodePoint(n) : '\ufffd')(parseInt(hex, 16)));

const lines = s => String(s).replace(/\r\n?|\f/g, '\n').replace(/\0/g, '\ufffd');
// The animations a stylesheet makes, and a rule or style attribute with each of these names made the old page's own.
const FRAMES = /@(-webkit-)?keyframes\s+("[^"\n]*"|'[^'\n]*'|[^\s{]+)/gi, MOVE = 'dgcmp-was-', nameOf = s => s.replace(/^(["'])(.*)\1$/, '$2').replace(/[^\w\\\u0080-\uffff-]/g, '_');
const framesIn = s => new Set([...s.matchAll(FRAMES)].map(m => nameOf(m[2])));
const moves = (s, names) => !names.size ? s : s.replace(/((?:^|[;{\s])(?:(?:-webkit-)?animation(?:-name)?|--[\w-]+)\s*:)([^;{}]*)/gi, (m, k, v) => k + v.replace(/\([^()]*\)|"[^"]*"|'[^']*'|(?:[\w-]|[^\x00-\x7f]|\\[^\n])+/g, t => { const n = nameOf(t); return t[0] !== '(' && names.has(n) ? MOVE + n : t; }));

// Every file a stylesheet, or a script or its data, names -> [[ref, sure]]. A script's strings may be anything, so only a file it
// imports is sure to be one. A name a script puts together from pieces cannot be read here.
function refsIn(text, kind) {
  const out = new Map(), add = (u, sure) => { if (u && !/^(#|data:|blob:)/i.test(u) && !remote(u)) out.set(u, out.get(u) || sure); };
  if (kind === 'css') {
    const t = String(text).replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');
    css(t, u => { add(u, true); return u; });
    for (const m of t.matchAll(/@import\s*["']([^"']+)/gi)) add(m[1].trim(), true);
    for (const m of t.matchAll(/image-set\(((?:[^()"']|"[^"]*"|'[^']*'|\([^()]*\))*)\)/gi)) for (const s of m[1].replace(/\w+\([^()]*\)/g, ' ').matchAll(/["']([^"']+)["']/g)) add(s[1].trim(), true);
  } else {
    for (const m of String(text).matchAll(/\b(?:from|import)\s*(?:\(\s*)?(["'])(\.{0,2}\/[^"'\n\r\s]+)\1/g)) add(m[2], true);
    for (const m of String(text).matchAll(/(?<=(["'`]))([^"'`\n\r<>]{1,300})(?=\1)/g)) if (ASSET.test(m[2]) || CODE.test(m[2])) add(m[2], false);
  }
  return [...out];
}

// The file an <img> names in data-src when its src is missing or only a placeholder.
const lazy = el => el.name === 'img' && el.attrs['data-src'] && (!el.attrs.src || /^\s*(data:|$)/i.test(el.attrs.src.value)) ? el.attrs['data-src'].value : '';

// clean(src, nodes, o): the nodes as markup that cannot run a script or end its own container:
// every '<' that is not one of our own tags is escaped, handlers and loading elements are dropped, ids are prefixed.
//   o.prefix   put before every id, every reference to one of these ids, and the name of a group only one of may be on
//   o.src(url) the new path of a local file an attribute loads, or null to leave the attribute out
//   o.attrs    Map(element -> ' extra="attributes"')
//   o.moves    what to make of a style attribute's animations
//   o.style    what to make of a <style> in it (given its text, cleaned)
//   o.says(id) true when a stylesheet names this id: the element then says it in data-dgcmp-id, for rescope()
//   o.marks    Map(text node -> [[start, end]]), wrapped in <del>
function clean(src, nodes, o = {}) {
  const ids = new Set(), prefix = o.prefix || '';
  const find = n => { if (n.text) return; if (n.attrs.id) ids.add(n.attrs.id.value); n.kids.forEach(find); };
  nodes.forEach(find);
  const q = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const own = id => ids.has(id) ? prefix + id : id;
  const refs = s => s.replace(/url\(\s*(["']?)#([^"')]+)\1\s*\)/g, (m, k, id) => `url(#${own(id)})`);
  const local = u => { if (remote(u) || scripty(u)) return /^data:image\//i.test(u.trim()) ? u : null; if (/^(data:|blob:|#|$)/i.test(u.trim())) return u.trim() ? u : null; return o.src ? o.src(u) : u; };
  const attributes = el => {
    let s = '';
    for (const [n, a] of Object.entries(el.attrs)) {
      if (!/^[a-z_][\w:.-]*$/i.test(a.name) || /^on/.test(n) || /^(srcdoc|formaction|action|ping|autofocus|nonce|integrity|loading|is|slot)$/.test(n) || n.startsWith('data-dgcmp')) continue;
      let v = a.value;
      // Radio buttons, and <details>, of one name are one group in the whole page: the old copies make their own.
      if (n === 'name' && v && (el.name === 'details' || (el.name === 'input' && /^radio$/i.test(val(el, 'type') || '')))) v = prefix + v;
      if (n === 'id') { if (o.says && o.says(v)) s += ` data-dgcmp-id="${q(v)}"`; v = own(v); }
      else if (IDREF.has(n)) v = v.split(/\s+/).map(own).join(' ');
      else if (n === 'srcset') { v = srcset(v).map(([u, d]) => [local(u), d]).filter(x => x[0]).map(x => x.join(' ').trim()).join(', '); if (!v) continue; }
      else if (LOADS.has(n)) { v = local(v); if (v == null) continue; }
      else if (n === 'href' || n === 'xlink:href') {
        if (/^\s*#/.test(v)) v = '#' + own(v.trim().slice(1));
        else if (el.name === 'a' || el.name === 'area') { if (scripty(v)) continue; if (!remote(v) && o.src && 'download' in el.attrs) v = o.src(v) ?? v; }
        else { v = local(v); if (v == null) continue; }
      } else if (/^data-/.test(n) && ASSET.test(v) && !remote(v)) { if (o.src) v = o.src(v) ?? ''; }
      else if (n === 'style') v = refs(css(o.moves ? o.moves(v) : v, u => local(u) ?? 'data:,'));
      else v = refs(css(v, () => 'data:,'));
      if (/^data-/.test(n) === false && scripty(v) && !/^data:image\//i.test(v)) continue;
      s += ` ${a.name}="${q(v)}"`;
    }
    // A drawing a script was to load later is loaded at once: no script runs for the old page.
    const late = lazy(el), src = late && o.attrs && o.attrs.has(el) && local(late); if (src) s = s.replace(/ src="[^"]*"/, '') + ` src="${q(src)}"`;
    return s + ((o.attrs && (o.attrs.get(el) || (el.name === 'img' && [...o.attrs].filter(([k]) => k.start === el.start).map(x => x[1])[0]))) || '');
  };
  const out = n => {
    if (n.text) {
      const esc = s => s.replace(/</g, '&lt;');
      if (n.cdata) return src.slice(n.start, n.end).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      let s = '', at = n.start;
      for (const [a, b] of (o.marks && o.marks.get(n)) || []) { s += esc(src.slice(at, a)) + '<del class="dgcmp-w">' + esc(src.slice(a, b)) + '</del>'; at = b; }
      return s + esc(src.slice(at, n.end));
    }
    // A drawing shown through <object> or <embed> comes back as a plain image, which runs nothing.
    if ((n.name === 'object' || n.name === 'embed') && o.attrs && o.attrs.has(n)) {
      const keep = ['id', 'class', 'style', 'width', 'height', 'title'].filter(k => n.attrs[k]).map(k => [k, n.attrs[k]]), ref = n.attrs[n.name === 'object' ? 'data' : 'src'];
      return `<img${attributes(Object.assign({}, n, { name: 'img', attrs: Object.fromEntries([['src', Object.assign({}, ref, { name: 'src' })], ...keep]) }))} alt="">`;
    }
    if (DROP.has(n.name) || !/^[a-z][a-z0-9-]*$/i.test(n.tag)) return UNWRAP.has(n.name) ? n.kids.map(out).join('') : '';
    if (UNWRAP.has(n.name)) return n.kids.map(out).join('');
    if (/^(animate\w*|set)$/.test(n.name) && /href/i.test(val(n, 'attributename') || '')) return '';
    const open = `<${n.tag}${attributes(n)}`;
    if (VOID.has(n.name)) return open + '>';
    if (n.name === 'style') {
      let t = css(n.kids.filter(k => k.text).map(k => n.svg && !k.cdata ? decode(src.slice(k.start, k.end)) : src.slice(k.start, k.end)).join(''), u => local(u) ?? 'data:,');
      t = refs(t).replace(/#(-?[_a-z][\w-]*)/gi, (m, id) => ids.has(id) ? '#' + own(id) : m);
      return `${open}>${(o.style ? o.style(t) : t).replace(MARKUP, '\\3c ').replace(n.svg ? /&/g : /$^/, '&amp;')}</${n.tag}>`;
    }
    return `${open}>${n.kids.map(out).join('')}</${n.tag}>`;
  };
  return nodes.map(out).join('');
}

// "a.png 1x, b.png 2x" -> [['a.png', '1x'], ['b.png', '2x']]; a data: URL keeps its comma.
function srcset(v) {
  const out = [];
  for (let s = v; (s = s.replace(/^[\s,]+/, ''));) {
    const u = s.match(/^\S+/)[0]; s = s.slice(u.length);
    if (u.endsWith(',')) { out.push([u.replace(/,+$/, ''), '']); continue; }
    const d = s.match(/^[^,]*/)[0]; s = s.slice(d.length); out.push([u, d.trim()]);
  }
  return out;
}

// splice(src, [[at, remove, insert, rank]]): every edit made at once, in source order; at one place, lower rank first.
function splice(src, edits) {
  let out = '', at = 0;
  edits.map((e, i) => [e[0], e[1], e[2], e[3] || 0, i]).sort((a, b) => a[0] - b[0] || a[3] - b[3] || a[4] - b[4]).forEach(([p, n, s]) => { out += src.slice(at, p) + s; at = Math.max(at, p + n); });
  return out + src.slice(at);
}

module.exports = { lazy, parse, decode, val, walk, texts, within, remote, css, clean, srcset, splice, mend, rescope, commentEnd, refsIn, ident, lines, framesIn, moves, ASSET, MARKUP };
