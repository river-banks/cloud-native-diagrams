// Check the page templates (pages/, built by page.js) in a real browser. Fails on:
//   a page error or a placeholder left in the page; a diagram shown under 85% of its drawn width at a 1440 px
//   window (the locator in layout D is exempt: it is marked data-locator and only finds the place);
//   a .dg box without exactly two top-level twins, or any <svg> nested inside a diagram (page code must be able
//   to select the diagrams alone); a badge outside its .node; a theme toggle that does not swap page and drawing
//   together, or that redraws (the twins must be the same elements, unchanged); Auto not following the device;
//   layout A not showing the whole drawing at load (no scroll, also with step 1 in the reading band); faded text
//   (a box or label not lit) under 4.5:1 on what is under it, in either theme;
//   more than two font families loaded, or IBM Plex Sans missing on a Clear page; an accent colour with a hue in
//   150-260 or 15-40 (design-with-mobbin), in either theme; sideways page scroll at phone width (390 px), also with
//   the Download menu open;
//   no Download menu beside the toggle, or a menu item that does not save its file: each of the four (PNG / SVG,
//   light / dark) must give `<model id>[-dark].png|svg`, not empty, the PNG at 2x the drawing's size with the
//   twin's ground under it, the SVG standalone with its fonts embedded; with a claude.ai `downloads` capability on
//   the page (window.claude, stubbed) the file must go through downloads.save and not through a download link.
//   Layout E also fails on: an empty "What moves" cell (also on a copy of lab-access with most line labels taken
//   off); a line label rendered under 12 px at a 1024 px window; a table wider than its box at 390 px.
//   node check-pages.js [OUTDIR]      every layout x every offered look on incident-response, and the six layouts on
//                                     lab-access and the wide kubernetes-platform drawing; with OUTDIR it keeps the pages
//   --help prints this.
require('./cli.js').help(module);
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), H = require('./harness.js');
const { LAYOUTS, build, drawer, fonts } = require('./page.js');
const LOOKS = ['clear', 'sketch', 'blueprint', 'iso', 'dark', 'infographic'];
// incident-response (numbered steps) in every look, lab-access (named flows; not in the public copy) and the wide
// kubernetes-platform drawing in Clear.
const RUNS = [['incident-response', LOOKS], ['lab-access', ['clear']], ['kubernetes-platform', ['clear']]]
  .filter(([id]) => fs.existsSync(path.join(__dirname, 'examples', id + '.json')));
const keep = process.argv[2], dir = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'diagram-pages-'));
fs.mkdirSync(dir, { recursive: true });

// An accent's hue if it is a colour (greys carry none) inside 150-260 or 15-40 (design-with-mobbin), else null.
const badHue = css => {
  const m = css.trim().match(/^#([0-9a-f]{6})$/i); if (!m) return null;
  const [r, g, b] = H.CHK.rgb(m[0]).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0 || d / (1 - Math.abs(mx + mn - 1)) < .15) return null;
  const h = ((mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  return (h >= 150 && h <= 260) || (h >= 15 && h <= 40) ? Math.round(h) : null;
};
// A PNG's size and the colour of its first pixel (the first row's first pixel is stored raw under every filter).
function pngInfo(buf) {
  if (buf.length < 33 || buf.toString('latin1', 1, 4) !== 'PNG') return null;
  const idat = [];
  for (let o = 8; o + 8 <= buf.length;) { const len = buf.readUInt32BE(o); if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len)); o += 12 + len; }
  let first = null;
  try { const raw = zlib.inflateSync(Buffer.concat(idat)); first = [raw[1], raw[2], raw[3], buf[25] === 6 ? raw[4] : 255]; } catch (e) {}
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), first };
}

// One page: layout L of the look tw (drawn by D), every check above; false if it could not be built.
async function onePage(D, id, look, tw, L, errs) {
  const where = `${id} ${L.id} ${L.name} / ${look}`, fail = m => errs.push(`${where}: ${m}`);
  let html;
  try { html = build(L, tw, tw.model, null, 'light', await D.fontFaces(fonts(tw, L).set)); }
  catch (e) { fail(e.message); return false; }
  const file = path.join(dir, `${id}-${L.id}-${look}.html`), url = 'file://' + file;
  fs.writeFileSync(file, html);
  const ctx = await H.context(D.browser, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' }), pe = [];
  const p = H.watch(await ctx.newPage(), pe), size = (width, height) => p.setViewportSize({ width, height });
  const twins = () => p.evaluate(() => { window.__twins = [...document.querySelectorAll('.dg > svg')]; });
  await H.go(p, url);
  const state = () => p.evaluate(() => {
    const dgs = [...document.querySelectorAll('.dg')], kids = d => [...d.querySelectorAll(':scope > svg')];
    return {
      shown: dgs.map(d => kids(d).filter(s => s.getBoundingClientRect().width > 0).map(s => s.getAttribute('class'))),
      pageDark: CHK.lum(getComputedStyle(document.body).backgroundColor) < .2,
      sizes: dgs.map(d => [d.dataset.dg, d.closest('[data-locator]') ? null : d.getBoundingClientRect().width / +d.dataset.w]),
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent'),
      sig: dgs.map(d => kids(d).map(s => s.outerHTML.length).join('/')).join(' '),
    };
  });
  const s0 = await state();
  await twins();
  const st = await p.evaluate(() => {
    const q = s => document.querySelectorAll(s);
    return {
      twins: [...q('.dg')].map(d => d.querySelectorAll(':scope > svg').length), nested: q('.dg svg svg').length, notTwin: q('svg').length - q('.dg > svg').length,
      stray: [...q('.dg .badge')].filter(b => !b.closest('.node') && !b.closest('.key')).length,
      left: (document.documentElement.outerHTML.match(/<!--[A-Z]+(:\w+)?-->|@theme (light|dark)/) || [])[0] || '',
      fams: [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, '')))],
      toggle: q('.dg-theme button').length, narrow: [...q('.cards .note')].filter(n => n.getBoundingClientRect().width < 200).length,
    };
  });
  if (L.id === 'A') {
    // Complete at rest: at load, with no scroll, nothing in the drawing is faded below how it is drawn.
    const rest = async why => {
      const r = await p.evaluate(() => {
        const dg = document.querySelector('.dg'), dim = e => +getComputedStyle(e).opacity < +(e.getAttribute('opacity') || 1) - 1e-3;
        return { faded: [...dg.querySelectorAll('.node,.edge-label')].filter(e => dim(e) || [...e.querySelectorAll('*')].some(dim)).length, focus: dg.classList.contains('focus'),
          lit: document.querySelectorAll('.step.on').length, first: document.querySelector('.step')?.getBoundingClientRect().top ?? 0 };
      });
      if (r.faded || r.focus || r.lit) fail(`${why}, no scroll: ${r.faded} boxes or labels faded, ${r.lit} steps lit (the whole drawing must show at rest)`);
      return r;
    };
    const r0 = await rest('at load');
    // Again with the window sized so the first step card sits in the reading band at load.
    await size(1440, Math.round(r0.first / .66)); await p.reload(); await H.settle(p, 400);
    await rest('at load with step 1 in the reading band');
    // ...and scrolling still drives it: step 2's card in the band lights step 2; back at the top the drawing is whole.
    await size(1440, 900); await p.waitForTimeout(100);
    await p.evaluate(() => { const r = document.querySelectorAll('.step')[1].getBoundingClientRect(); scrollBy(0, r.top + r.height / 2 - innerHeight * .66); });
    await p.waitForTimeout(400);
    const lit = await p.evaluate(() => ({ on: [...document.querySelectorAll('.step.on')].map(s => s.dataset.i).join(), focus: document.querySelector('.dg').classList.contains('focus') }));
    if (lit.on !== '1' || !lit.focus) fail(`scrolling step 2's card into the reading band lit steps [${lit.on}] (focus ${lit.focus}), not step 2`);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400);
    await rest('scrolled back to the top');
    await size(1440, 900); await p.reload(); await H.settle(p); await twins();
  }
  if (pe.length) fail('page errors: ' + pe.slice(0, 3).join(' | '));
  if (st.left) fail(`placeholder ${st.left} left in the page`);
  if (st.twins.some(t => t !== 2)) fail(`a .dg box without exactly two twins: ${st.twins}`);
  if (st.nested) fail(`${st.nested} <svg> nested inside a diagram`);
  if (st.notTwin) fail(`${st.notTwin} <svg> on the page that are not diagram twins`);
  if (st.stray) fail(`${st.stray} badges outside their .node`);
  if (st.toggle !== 3) fail('no Light / Dark / Auto toggle');
  if (st.narrow) fail(`${st.narrow} note cards squeezed under 200 px wide`);
  if (st.fams.length > 2) fail(`${st.fams.length} font families loaded: ${st.fams.join(', ')}`);
  if (look === 'clear' && !st.fams.includes('IBM Plex Sans')) fail(`IBM Plex Sans is not loaded (${st.fams.join(', ')})`);
  s0.sizes.filter(x => x[1] !== null && x[1] < .85 - 1e-3).forEach(([k, v]) => fail(`diagram ${k} shown at ${Math.round(v * 100)}% of its drawn width at 1440 px`));
  if (s0.shown.some(x => x.join() !== 'dg-l') || s0.pageDark) fail('light page does not show the light twin');
  { const h = badHue(s0.accent); if (h !== null) fail(`light: accent ${s0.accent.trim()} has hue ${h}`); }
  for (const [t, want, why, media] of [['dark', 'dg-d', 'toggle to Dark'], ['light', 'dg-l', 'toggle back to Light'], ['auto', 'dg-l', 'Auto on a light device'], [0, 'dg-d', 'Auto on a dark device', 'dark']]) {
    if (media) await p.emulateMedia({ colorScheme: media }); else await H.theme(p, t);
    const s = await state(), h = badHue(s.accent);
    if (s.shown.some(x => x.join() !== want) || s.pageDark !== (want === 'dg-d')) fail(`${why}: shows ${JSON.stringify(s.shown)}, page ${s.pageDark ? 'dark' : 'light'}`);
    if (s.sig !== s0.sig) fail(`${why}: the drawing changed (a theme change must not redraw)`);
    if (h !== null) fail(`${why}: accent ${s.accent.trim()} has hue ${h}, inside 150-260 or 15-40`);
  }
  // Focus keeps words readable: light one box, then every faded box or label's text keeps 4.5:1 on what is
  // actually under it (the shapes under three points across the text, composited over the drawing's ground).
  await size(1440, 3000); await p.waitForTimeout(100);
  for (const t of ['light', 'dark']) {
    await H.theme(p, t);
    await p.evaluate(() => { const dg = [...document.querySelectorAll('.dg')].find(d => !d.closest('[data-locator]')); window.__lit = dg; DG.light(dg, { nodes: [dg.querySelector('.node[data-id]').dataset.id] }); });
    await p.waitForTimeout(400);
    const res = await p.evaluate(() => {
      const { rgb, ratio, over } = CHK, dg = window.__lit, svg = DG.shown(dg), ground = rgb(getComputedStyle(document.documentElement).getPropertyValue('--dg-ground'));
      const alpha = (el, a) => { for (let e = el; e && e !== dg.parentElement; e = e.parentElement) a *= +getComputedStyle(e).opacity; return a; };
      // The colour under a point: every painted shape there (not text), bottom up, over the ground.
      const under = (x, y) => {
        let c = ground;
        for (const e of document.elementsFromPoint(x, y).reverse()) {
          if (!svg.contains(e) || e === svg || e.closest('text') || !(e instanceof SVGGeometryElement)) continue;
          const cs = getComputedStyle(e), fill = cs.fill !== 'none' && !/url\(/.test(cs.fill), paint = fill ? cs.fill : cs.stroke, col = rgb(paint);
          if (col && !/url\(/.test(paint) && paint !== 'none') c = over(col, alpha(e, +(fill ? cs.fillOpacity : cs.strokeOpacity)), c);
        }
        return c;
      };
      const texts = [...svg.querySelectorAll(':is(.node,.edge-label):not(.on) text')].filter(t => t.textContent.trim() && !t.closest('.badge'));
      const out = [], seen = new Set(), sb = dg.closest('.dg-scroll'), left0 = sb ? sb.scrollLeft : 0;
      // A drawing wider than its box scrolls sideways: measure each stretch in turn.
      for (let pass = 0; pass < 20; pass++) {
        const clip = (sb || dg).getBoundingClientRect();
        for (const t of texts) {
          const r = t.getBoundingClientRect(), y = r.top + r.height / 2, cs = getComputedStyle(t), f = rgb(cs.fill);
          if (seen.has(t) || !f) continue;
          const a = alpha(t, +cs.fillOpacity); let worst = 99;
          for (const fx of [.25, .5, .75]) {
            const x = r.left + r.width * fx;
            if (x >= clip.left && x <= clip.right && y >= 0 && y <= innerHeight) { const u = under(x, y); worst = Math.min(worst, ratio(over(f, a, u), u)); }
          }
          if (worst === 99) continue; seen.add(t);
          if (worst < 4.5) out.push(`"${t.textContent.trim().slice(0, 24)}" ${worst.toFixed(2)}:1`);
        }
        if (!sb || sb.scrollLeft + sb.clientWidth >= sb.scrollWidth - 1) break;
        sb.scrollLeft += sb.clientWidth * .8;
      }
      if (sb) sb.scrollLeft = left0;
      // Texts a crop leaves outside the drawing's view are not on show and need no measuring.
      const box = svg.getBoundingClientRect(), total = texts.filter(t => { const r = t.getBoundingClientRect(), x = r.left + r.width / 2 - box.left + (sb ? sb.scrollLeft : 0), y = r.top + r.height / 2; return x >= 0 && x <= box.width && y >= box.top && y <= box.bottom; }).length;
      const logoText = [...svg.querySelectorAll('.node:not(.on) .badge text')].filter(t => t.textContent.trim() && alpha(t, 1) > .2).length;
      const plates = [...svg.querySelectorAll('.edge-label:not(.on) > rect:first-child')].filter(r => alpha(r, 1) < .999).length;
      DG.light(dg);
      return { out, seen: seen.size, total, plates, logoText };
    });
    if (res.out.length) fail(`${t}: ${res.out.length} faded labels under 4.5:1 on what is under them while a box is lit: ${res.out.slice(0, 3).join(', ')}`);
    if (res.logoText) fail(`${t}: ${res.logoText} words drawn inside a faded box's logo stay at full strength (they must fade with the logo)`);
    if (res.plates) fail(`${t}: ${res.plates} faded line labels lost their plate (it must stay so the words sit on a clear patch)`);
    if (res.seen < res.total) fail(`${t}: only ${res.seen} of the ${res.total} faded labels on show could be measured`);
  }
  await size(1440, 900); await p.waitForTimeout(100);
  await H.theme(p, 'auto');
  if (!await p.evaluate(() => { const now = [...document.querySelectorAll('.dg > svg')]; return now.length === window.__twins.length && now.every((s, i) => s === window.__twins[i]); }))
    fail('the twins were replaced during theme changes (a theme change must not redraw)');
  // The Download menu: beside the toggle, and every item saves its file through a download link here.
  const menu = await p.evaluate(() => {
    const tg = document.querySelector('.dg-theme'), dl = document.querySelector('.dg-dl');
    return { dl: !!dl, beside: !!(tg && dl && tg.parentElement === dl.parentElement && tg.parentElement.classList.contains('dg-tools')),
      items: [...document.querySelectorAll('.dg-dl-menu button')].map(b => b.textContent).join() };
  });
  const files = ['png', 'png', 'svg', 'svg'].map((k, i) => [k, i % 2 ? 'dark' : 'light', `${tw.model.id}${i % 2 ? '-dark' : ''}.${k}`]);
  if (!menu.dl || !menu.beside) fail(`no Download menu beside the Light / Dark / Auto toggle`);
  else if (menu.items !== 'PNG, light,PNG, dark,SVG, light,SVG, dark') fail(`Download menu items are [${menu.items}], not PNG and SVG in light and dark`);
  else {
    await p.click('.dg-dl summary');
    for (const [i, [kind, theme, want]] of files.entries()) {
      const T = tw[theme], dl = `Download ${kind} ${theme}`;
      let got;
      try { [got] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click(`.dg-dl-menu button >> nth=${i}`)]); }
      catch (e) { fail(`${dl}: no file (${(await p.textContent('.dg-dl-say')) || e.message.split('\n')[0]})`); continue; }
      if (got.suggestedFilename() !== want) fail(`${dl}: saved as ${got.suggestedFilename()}, not ${want}`);
      const buf = fs.readFileSync(await got.path());
      if (!buf.length) { fail(`${dl}: empty file`); continue; }
      if (kind === 'png') {
        const info = pngInfo(buf), bg = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(T.bg).trim()) && H.CHK.rgb(T.bg);
        if (!info) { fail(`${dl}: not a PNG`); continue; }
        if (info.w !== Math.round(T.w * 2) || info.h !== Math.round(T.h * 2)) fail(`${dl}: ${info.w}x${info.h}, not 2x the drawing (${T.w * 2}x${T.h * 2})`);
        // The ground is filled under the drawing: the corner is opaque, and on a look that paints no backdrop
        // of its own (Clear) it is the ground itself.
        if (!info.first || info.first[3] !== 255) fail(`${dl}: corner is transparent (the ground was not filled)`);
        else if (look === 'clear' && bg && info.first.slice(0, 3).some((v, j) => Math.abs(v - bg[j]) > 3)) fail(`${dl}: corner is rgb(${info.first.slice(0, 3)}), not the twin's ground ${T.bg}`);
      } else {
        const t = buf.toString('utf8'), has = a => new RegExp(`<svg\\b[^>]*\\s${a}"`).test(t);
        if (!/^<\?xml[^>]*>\s*<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(t)) fail(`${dl}: not a standalone SVG`);
        if (!has(`width="${T.w}`) || !has(`height="${T.h}`)) fail(`${dl}: not sized ${T.w}x${T.h}`);
        if (!/@font-face/.test(t)) fail(`${dl}: fonts not embedded`);
      }
    }
    await p.mouse.click(3, 890); await p.waitForTimeout(50);
    if (await p.evaluate(() => document.querySelector('.dg-dl').open)) fail('the Download menu stays open after a click elsewhere');
  }
  if (L.id === 'E') {
    // The path cell spans its rows, so later rows start with a From cell: every non-path cell of one kind must
    // look the same on every row, and only path cells are bold (a td:first-child rule would break both).
    const t = await p.evaluate(() => {
      const odd = [], seen = {}, txt = td => td.textContent.trim();
      document.querySelectorAll('#tbody td:not(.path)').forEach(td => {
        const cs = getComputedStyle(td), look = `${cs.fontWeight} ${cs.paddingLeft} ${cs.whiteSpace}`, k = td.className;
        if (+cs.fontWeight >= 800) odd.push(`"${txt(td)}" (${k}) is bold like a path cell`);
        if (seen[k] === undefined) seen[k] = look;
        else if (seen[k] !== look) odd.push(`"${txt(td)}" (${k}) reads ${look}, not ${seen[k]} like its column's first cell`);
      });
      return { blank: [...document.querySelectorAll('#tbody td.what')].filter(td => !txt(td)).length, odd };
    });
    if (t.blank) fail(`${t.blank} empty "What moves" cells`);
    if (t.odd.length) fail(`table rows styled unlike each other: ${t.odd.slice(0, 3).join('; ')}`);
    await size(1024, 900); await p.waitForTimeout(100);
    const small = await p.evaluate(() => [...document.querySelectorAll('.dg > svg')].filter(s => s.getBoundingClientRect().width).flatMap(svg => {
      const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
      return [...svg.querySelectorAll('.edge-label text')].map(t => [t.textContent, parseFloat(getComputedStyle(t).fontSize) * k]).filter(x => x[1] < 12 - 1e-3).map(([s, px]) => `"${s}" ${px.toFixed(1)} px`);
    }));
    if (small.length) fail(`line labels under 12 px at 1024 px wide: ${small.slice(0, 3).join(', ')}${small.length > 3 ? ` and ${small.length - 3} more` : ''}`);
  }
  if (look === 'clear' || L.id === 'E') {
    await size(390, 800); await p.waitForTimeout(100);
    const ox = await H.sideways(p);
    if (ox > 0) fail(`page scrolls sideways by ${ox} px at 390 px wide`);
    if (menu.dl) {
      await p.evaluate(() => { scrollTo(0, 0); document.querySelector('.dg-dl').open = true; }); await p.waitForTimeout(50);
      const m = await p.evaluate(() => { const r = document.querySelector('.dg-dl-menu').getBoundingClientRect(); return { ox: document.documentElement.scrollWidth - innerWidth, l: r.left, r: r.right }; });
      if (m.ox > 0) fail(`page scrolls sideways by ${m.ox} px at 390 px wide with the Download menu open`);
      if (m.l < 0 || m.r > 390) fail(`the open Download menu runs off the screen at 390 px wide (${Math.round(m.l)} to ${Math.round(m.r)} px)`);
    }
    const wide = L.id !== 'E' ? 0 : await p.evaluate(() => [...document.querySelectorAll('table')].filter(t => t.getBoundingClientRect().width > t.parentElement.clientWidth + 1 || t.parentElement.scrollWidth > t.parentElement.clientWidth + 1).length);
    if (wide) fail(`${wide} tables wider than their box at 390 px wide`);
  }
  await ctx.close();
  // Inside claude.ai: with a `downloads` capability on the page, the file goes through downloads.save only.
  if (look === 'clear') {
    const c2 = await H.context(D.browser, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
    await c2.addInitScript(() => { window.__saved = []; window.claude = { use: async n => n === 'downloads' ? { save: async ({ filename, data }) => { window.__saved.push([filename, data.size, data.type]); } } : null }; });
    const q = await c2.newPage(); let links = 0;
    q.on('download', () => links++);
    await q.goto(url); await q.click('.dg-dl summary');
    for (let i = 0; i < 4; i++) await q.click(`.dg-dl-menu button >> nth=${i}`), await q.waitForFunction(k => window.__saved.length > k, i, { timeout: 15000 }).catch(() => {});
    const saved = await q.evaluate(() => window.__saved), say = await q.textContent('.dg-dl-say'), want = files.map(f => f[2]);
    if (saved.map(x => x[0]).join() !== want.join() || saved.some(x => !x[1])) fail(`with the downloads capability, saved [${saved.map(x => `${x[0]} ${x[1]} B`)}], not ${want.join(', ')}`);
    if (links) fail(`with the downloads capability, ${links} files also went through a download link`);
    if (say !== `Saved ${want[3]}`) fail(`with the downloads capability, the menu says "${say}", not "Saved ${want[3]}"`);
    await c2.close();
  }
  return true;
}
H.run(async () => {
  const errs = [];
  let n = 0;
  for (const [id, looks] of RUNS) {
    const D = await drawer(path.join(__dirname, 'examples', id + '.json')), browser = D.browser;
    for (const look of looks) {
      const tw = await D.draw(look);
      for (const L of LAYOUTS) if (await onePage(D, id, look, tw, L, errs)) n++;
      // Layout E on a model whose lines mostly have no label: every "What moves" cell must still say something.
      if (id === 'lab-access') {
        const M = JSON.parse(JSON.stringify(tw.model)), seen = new Set(), bare = m => errs.push(`${id} E bare labels / ${look}: ${m}`);
        M.edges.forEach((e, i) => { if (e.f && (e.f === 'egress' || seen.has(e.f))) delete e.l; if (e.f) seen.add(e.f); if (i % 3 === 0) e.dash = true; });
        // An unlabelled line into the same box as the flow's labelled first line must borrow that line's label.
        const DM = require('./model.js'), first = M.edges.find(e => e.f === 'api' && e.l), [a0, b0] = DM.ends(M, first);
        const other = M.nodes.find(n => n.id !== a0.id && n.id !== b0.id);
        M.edges.push({ from: other.id, to: b0.id, f: 'api' });
        const want = [other.t, b0.t, DM.label(first)].join(' | '), E = LAYOUTS.find(l => l.id === 'E'), file = path.join(dir, `${id}-E-${look}-bare.html`);
        fs.writeFileSync(file, build(E, tw, M, null, 'light', await D.fontFaces(fonts(tw, E).set)));
        const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await p.goto('file://' + file);
        const rows = await p.evaluate(() => [...document.querySelectorAll('#tbody tr')].map(r => ['from', 'to', 'what'].map(c => r.querySelector('td.' + c).textContent.trim())));
        const cells = await p.evaluate(() => [...document.querySelectorAll('#tbody td.what')].map(td => td.textContent.trim())), kind = cells.find(c => /^(solid|dashed|dotted) line/.test(c));
        if (!cells.length || cells.some(c => !c)) bare(`${cells.filter(c => !c).length} of ${cells.length} "What moves" cells empty`);
        if (!rows.some(r => r.join(' | ') === want)) bare(`no row "${want}" (an unlabelled line borrows the label of its flow's line into the same box)`);
        // A line with nothing to borrow says its flow's name, with ", async or batch" when it is dashed; never a bare line kind.
        const names = Object.values(M.flows || {}).map(f => f.t);
        if (kind) bare(`a "What moves" cell says only its line kind ("${kind}") where the flow has a name`);
        if (!cells.some(c => names.includes(c)) || !cells.some(c => names.some(t => c === `${t}, async or batch`))) bare(`unlabelled lines with nothing to borrow do not fall back to their flow's name (plain, and with ", async or batch" when dashed)`);
        await p.close();
      }
    }
    errs.push(...D.errs);
    await browser.close();
  }
  if (!keep) fs.rmSync(dir, { recursive: true, force: true });
  H.finish(errs, `ok: ${n} pages (${LAYOUTS.length} layouts x ${LOOKS.length} looks, plus the layouts on ${RUNS.slice(1).map(r => r[0]).join(' and ')}): twins swap with the theme without a redraw, every diagram at 85% or more of its drawn width at 1440 px, every Download menu item saves its file`);
});
