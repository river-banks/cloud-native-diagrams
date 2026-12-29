// Check compare.js on its made-up example (examples/compare/, a small page before and after) in a real browser. Fails when:
//   a case is marked wrongly: a box removed, one added, one renamed, arrows gone, wording only, a renamed image file, an
//   unchanged drawing, a changed paragraph, a stale model (named, not used) and a drawing with no model;
//   a change line does not match the models; a Before / After switch shows the wrong drawing, moves the page, or loses the
//   light or dark twin; an outline is not round its box; the page's own toggle or download link stops working;
//   the bar's whole-page switch, Previous / Next, list or wording filter is wrong; the page scrolls sideways at 390 px;
//   anything is asked of the network; a page compared with itself has a mark; or the same page written with --pack and served over
//   HTTP misses a picture, a download or an outline.
// Every page is opened from disk: 1280 px light and dark, and 390 px light and dark.
//   node check-compare.js [OUTDIR]     also saves the example's page and screenshots of Before and After in OUTDIR
//   node check-compare.js --redraw     draws the example's pictures again from its models (after a renderer change)
//   --help prints this.
require('./cli.js').help(module);
const fs = require('fs'), os = require('os'), path = require('path'), H = require('./harness.js');
const { execFileSync } = require('child_process');
const EX = path.join(__dirname, 'examples', 'compare'), SIDES = ['before', 'after'];

// The pictures: no header (the page has the title), and no embedded font, which would be most of their bytes.
// Two are not drawn from the model beside them, on purpose: the after report (its model is out of date) and the alarm (no model).
function redraw() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-example-'));
  const model = (side, id) => JSON.parse(fs.readFileSync(path.join(EX, side, 'models', id + '.json'), 'utf8'));
  const draw = (side, M) => {
    const src = path.join(tmp, 'm.json'), out = path.join(EX, side, 'img', M.id); fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(src, JSON.stringify(M));
    execFileSync('node', [path.join(__dirname, 'export.js'), src, 'clear', path.join(tmp, M.id), '--theme', 'both', '--no-header'], { stdio: ['ignore', 'ignore', 'inherit'] });
    for (const t of ['', '-dark']) fs.writeFileSync(out + t + '.svg', fs.readFileSync(path.join(tmp, M.id + t + '.svg'), 'utf8').replace(/<style>@font-face[\s\S]*?<\/style>/, ''));
  };
  for (const side of SIDES) {
    fs.rmSync(path.join(EX, side, 'img'), { recursive: true, force: true });
    fs.readdirSync(path.join(EX, side, 'models')).forEach(f => {
      const M = model(side, f.replace('.json', ''));
      if (side === 'after' && M.id === 'weekly-report') { M.nodes[2].t = 'Everyone'; M.nodes[1].s = ['one page, with a chart']; M.updated = '2026-12-20'; }
      draw(side, M);
    });
    const A = model('before', 'weekly-report');
    Object.assign(A, { id: 'night-alarm', title: 'Who hears the night alarm', nodes: A.nodes.map((n, i) => Object.assign(n, [{ t: 'Alarm', s: ['door, smoke'], b: 'g:siren' }, { t: 'Phone', s: ['rings out loud'], b: 'g:bell' }, { t: side === 'before' ? 'Owner' : 'Baker on call', s: ['answers'] }][i])) });
    A.edges[0].l = ['GSM', 'alarm']; A.zones[0].t = 'Shop floor'; A.zones[1].t = 'At home';
    draw(side, A);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (process.argv.includes('--redraw')) { redraw(); process.exit(0); }

const CASES = [   // name on the page, class, what the one line must say, what the full list must say
  ['How an order travels', 'parts', ['Removed the Queue box.', 'Added Agents service.', "Renamed 'Staff gateway' to 'Shared gateway'.", 'Two arrows gone.'], ['Arrow from Order book to Queue is gone', 'Arrow from Queue to Staff gateway is gone', 'New arrow from Shared gateway to Agents service']],
  ['Where the copies go', 'words', ['Copy job', 'Safe'], ["Copy job now says 'every six hours', was 'every night'", "The key now says 'agreed, not built yet' for To confirm, was 'not agreed yet'", "Safe now says 'kept 90 days', was 'kept 30 days'"]],
  ['How staff sign in', 'words', ["now says 'HTTPS 443, name, one-time code', was 'HTTPS 443, name, password'"], []],
  ['Who reads the weekly report', 'labels', ["'Everyone'", "'Owner'"], []],
  ['Who hears the night alarm', 'labels', ["'Baker on call'", "'Owner'"], []],
];
const run = (args, o) => { try { return { code: 0, out: execFileSync('node', [path.join(__dirname, 'compare.js'), ...args], Object.assign({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }, o)) }; } catch (e) { return { code: e.status, out: String(e.stdout) + e.stderr }; } };

// Which boxes are outlined in the version on show, and whether each outline is round the box with that name.
const outlines = (p, id) => p.evaluate(async id => {
  const fig = [...document.querySelectorAll(`#${id} figure`)].find(f => f.offsetWidth), img = [...fig.querySelectorAll('img')].find(i => i.offsetWidth), layer = [...fig.querySelectorAll('.dgcmp-boxes')].find(l => l.offsetWidth);
  const src = img.currentSrc, r = img.getBoundingClientRect(), boxes = layer ? [...layer.querySelectorAll('i')].map(b => { const q = b.getBoundingClientRect(); return { kind: b.className.replace('dgcmp-k-', ''), l: (q.left - r.left) / r.width, t: (q.top - r.top) / r.height, r: (q.right - r.left) / r.width, b: (q.bottom - r.top) / r.height }; }) : [];
  return { src: src.split('/').slice(-2).join('/'), dir: src.includes('/before/') ? 'before' : 'after', dark: src.includes('-dark'), boxes, top: fig.querySelector('.dgcmp-sw').getBoundingClientRect().top, next: document.querySelector('#copies h2').getBoundingClientRect().top };
}, id);
// Where a box is in the picture file itself, as fractions of its viewBox.
const boxIn = (file, name) => {
  const s = fs.readFileSync(file, 'utf8'), v = s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), g = s.split('<g class="node"').slice(1).find(x => x.includes(`>${name}<`)), n = k => +g.match(new RegExp(`<rect[^>]*? ${k}="([\\d.]+)"`))[1];
  return { l: (n('x') - v[0]) / v[2], t: (n('y') - v[1]) / v[3], r: (n('x') + n('width') - v[0]) / v[2], b: (n('y') + n('height') - v[1]) / v[3] };
};

// A folder over HTTP on this machine: { url, stop }.
const serve = async dir => {
  const srv = require('http').createServer((q, s) => {
    const f = path.join(dir, path.normalize(decodeURIComponent(q.url.replace(/[?#].*/, '')))); s.setHeader('content-type', { '.svg': 'image/svg+xml', '.json': 'application/json' }[path.extname(f)] || 'text/html');
    if (/favicon/.test(f)) { s.statusCode = 204; return s.end(); }
    fs.readFile(f, (e, b) => { s.statusCode = e ? 404 : 200; s.end(e ? '' : b); });
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); return { url: `http://127.0.0.1:${srv.address().port}/`, stop: () => srv.close() };
};

H.run(async () => {
  const errs = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-')), OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(tmp, 'page');
  const must = (ok, m) => { if (!ok) errs.push(m); };
  const pages = SIDES.map(s => path.join(EX, s, 'index.html'));
  const notes = path.join(tmp, 'notes.json'); fs.writeFileSync(notes, JSON.stringify({ orders: 'Questions no longer wait in the queue.', nothing: 'x' }));
  const r = run([...pages, '--out', OUT, '--notes', notes, '--json']); must(r.code === 0, `compare.js exit ${r.code}: ${r.out}`);
  const S = JSON.parse(r.out), draw = S.changes.filter(c => c.kind === 'drawing');

  // What the summary says.
  must(JSON.stringify(S.drawings) === '{"compared":6,"unread":0,"changed":5,"added":0,"removed":0}', `drawings: ${JSON.stringify(S.drawings)}`);
  must(JSON.stringify(S.text) === '{"changed":3,"reworded":1,"added":1,"removed":1}', `text: ${JSON.stringify(S.text)}`);
  must(draw.map(c => c.name).join() === CASES.map(c => c[0]).join(), `changed drawings: ${draw.map(c => c.name).join(', ')} (the oven drawing must not be one: only its date changed)`);
  CASES.forEach(([name, cls, line, all]) => {
    const c = draw.find(c => c.name === name); if (!c) return;
    must(c.class === cls, `${name}: class ${c.class}, want ${cls}`);
    line.forEach(s => must(c.line.includes(s), `${name}: the line "${c.line}" does not say "${s}"`));
    all.forEach(s => must(c.all.some(a => a.includes(s)), `${name}: the full list does not say "${s}": ${c.all.join(' | ')}`));
  });
  must(S.noSource.length === 2 && S.noSource[0].image === 'weekly-report' && S.noSource[0].reasons.length === 1 && S.noSource[0].reasons[0].stale && S.noSource[0].reasons[0].side === 'after', `the stale model is not named: ${JSON.stringify(S.noSource)}`);
  must(S.noSource[1] && S.noSource[1].image === 'night-alarm' && S.noSource[1].reasons.every(x => /no model/.test(x.why)), 'the drawing with no model is not named');
  must(S.warnings.length === 1 && /"nothing"/.test(S.warnings[0]), `warnings: ${S.warnings.join(' | ')}`);

  // What it wrote: the new images at their own paths, the old ones of changed drawings only under before/.
  const files = d => fs.readdirSync(d, { recursive: true }).map(String).filter(f => fs.statSync(path.join(d, f)).isFile()).map(f => f.split(path.sep).join('/')).sort();
  const imgs = side => fs.readdirSync(path.join(EX, side, 'img')).map(f => 'img/' + f);
  const want = ['index.html', ...imgs('after'), ...imgs('before').filter(f => !f.includes('oven')).map(f => 'before/' + f)].sort();
  must(process.argv[2] || files(OUT).join() === want.join(), `files written: ${files(OUT).join(', ')}`);
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  must(!/(?:src|srcset|href|url\()\s*=?\s*["']?(?:https?:)?\/\//i.test(html), 'the page names something on the network');

  const same = run([pages[1], pages[1], '--out', path.join(tmp, 'same')]);
  must(same.code === 0 && /^Nothing changed/.test(same.out), `a page compared with itself: exit ${same.code}, ${same.out}`);

  // A hostile old page: everything in it is data. And drawings that came and went, with PNG only.
  const bad = path.join(tmp, 'bad'), px = c => c.screenshot({ type: 'png' });
  const browser = await H.launch();
  for (const s of SIDES) fs.mkdirSync(path.join(bad, s, 'img'), { recursive: true });
  const pg = await browser.newPage({ viewport: { width: 300, height: 200 } });
  for (const [s, colour, f] of [['before', 'teal', 'a'], ['after', 'plum', 'a'], ['before', 'gold', 'gone'], ['after', 'navy', 'new']]) { await pg.setContent(`<body style="background:${colour}">`); fs.writeFileSync(path.join(bad, s, 'img', f + '.png'), await px(pg)); }
  await pg.close();
  fs.writeFileSync(path.join(tmp, 'secret.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><text>secret</text></svg>');
  // Ways to ask the network that the filters may not know: the page's own policy must stop them.
  const OUT_THERE = 'https://example.com', css = n => `background-image:image-set("${OUT_THERE}/${n}1.png" 1x)`, esc = n => `background:u\\72l("${OUT_THERE}/${n}2.png")`;
  const oldCalls = `<p style='${css('a')}'>x</p><p style='${esc('a')}'>x</p><style>.q{${css('b')}} .q{${esc('b')}}</style><b class="q">x</b>`;
  const newCalls = `<style>@import"${OUT_THERE}/c.css";.r{${css('c')}} .s{${esc('c')}}</style><b class="r">x</b><b class="s">x</b><svg width="9" height="9"><script href="${OUT_THERE}/d.js"></script><filter id="z"><feImage href="${OUT_THERE}/d.png"/></filter><rect width="9" height="9" filter="url(#z)"/></svg><link rel="preload" as="image" imagesrcset="${OUT_THERE}/e.png 1x"><script>new Image().src = '${OUT_THERE}/f.png'</script>`;
  // Files opened in a frame would be pages of their own, with no policy: one as a drawing, the rest as frames.
  fs.writeFileSync(path.join(bad, 'after', 'frame.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" width="300"><image href="${OUT_THERE}/g.png" width="9" height="9"/><script>fetch('${OUT_THERE}/h')</script><text x="9" y="50">Framed</text></svg>`);
  fs.writeFileSync(path.join(bad, 'after', 'in.html'), `<img src="${OUT_THERE}/i.png">`);
  const frames = `<figure id="ob"><object type="image/svg+xml" data="frame.svg"><p>instead</p></object></figure><embed src="frame.svg" width="40" height="40"><iframe src="in.html"></iframe><iframe srcdoc="&lt;img src=${OUT_THERE}/j.png>"></iframe>`;
  const ahead = `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["${OUT_THERE}/spec"],"eagerness":"immediate"}]}</script>`;
  const evil = oldCalls + '<script>window.pwned=1</script><img src="img/a.png" alt="A" onload="window.pwned=2" onerror="window.pwned=2"><svg><style><img src=x onerror="window.pwned=3"></style><title><img src=x onerror="window.pwned=4"></title></svg><iframe srcdoc="<script>parent.pwned=5</script>"></iframe><a href="java&#x09;script:window.pwned=6">x</a><img src="https://example.com/t.png" width="300">';
  // Styles: each version's inline drawing keeps its own colour, whatever the other page's rules and variables say.
  const paints = path.join(tmp, 'paints'), PAGES = { before: [':root{--old:rgb(255, 0, 0)} :root[data-theme="dark"]{--old:rgb(255, 0, 255)}', 'rgb(200, 0, 0)', '--old'], after: [':root{--new:rgb(0, 0, 255)}', 'rgb(0, 0, 200)', '--new'] };
  for (const s of SIDES) { fs.mkdirSync(path.join(paints, s), { recursive: true }); const [root, own, v] = PAGES[s], box = (id, css, c) => `<figure id="${id}"><svg viewBox="0 0 300 200" width="300" role="img"><style>${css}</style><rect class="${c}" width="300" height="200"/></svg></figure>`;
    fs.writeFileSync(path.join(paints, s, 'index.html'), `<!doctype html><title>x</title><style>${root}</style><body>${box('own', `.box{fill:${own}}`, 'box')}${box('var', `.v{fill:var(${v})}`, 'v')}</body>`); }
  // A changed heading inside a link, and a step gone from (and one come to) a numbered list.
  const small = path.join(tmp, 'small'), steps = { before: ['Open', 'Sweep', 'Bake', 'Close'], after: ['Open', 'Bake', 'Close', 'Count the till money'] };
  for (const s of SIDES) { fs.mkdirSync(path.join(small, s), { recursive: true }); for (const f of ['a.svg', 'a-dark.svg']) fs.writeFileSync(path.join(small, s, f), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300"><text x="9" y="50">${s}</text></svg>`); fs.writeFileSync(path.join(small, s, 'index.html'), `<!doctype html><title>x</title><body><a href="#gone"><h3>Heading in a ${s} card</h3><p>Words</p></a><ol>${steps[s].map(x => `<li>${x}</li>`).join('')}</ol><p id="mix">See <img class="light" src="a.svg"><img class="dark" src="a-dark.svg"> and then <b>these</b> words.</p></body>`); }
  const sm = run([...SIDES.map(s => path.join(small, s, 'index.html')), '--out', path.join(tmp, 'small-out')]); must(sm.code === 0, `small: ${sm.out}`);
  // Drawings that gave way to words, in every kind of box, and one with a stylesheet of its own that went with its list item.
  const gave = path.join(tmp, 'gave'), D = i => `<img class="g" id="g${i}" src="a.svg">`, boxes = [x => `<div><figure>${x}</figure></div>`, x => `<section><p class="k">${x}</p></section>`, x => `<table><tr><td>${x}</td><td>kept</td></tr></table>`, x => `<ul><li>${x}</li><li>kept too</li></ul>`, x => `<div><figure>${x}<figcaption>Words that stay</figcaption></figure></div>`];
  for (const s of SIDES) { fs.mkdirSync(path.join(gave, s), { recursive: true }); fs.writeFileSync(path.join(gave, s, 'a.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300"><text x="9" y="50">Old</text></svg>');
    fs.writeFileSync(path.join(gave, s, 'index.html'), `<!doctype html><title>x</title><body>${boxes.map((f, i) => f(s === 'before' ? D(i) : i === 4 ? '' : `Now on page ${i + 10}`)).join('<p>Between</p>')}<figure id="keep"><svg viewBox="0 0 300 90" width="300" role="img"><style>.bx{fill:rgb(0, 128, 0)}</style><rect class="bx" width="300" height="90"/></svg></figure><ol><li>Open</li>${s === 'before' ? '<li>Mix <svg viewBox="0 0 300 80" width="300" role="img"><style>.bx{fill:rgb(255, 0, 0)}</style><rect class="bx" width="300" height="80"/></svg></li>' : ''}</ol></body>`); }
  const gv = run([...SIDES.map(s => path.join(gave, s, 'index.html')), '--out', path.join(tmp, 'gave-out')]); must(gv.code === 0, `gave: ${gv.out}`);
  const pr = run([...SIDES.map(s => path.join(paints, s, 'index.html')), '--out', path.join(tmp, 'paints-out')]); must(pr.code === 0, `paints: ${pr.out}`);
  const P = (body, extra = '') => `<!doctype html><html><script>new Image().src = '${OUT_THERE}/early.png'</script><head><title>&lt;/script>&lt;script>window.pwned=7&lt;/script></title><meta name="viewport" content="width=device-width">${extra}<body><p>Start here.</p>${body}<p>The end.</p></body>`;
  fs.writeFileSync(path.join(bad, 'before', 'index.html'), P(`<figure id="f">${evil}<figcaption>&lt;img src=x onerror=window.pwned=8></figcaption></figure><p>Middle words stay.</p><figure id="g"><img src="img/gone.png" alt="Gone"></figure><p>Old &lt;img src=x onerror=window.pwned=9> words here now.</p>`));
  fs.writeFileSync(path.join(bad, 'after', 'index.html'), P(`<figure id="f"><img src="img/a.png" alt="A"></figure><p>Middle words stay.</p><p>New words here now.</p><p>Another line.</p><figure id="n"><img src="img/new.png" alt="New"></figure><figure id="esc"><img src="../../secret.svg" alt="Out"></figure>${newCalls}${frames}${ahead}`, '<link rel="stylesheet" href="https://example.com/x.css">'));
  const br = run([...SIDES.map(s => path.join(bad, s, 'index.html')), '--out', path.join(tmp, 'bad-out'), '--json']); must(br.code === 0, `hostile page: ${br.out}`);
  const BS = JSON.parse(br.out);
  must(!files(path.join(tmp, 'bad-out')).some(f => /secret/.test(f)) && BS.warnings.some(w => /secret/.test(w)), `an image outside the page's folder was copied or not reported: ${BS.warnings.join(' | ')}`);
  must(BS.changes.some(c => c.how === 'removed' && c.image === 'gone') && BS.changes.some(c => c.how === 'added' && c.image === 'new'), `a drawing that went and one that came: ${BS.changes.map(c => c.how + ' ' + c.image).join(', ')}`);
  must(BS.warnings.some(w => /^Not loaded/.test(w) && w.includes('/spec')) && !/type="speculationrules"/.test(fs.readFileSync(path.join(tmp, 'bad-out', 'index.html'), 'utf8')), 'speculation rules are left on, or not named');
  must(BS.warnings.some(w => /^Not shown/.test(w) && w.includes('in.html')), `a frame that was switched off is not named: ${BS.warnings.join(' | ')}`);
  must(/no source/i.test(BS.changes.find(c => c.image === 'a').line), 'PNG only: does not say there is no source');

  const views = [1280, 390].flatMap(width => ['light', 'dark'].map(scheme => ({ width, scheme })));
  const open = async (file, { width, scheme }, tag, skip) => {
    const ctx = await H.context(browser, { viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: process.argv[2] ? 2 : 1, acceptDownloads: true }), p = H.watch(await ctx.newPage(), errs, [tag + ': ', tag + ': '], skip);
    await p.route(/^https?:/, q => { errs.push(`${tag}: asks the network for ${q.request().url()}`); return q.abort(); });
    await H.go(p, 'file://' + file, 250); return p;
  };
  const press = (p, side, where = '.dgcmp-bar') => p.click(`${where} .dgcmp-sw button[data-side="${side}"]:visible`);

  await Promise.all([...views.map(async v => {
    const tag = `${v.width}px ${v.scheme}`, no = m => errs.push(`${tag}: ${m}`), is = (ok, m) => ok || no(m);
    const p = await open(path.join(OUT, 'index.html'), v, tag), dark = v.scheme === 'dark', twin = dark ? '-dark' : '';
    is(await H.sideways(p) <= 0, 'the page scrolls sideways');
    is(await p.evaluate(() => document.documentElement.dataset.dgcmpTheme) === v.scheme, 'the marks do not follow the theme');
    is(await p.locator('.dgcmp-head').count() === 5 && await p.locator('.dgcmp-tx').count() === 3, 'wrong number of marks');
    is(await p.locator('#ovens .dgcmp-ui, #ovens .dgcmp-edge, #ovens [data-dgcmp]').count() === 0, 'the unchanged oven section has a mark');
    is(await p.locator('#orders .dgcmp-note').innerText() === 'Questions no longer wait in the queue.' && await p.locator('#orders .dgcmp-what').innerText() === draw[0].line, 'the note must be above the written line, not instead of it');
    // One drawing, one switch: the right picture, the right twin, nothing below moves, the outlines round the right boxes.
    for (const side of ['after', 'before', 'after']) {
      const was = await outlines(p, 'orders');
      await press(p, side, '#orders .dgcmp-head'); await p.waitForTimeout(80);
      const o = await outlines(p, 'orders'), file = path.join(EX, side, 'img', `order-path${twin}.svg`), wants = side === 'after' ? [['added', 'Agents service'], ['changed', 'Shared gateway']] : [['removed', 'Queue'], ['changed', 'Staff gateway']];
      is(o.dir === side && o.dark === dark, `${side}: shows ${o.src}`);
      is(Math.abs(o.top - was.top) < 1 && Math.abs(o.next - was.next) < 1, `${side}: the page jumped by ${(o.next - was.next).toFixed(1)}px`);
      is(o.boxes.map(b => b.kind).sort().join() === wants.map(w => w[0]).sort().join(), `${side}: outlines ${o.boxes.map(b => b.kind).join(', ')}`);
      for (const [kind, name] of wants) { const b = o.boxes.find(b => b.kind === kind), t = boxIn(file, name); is(b && b.l <= t.l && b.t <= t.t && b.r >= t.r && b.b >= t.b && b.l > t.l - .04 && b.t > t.t - .08 && b.r < t.r + .04 && b.b < t.b + .08, `${side}: the ${kind} outline is not round ${name}`); }
      is(await p.evaluate(() => document.activeElement.closest('.dgcmp-head') !== null), `${side}: the keyboard focus left the switch`);
    }
    for (const id of ['copies', 'staff', 'report', 'alarm']) {
      await press(p, 'before', `#${id} .dgcmp-head`); const s = await outlines(p, id); is(s.dir === 'before', `#${id}: Before shows ${s.src}`);
      is(id !== 'staff' || s.src === `img/login-flow${twin}.svg`, `the renamed image: Before shows ${s.src}`);
    }
    is((await outlines(p, 'orders')).dir === 'after', 'one switch flipped another drawing');
    is(/out of date/.test(await p.locator('#report .dgcmp-src').innerText()) && /no model/.test(await p.locator('#alarm .dgcmp-src').innerText()), 'the page does not say the line comes from the picture\'s labels');
    // The outline of a box with a status tag stops where the tag is.
    const cut = await p.evaluate(() => { const f = [...document.querySelectorAll('#copies figure')].find(f => f.offsetWidth); return [...f.querySelectorAll('.dgcmp-boxes i > b')].filter(b => b.checkVisibility({ visibilityProperty: true }) && b.style.clipPath).map(b => (b.style.clipPath.match(/calc\(([\d.]+)%/g) || []).map(x => parseFloat(x.slice(5))).filter((_, i) => !(i % 2))); });
    is(cut.length === 1 && cut[0][0] > 3 && cut[0][0] < 9 && cut[0][1] > 40 && cut[0][1] < 80, `the outline runs through the status tag: ${JSON.stringify(cut)}`);
    // Outlines off and on, the full list, the words.
    await p.click('#orders .dgcmp-link:visible'); is(await p.locator('.dgcmp-boxes:visible').count() === 0, 'Hide outlines leaves some'); await p.click('#orders .dgcmp-link:visible');
    await p.focus('#orders summary'); await p.keyboard.press('Enter'); await p.waitForTimeout(80); is(await p.evaluate(() => document.activeElement.localName) === 'summary', 'opening the full list loses the keyboard focus'); is(await p.locator('#orders .dgcmp-head li:visible').count() === draw[0].all.length, 'Show all does not list every change');
    const para = p.locator('#orders [data-dgcmp] ins.dgcmp-w'); is(/shared/.test(await para.first().innerText()), 'added words are not marked');
    await press(p, 'before', '#orders .dgcmp-tx'); is(/staff/.test(await p.locator('#orders del.dgcmp-w:visible').first().innerText()) && !(await para.first().isVisible()), 'the paragraph does not flip to its old words');
    await press(p, 'before', '#copies li .dgcmp-tx'); is(/deleted by hand/.test(await p.locator('#copies li:has(.dgcmp-tx)').innerText()), 'the removed list item is not shown in Before');
    // The whole page.
    await press(p, 'before'); is(await p.locator('.dgcmp-sw button[data-side="before"][aria-pressed="true"]:visible').count() === 9, 'Before for the whole page misses a switch');
    if (process.argv[2]) await p.screenshot({ path: path.join(OUT, `shot-${v.width}-${v.scheme}-before.png`) });
    is(await H.sideways(p) <= 0, 'the page scrolls sideways in Before');
    await press(p, 'after');
    if (process.argv[2]) await p.screenshot({ path: path.join(OUT, `shot-${v.width}-${v.scheme}-after.png`) });
    // The list, by keyboard, and its filter; Next and Previous walk the changes in reading order.
    await p.focus('.dgcmp-count'); await p.keyboard.press('Enter');
    is(await p.locator('.dgcmp-list li:visible').count() === 8, 'the list does not hold every change');
    await p.click('.dgcmp-list input'); is(await p.locator('.dgcmp-list li:visible').count() === 3, `hiding wording-only leaves ${await p.locator('.dgcmp-list li:visible').count()}, want 3`); await p.click('.dgcmp-list input');
    await p.keyboard.press('Escape'); is(!(await p.locator('.dgcmp-list').isVisible()) && await p.evaluate(() => document.activeElement.className === 'dgcmp-count'), 'Escape does not close the list and go back to its button');
    const heard = []; await p.evaluate(() => scrollTo(0, 0));
    for (let i = 0; i < 8; i++) { await p.click('.dgcmp-nav button:last-child'); heard.push(await p.locator('.dgcmp-sr').textContent()); }
    is(heard.every((h, i) => h.startsWith(`Change ${i + 1} of 8: `)), `Next goes ${heard.join(' | ')}`);
    await p.click('.dgcmp-nav button:first-child'); is((await p.locator('.dgcmp-sr').textContent()).startsWith('Change 7 of 8'), 'Previous does not go back one');
    // The page's own parts still work, and a flipped drawing follows its toggle.
    await press(p, 'before', '#orders .dgcmp-head'); const other = dark ? 'light' : 'dark'; await H.theme(p, other); await p.waitForTimeout(120);
    const f = await outlines(p, 'orders'); is(f.dark === !dark && f.dir === 'before' && f.boxes.length === 2, `the page's ${other} button: Before shows ${f.src} with ${f.boxes.length} outlines`);
    is(await p.evaluate(() => document.documentElement.dataset.dgcmpTheme) === other, `the marks did not switch to ${other}`);
    const low = await p.evaluate(() => [...document.querySelectorAll('.dgcmp-ui :is(button,p,b,small,span,summary,li)')].filter(e => e.offsetWidth && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => { let g = e; while (g && /rgba\(.*, 0\)|transparent/.test(getComputedStyle(g).backgroundColor)) g = g.parentElement; return [CHK.ratio(getComputedStyle(e).color, getComputedStyle(g || document.body).backgroundColor), e.textContent.slice(0, 30)]; }).filter(x => x[0] < 4.5).map(x => `${x[1]} ${x[0].toFixed(2)}`));
    is(!low.length, `under 4.5:1: ${low.join(', ')}`);
    await p.context().close();
  }), (async () => {   // --pack: over HTTP, as claude.ai serves it, with its downloads stood in for; and the notice when opened from disk
    const dir = path.join(tmp, 'packed'), pk = run([...pages, '--out', dir, '--pack', '--json']); must(pk.code === 0, `--pack: ${pk.out}`);
    must(files(dir).join() === ['index.html', 'pack/new-dark.json', 'pack/new-light.json', 'pack/old-dark.json', 'pack/old-light.json'].join(), `--pack wrote ${files(dir).join(', ')}`);
    const { url, stop } = await serve(dir);
    await Promise.all([['light', 1280, false], ['light', 390, true], ['dark', 390, false], ['dark', 1280, true]].map(async ([scheme, width, claude]) => {
      const tag = `packed, ${scheme}${claude ? ', in claude.ai' : ''}`, no = m => errs.push(`${tag}: ${m}`), ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, acceptDownloads: true }), p = H.watch(await ctx.newPage(), errs, [tag + ': ', tag + ': ']);
      if (claude) await p.addInitScript(() => { window.saved = []; window.claude = { use: async n => n === 'downloads' ? { save: async ({ filename, data }) => saved.push([filename, data.type, (await data.text()).includes('<svg')]) } : null }; });
      p.on('request', q => { if (!q.url().startsWith(url) && !/^(data|blob):/.test(q.url())) no(`asks for ${q.url()}`); if (q.url().startsWith(url) && /\.svg/.test(q.url())) no(`asks for a picture that is in a pack: ${q.url()}`); });
      await p.goto(url + 'index.html');
      await p.waitForFunction(() => { const l = [...document.images].filter(i => i.checkVisibility()); return l.length >= 6 && l.every(i => i.naturalWidth); }, null, { timeout: 8000 }).catch(() => no('pictures are missing'));
      const shown = () => p.evaluate(async () => { const i = [...document.querySelectorAll('#orders img')].find(i => i.offsetWidth); return i ? [await (await fetch(i.src)).text(), i.naturalWidth > 0] : ['', false]; });
      for (const side of ['after', 'before']) {
        await press(p, side, '#orders .dgcmp-head'); await p.waitForTimeout(200); const [s, ok] = await shown();
        if (!ok || s !== fs.readFileSync(path.join(EX, side, 'img', `order-path${scheme === 'dark' ? '-dark' : ''}.svg`), 'utf8')) no(`${side} does not show its own picture`);
        if (!(await p.locator('#orders .dgcmp-boxes i:visible').count())) no(`${side} has no outlines`);
      }
      if (await H.sideways(p) > 0) no('scrolls sideways');
      if (claude) { await p.click('#copies a[download]:visible'); await p.waitForTimeout(200); const s = JSON.stringify(await p.evaluate(() => saved)); if (s !== '[["nightly-backup.svg","image/svg+xml",true]]') no(`the download gave ${s}`); }
      else { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#copies a[download]:visible')]); if (!d || d.suggestedFilename() !== 'nightly-backup.svg' || !fs.readFileSync(await d.path(), 'utf8').includes('<svg')) no('the download link does not save its file'); }
      if (await p.evaluate(async () => !(await (await fetch('img/oven-sensors.svg')).text()).includes('<svg'))) no('a script that fetches a picture does not get it');
      await ctx.close();
    }));
    stop();
    // A script that swaps pictures: the last one asked for shows, whichever pack is slow, and it reads back the page's own address.
    const swap = path.join(tmp, 'swap'), word = f => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300"><text x="9" y="50">${f}</text></svg>`;
    for (const s of SIDES) { fs.mkdirSync(path.join(swap, s, 'img'), { recursive: true }); for (const f of ['a', 'a-dark', 'b']) fs.writeFileSync(path.join(swap, s, 'img', f + '.svg'), word(`${s} ${f}`)); fs.writeFileSync(path.join(swap, s, 'index.html'), `<!doctype html><title>x</title><body><figure id="one"><img id="i" src="img/a.svg" data-dark="img/a-dark.svg"></figure><figure id="two"><img id="j" src="img/b.svg"></figure><script>i.src = i.dataset.dark; window.read = [j.src, i.src].map(u => u.split('/').pop()).join();</script></body>`); }
    const sw = run([...SIDES.map(s => path.join(swap, s, 'index.html')), '--out', path.join(tmp, 'swap-out'), '--pack']); must(sw.code === 0, `swap: ${sw.out}`);
    const w = await serve(path.join(tmp, 'swap-out')), sp = H.watch(await (await browser.newContext()).newPage(), errs, ['packed, swapping: ', 'packed, swapping: '], /404/);   // markup asks for the file before any script can answer
    await sp.route(/new-dark/, async r => { await new Promise(ok => setTimeout(ok, 400)); await r.continue(); }); await sp.goto(w.url + 'index.html');
    const says = async () => { await sp.waitForTimeout(700); return sp.evaluate(async () => { const x = new XMLHttpRequest(); x.open('GET', document.getElementById('i').getAttribute('src'), false); x.send(); return x.responseText.replace(/<[^>]+>/g, ''); }); };
    must(await says() === 'after a-dark', 'a picture a script chose on load was replaced'); must(await sp.evaluate(() => window.read) === 'b.svg,a-dark.svg', `a script reads ${await sp.evaluate(() => window.read)}`);
    await sp.reload(); await sp.evaluate(() => { const i = document.getElementById('i'); i.src = 'img/a-dark.svg'; i.src = 'img/a.svg'; }); must(await says() === 'after a', 'the last pack to arrive won, not the last picture asked for');
    await sp.evaluate(() => document.getElementById('i').setAttribute('src', 'img/b.svg')); must(await says() === 'after b', 'setAttribute does not get a packed picture');
    // Pictures a script writes as markup, at load and later, in every form that names a file.
    const wrote = await sp.evaluate(async () => { const h = document.body.appendChild(document.createElement('div')); h.innerHTML = '<img src="img/b.svg"><img srcset="img/b.svg 1x,img/a.svg 2x"><picture><source srcset="img/b.svg"><img alt=""></picture><svg viewBox="0 0 9 9"><image href="img/b.svg" width="9" height="9"/></svg><video poster="img/b.svg"></video>'; await new Promise(ok => setTimeout(ok, 600)); return [[...h.querySelectorAll('img')].map(i => i.naturalWidth > 0), /^blob:/.test(h.querySelector('image').getAttribute('href')), /^blob:/.test(h.querySelector('video').poster)].flat(); });
    must(wrote.every(Boolean), `pictures written as markup: ${wrote}`);
    w.stop(); await sp.context().close();
    const p = await (await browser.newContext()).newPage(); await p.goto('file://' + path.join(dir, 'index.html')); await p.waitForTimeout(300);
    must(/over http only/.test(await p.locator('[role=alert]').innerText({ timeout: 2000 }).catch(() => '')), 'a packed page opened from disk does not say why its pictures are missing'); await p.context().close();
  })(), (async () => {   // over HTTP, because Chromium ignores a link's download attribute on file://
    const { url, stop } = await serve(OUT), p = await (await browser.newContext({ acceptDownloads: true })).newPage(); await p.goto(url + 'index.html');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#orders a[download]:visible')]);
    must(d && d.suggestedFilename() === 'order-path.svg', 'the page\'s own download link does not save its file');
    await p.context().close(); stop();
  })(), (async () => {
    const p = await open(path.join(tmp, 'same', 'index.html'), views[0], 'no changes');
    must(/^Nothing changed$/.test((await p.locator('.dgcmp-count').innerText()).trim()) && await p.locator('.dgcmp-head, .dgcmp-tx, .dgcmp-edge, .dgcmp-sw').count() === 0, 'a page with no changes has a mark, or does not say nothing changed');
    await p.context().close();
  })(), (async () => {
    const p = await open(path.join(tmp, 'bad-out', 'index.html'), views[3], 'hostile page', /Content Security Policy|violates the following/);
    await press(p, 'before'); await p.waitForTimeout(150);
    const x = await p.evaluate(() => ({ pwned: window.pwned, bad: document.querySelectorAll('[data-dgcmp-was] :is(script,iframe), [data-dgcmp-was] [onload], [data-dgcmp-was] [onerror]').length, wide: document.documentElement.scrollWidth - innerWidth }));
    must(x.pwned === undefined && !x.bad && x.wide <= 0, `hostile page: ${JSON.stringify(x)}`);
    must(await p.locator('img[src="before/img/gone.png"]:visible').count() === 1, 'the removed drawing is not shown in Before');
    must(await p.evaluate(() => document.documentElement.dataset.dgcmpTheme) === 'light', 'the marks are dark on a page that stays white on a dark device');
    must(!(await p.locator('#n').isVisible()), 'a new drawing still shows in Before');
    await press(p, 'after'); must(await p.evaluate(() => { const i = document.querySelector('#ob img'); return !!i && i.naturalWidth > 0 && !document.querySelector('object, embed[src]') && !/instead/.test(document.querySelector('#ob').textContent); }), 'a drawing in an <object> is not a plain picture');
    must(await p.locator('#n').isVisible() && !(await p.locator('img[src="before/img/gone.png"]').isVisible()), 'After does not come back');
    await p.context().close();
  })(), (async () => {
    const p = await open(path.join(tmp, 'paints-out', 'index.html'), views[0], 'paints'), fill = c => p.evaluate(c => getComputedStyle([...document.querySelectorAll(c)].find(e => e.getBoundingClientRect().width)).fill, c);
    const is = async (when, box, v) => { const got = [await fill('.box'), await fill('.v')]; must(got.join() === [box, v].join(), `styles, ${when}: ${got.join(' and ')}, want ${box} and ${v}`); };
    await is('After', 'rgb(0, 0, 200)', 'rgb(0, 0, 255)'); await press(p, 'before'); await is('Before', 'rgb(200, 0, 0)', 'rgb(255, 0, 0)');
    await p.evaluate(() => document.documentElement.dataset.theme = 'dark'); await is('Before, dark', 'rgb(200, 0, 0)', 'rgb(255, 0, 255)');
    await p.context().close();
  })(), (async () => {
    const p = await open(path.join(tmp, 'small-out', 'index.html'), views[0], 'small'), numbers = () => p.evaluate(() => [...document.querySelectorAll('ol > li')].filter(e => e.offsetWidth && !e.classList.contains('dgcmp-gone')).map(e => e.firstChild.textContent.trim()).join() + '|' + [...document.querySelectorAll('ol > li.dgcmp-gone')].filter(e => e.offsetWidth).map(e => getComputedStyle(e).counterIncrement + ' ' + getComputedStyle(e).listStyleType).join());
    must(await p.evaluate(() => document.querySelector('#mix > b') !== null && document.querySelector('#mix').lastChild.textContent === ' words.' && [...document.querySelectorAll('p')].filter(e => !e.closest('.dgcmp-ui')).length === 2), 'marking twins inside a paragraph broke the paragraph');
    const none = 'list-item 0 none'; let n = await numbers(); must(n === `Open,Bake,Close,Count the till money|${none}`, `the list in After: ${n}`);
    await press(p, 'before', 'h3'); must(!p.url().includes('#gone') && /before/.test(await p.locator('h3:visible').innerText()), 'the switch inside a link opened the link');
    await press(p, 'before'); n = await numbers(); must(n === `Open,Sweep,Bake,Close|${none}`, `the list in Before: ${n}`);
    await p.context().close();
  })(), (async () => {
    const p = await open(path.join(tmp, 'gave-out', 'index.html'), views[0], 'drawings that gave way'), shown = () => p.evaluate(() => [[...document.querySelectorAll('img.g')].filter(i => i.checkVisibility() && i.naturalWidth).length, getComputedStyle(document.querySelector('#keep .bx')).fill, [...document.querySelectorAll('li .bx')].filter(e => e.checkVisibility()).map(e => getComputedStyle(e).fill).join()].join(' | '));
    const green = 'rgb(0, 128, 0)'; let s = await shown(); must(s === `0 | ${green} | `, `After shows ${s}`);
    await press(p, 'before'); await p.waitForTimeout(100); s = await shown(); must(s === `5 | ${green} | rgb(255, 0, 0)`, `Before shows ${s}: want all 5 old drawings, each in its own colour`);
    await p.context().close();
  })(), (async () => {   // styles by id reach the old copies, and a page script that kept its pictures still gives Before the right theme's
    const at = path.join(tmp, 'ids'), word = f => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100" width="300"><text x="9" y="50">${f}</text></svg>`;
    for (const s of SIDES) { fs.mkdirSync(path.join(at, s, 'img'), { recursive: true }); for (const f of ['a', 'a-dark', 'g', 'g-dark', 'l', 'l-dark']) fs.writeFileSync(path.join(at, s, 'img', f + '.svg'), word(f === 'l-dark' ? 'same' : `${s} ${f}`));
      const themed = (f, at) => `<img src="img/${f}.svg" data-light="img/${f}.svg" data-dark="img/${f}-dark.svg" ${at}>`;
      fs.writeFileSync(path.join(at, s, 'index.html'), `<!doctype html><title>x</title><style>#flow{width:200px;border:4px solid red}#flow .d{display:none}#lead{font-size:40px;color:red}main p{letter-spacing:1px}[data-theme=dark] body{background:#111}</style><style media="print">#lead,#flow{display:none}</style><body><main><p id="lead">One word ${s} it</p><figure id="flow"><img class="l" src="img/l.svg"><img class="d" src="img/l-dark.svg"></figure><figure id="t">${themed('a', 'id="a"')}</figure>${s === 'before' ? `<figure id="gone">${themed('g', 'id="g"')}</figure>` : ''}<p>End</p></main><script>const all = [...document.querySelectorAll('img[data-dark]')]; window.go = t => { document.documentElement.dataset.theme = t; all.forEach(i => i.src = i.dataset[t]); };</script></body>`); }
    for (const pack of [false, true]) {
      const tag = `styles by id${pack ? ', packed' : ''}`, old = path.join(at, 'before', 'index.html'), dir = path.join(tmp, 'ids-out' + (pack ? '-pack' : ''));
      if (pack) fs.writeFileSync(old, fs.readFileSync(old, 'utf8').replace('color:red}', 'color:blue}').replace('spacing:1px', 'spacing:3px').replace('</style>', '@keyframes in{to{opacity:1}}#lead{opacity:0;animation:in .01s forwards}</style>')
        .replace('</main>', `<p id="x&#13;])&#123;&#125;&#125;body&#123;display:none&#125;">Gone</p></main>`).replace('</style>', '#x\\d \\]\\)\\{\\}\\}body\\{display\\:none\\}{top:0}</style>'));   // and with old styles of its own
      const r = run([...SIDES.map(s => path.join(at, s, 'index.html')), '--out', dir, ...(pack ? ['--pack'] : [])]); must(r.code === 0, `${tag}: ${r.out}`);
      const w = await serve(dir), p = H.watch(await (await browser.newContext()).newPage(), errs, [tag + ': ', tag + ': ']); await p.goto(w.url + 'index.html'); await p.waitForTimeout(400); await press(p, 'before'); await p.waitForTimeout(200);
      const look = () => p.evaluate(() => { const on = q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()), f = on('figure[data-dgcmp-id="flow"]')[0], l = getComputedStyle(on('p[data-dgcmp-id="lead"]')[0]); return [f.offsetWidth, on('figure[data-dgcmp-id="flow"] img').length, l.fontSize, l.letterSpacing, l.color, l.opacity, ...on('img[data-dark]').map(i => i.src.split('/').slice(-3).join('/'))].join(' '); });
      const want = d => `208 1 40px ${pack ? '3px rgb(0, 0, 255)' : '1px rgb(255, 0, 0)'} 1 before/img/a${d}.svg before/img/g${d}.svg`;
      for (const [t, d] of [['', ''], ['dark', '-dark'], ['light', '']]) { if (t) { await p.evaluate(t => window.go(t), t); await p.waitForTimeout(400); } const s = await look(); must(s === want(d), `${tag}, ${t || 'at first'}: Before shows ${s}, want ${want(d)}`); }
      await p.context().close(); w.stop();
    }
  })(), (async () => {   // slips in the old page's CSS, groups only one of may be on, and a byte order mark as the only word on the encoding
    const at = path.join(tmp, 'slips'), css = { before: ['.k{font-size:40px}} .lost{color:red} .j{color:rgb(0, 0, 255)', '.k{b:url(x")}}body{display:none}b{c:")}'], after: ['', ''] };
    const item = (n, t, on) => `<li><input type="radio" name="q" value="${n}"${on ? ' checked' : ''}> ${t}</li>`, more = (t, on) => `<details name="a"${on ? ' open' : ''}><summary>${t}</summary><p>Inside of ${t}</p></details>`;
    for (const s of SIDES) { const old = s === 'before'; fs.mkdirSync(path.join(at, s), { recursive: true });
      fs.writeFileSync(path.join(at, s, 'index.html'), `\ufeff<!doctype html><title>x</title>${css[s].map(t => `<style>${t}</style>`).join('')}<body><p class="k j lost">One word ${s} caf\u00e9</p><ul>${old ? item(1, 'First choice here', true) : ''}${item(2, 'Second choice here', !old)}</ul><p>Between them</p>${old ? more('Old part', true) : ''}${more('Part that stays', !old)}</body>`); }
    const r = run([...SIDES.map(s => path.join(at, s, 'index.html')), '--out', path.join(tmp, 'slips-out')]); must(r.code === 0 && /note: Not used in Before[^\n]*a style block of the old page/.test(r.out), `slips: ${r.out}`);
    const w = await serve(path.join(tmp, 'slips-out')), p = H.watch(await (await browser.newContext()).newPage(), errs, ['slips: ', 'slips: ']); await p.goto(w.url + 'index.html'); await p.waitForTimeout(200);
    const look = () => p.evaluate(() => { const on = q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()), k = on('p.k')[0], c = k && getComputedStyle(k); return [document.characterSet, k && k.innerText.includes('caf\u00e9'), c && c.fontSize, c && c.color, on('input:checked').map(e => e.value), on('details[open]').map(e => e.querySelector('summary').innerText)].join(' '); });
    let s = await look(); must(s === 'UTF-8 true 16px rgb(0, 0, 0) 2 Part that stays', `slips, After: ${s}`);
    await press(p, 'before'); await p.waitForTimeout(100); s = await look(); must(/^UTF-8 true 40px rgb\(0, 0, 255\) 1(,2)? Old part(,Part that stays)?$/.test(s), `slips, Before: ${s}`);
    await press(p, 'after'); await p.waitForTimeout(100); s = await look(); must(s === 'UTF-8 true 16px rgb(0, 0, 0) 2 Part that stays', `slips, After again: ${s}`);
    await p.context().close(); w.stop();
  })(), (async () => {   // comments that end early for a browser: the policy still comes before anything that loads
    let hits = 0; const far = require('http').createServer((q, r) => { hits++; r.end(); }); await new Promise(ok => far.listen(0, '127.0.0.1', ok));
    const at = path.join(tmp, 'early'), load = `<img src="http://127.0.0.1:${far.address().port}/x.png">`; fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'old.html'), '<p>One word here now</p>');
    for (const [i, pre] of [`<!-->${load} -->`, `<!-- x --!>${load}<!-- -->`, `\u00a0${load}`].entries()) {
      fs.writeFileSync(path.join(at, 'new.html'), `${pre}<!doctype html><p>One word there now</p>`); const out = path.join(tmp, `early-out${i}`), r = run([path.join(at, 'old.html'), path.join(at, 'new.html'), '--out', out]); must(r.code === 0, `early: ${r.out}`);
      const p = await (await browser.newContext()).newPage(); await p.goto('file://' + path.join(out, 'index.html')); await p.waitForTimeout(200); must(await p.locator('.dgcmp-bar').count() === 1 && hits === 0, `a page that starts with ${pre} asked the network`); await p.context().close();
    }
    far.close();
  })()]);
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  H.finish(errs, 'ok: compare.js marks every case of its example, at 1280 and 390 px, light and dark; no changes and hostile pages pass');
});
