// Render every style x every example in picker.html and fail on anything broken.
//   node check.js            check only
//   node check.js shots/     also save one PNG per style x example into shots/
//   node check.js --thumbs   also rewrite thumbs/: one PNG per style and contact-sheet.png (the plugin shows these)
//   node check.js --thumbs-only   only rewrite thumbs/ (fails on page errors, skips every other check; the public build
//                                 uses it because scripts/check already runs the full check)
//   node check.js --page OTHER.html [--style clear] [shots/]   the same checks on another page of models
// Fails on: page errors, text that cannot shrink to fit its box, a node badge that drew nothing,
// a style that renders no shapes, horizontal page scroll on a phone, a diagram with no accessible
// title and description, a style whose text is under 4.5:1 or whose lines and zone edges are under 3:1
// against what they sit on, a main path that looks the same as other lines in greyscale, any text under
// 12 px (node titles and sub-lines, tags, key, zone and line labels: STANDARD rule 8, no exemptions),
// and a line label with no clear spot (it would sit on a box, a zone title or another label; in the
// isometric style on a block, a standing badge, a plate title or another label), naming what it sits on.
// With shots/ it also saves a greyscale copy of each style (<example>-<style>-grey.png) to look at.
//   --help prints this.
const { help, opt } = require('./cli.js'); help(module);
const path = require('path'), DM = require('./model.js'), H = require('./harness.js');

H.run(async () => {
  // --page FILE checks another page built like picker.html (testsets/check.py builds one from a test set); --style ID only that style.
  const argv = process.argv.slice(2), pageArg = opt(argv, 'page'), only = opt(argv, 'style') || null;
  const file = 'file://' + (pageArg ? path.resolve(pageArg) : path.join(__dirname, 'picker.html'));
  const thumbsOnly = argv.includes('--thumbs-only'), thumbs = thumbsOnly || argv.includes('--thumbs');
  const shots = argv.find(a => a !== '--thumbs' && a !== '--thumbs-only');
  const browser = await H.launch(), errs = [];
  const page = H.watch(await browser.newPage({ viewport: { width: 1600, height: 1000 } }), errs, ['page error: ', 'console: ']);
  await page.goto(file);
  const styles = await page.evaluate(only => STYLES.map(s => s.id).filter(s => !only || s === only), only);
  if (thumbsOnly) { await writeThumbs(page, file, styles); await browser.close(); return H.finish(errs); }
  const { examples, withSteps, all } = await page.evaluate(() => ({ examples: EXAMPLES.map(m => m.id), withSteps: EXAMPLES.filter(m => m.edges.some(e => e.step)).map(m => m.id),
    all: STYLES.flatMap(s => [s, Object.assign(themeStyle(s, 'dark'), { id: s.id + ' (dark)' })]) }));
  // Contrast, from the style tokens (WCAG 2.2: 4.5:1 for text, 3:1 for lines and shapes that carry meaning).
  const cr = DM.contrast, solid = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  for (const S of all) {
    const need = (what, a, b, min) => solid(a) && solid(b) && cr(a, b) < min && errs.push(`${S.id}: ${what} ${a} on ${b} is ${cr(a, b).toFixed(2)}:1, needs ${min}:1`);
    const nodeBg = solid(S.node.fill) ? S.node.fill : S.bg, hot = S.edge.hot;
    need('text', S.ink, S.bg, 4.5); need('role text', S.sub, S.bg, 4.5); need('text in boxes', S.ink, nodeBg, 4.5); need('role text in boxes', S.sub, nodeBg, 4.5);
    need('lines', S.edge.c, S.bg, 3); if (hot) need('main path', [hot.c, hot.under].filter(solid).sort((a, b) => cr(b, S.bg) - cr(a, S.bg))[0], S.bg, 3);
    for (const [name, c] of Object.entries(DM.flowHues(S.bg))) need(`${name} flow`, c, S.bg, 3);
    for (const [c, p] of Object.entries(S.pal)) if (p.stroke) {
      need(`${c} zone edge`, p.stroke, p.fill || S.zone.fill || S.bg, 3);
      if (S.zone.mode === 'header') need(`${c} zone title`, '#ffffff', p.stroke, 3);
    }
    // Greyscale: the main path has to stand out by width or lightness, not by hue alone.
    const h = hot || { c: S.edge.c, sw: S.edge.sw * 1.9 };
    if (h.sw / S.edge.sw < 1.4 && !h.under && Math.abs(DM.lum(h.c) - DM.lum(S.edge.c)) < .15) errs.push(`${S.id}: in greyscale the main path looks like any other line`);
  }

  const runs = [];
  for (const ex of examples) for (const st of styles) runs.push([ex, st, 'light', 'map'], [ex, st, 'dark', 'map']);
  for (const ex of withSteps) for (const st of styles) runs.push([ex, st, 'light', 'sequence']);
  for (const [ex, st, th, view] of runs) {
    await H.go(page, `${file}?style=${st}&example=${ex}&theme=${th}&view=${view}`);
    const r = await page.evaluate(() => {
      const svg = document.getElementById('main'), all = q => [...svg.querySelectorAll(q)];
      const ids = (svg.getAttribute('aria-labelledby') || '').split(' ').filter(Boolean);
      return {
        a11y: svg.getAttribute('role') === 'img' && ids.length === 2 && ids.every(i => (svg.querySelector('#' + i) || {}).textContent),
        overflow: all('text[data-overflow]').map(t => t.textContent),
        shapes: all('rect, path, circle').length, badges: all('g.badge').length, want: shown().nodes.flatMap(n => [].concat(n.b || [])).length,
        empty: all('g.badge').filter(g => !g.querySelector('path, rect, circle, svg')).map(g => g.dataset.badge),
        // STANDARD rule 8: every text element at least 12 px (no exemptions), named by its data-kind from render.js
        small: all('text, tspan').filter(t => t.hasAttribute('font-size') && parseFloat(t.getAttribute('font-size')) < 12 && t.textContent.trim())
          .map(t => `${t.closest('[data-kind]:is(text, tspan)')?.dataset.kind || t.closest('g[class]')?.getAttribute('class') || 'text'} "${t.textContent}" (${parseFloat(t.getAttribute('font-size'))} px)`),
        // and a label the renderer couldn't place clear of boxes, zone titles and other labels
        crowded: all('.edge-label[data-crowded]').map(g => `${[...g.querySelectorAll('text')].map(t => t.textContent).join(' / ')} (on ${g.dataset.crowded})`),
      };
    });
    const tag = `${ex} / ${st}${th === 'dark' ? ' / dark' : ''}${view === 'sequence' ? ' / sequence' : ''}`, fail = m => errs.push(`${tag}: ${m}`);
    if (r.overflow.length) fail(`text too long for its box: ${r.overflow.join(' | ')}`);
    if (r.shapes < 20) fail(`drew almost nothing (${r.shapes} shapes)`);
    if (r.badges < r.want) fail(`${r.want - r.badges} node badges missing`);
    if (r.empty.length) fail(`badges drew nothing: ${r.empty.join(', ')}`);
    if (r.small.length) fail(`text under 12 px: ${r.small.join(' | ')}`);
    if (r.crowded.length) fail(`line labels with no clear spot: ${r.crowded.join(' | ')}`);
    if (!r.a11y) fail('the SVG has no accessible title and description (role img, aria-labelledby title and desc)');
    if (shots) {
      const stem = path.join(shots, `${ex}-${st}${th === 'dark' ? '-dark' : ''}${view === 'sequence' ? '-sequence' : ''}`);
      await H.shot(page, '#main', stem + '.png');
      if (th === 'light' && view === 'map') await H.shot(page, '#main', stem + '-grey.png', true);
    }
  }

  // Every badge and glyph in the library must draw something visible; glyphs are drawn on a 24 x 24 grid,
  // and anything far outside it was converted wrong.
  await H.go(page, file);
  const lib = await page.evaluate(() => ({
    blank: [...document.querySelectorAll('#lib figure')].filter(f => {
      const b = f.querySelector('svg g.badge, svg g[transform]'); if (!b) return true;
      const r = b.getBBox(); return r.width < 4 || r.height < 4;
    }).map(f => f.querySelector('code').textContent),
    stray: Object.entries(GLYPHS).filter(([, d]) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); document.body.appendChild(s);
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.appendChild(p);
      const r = p.getBBox(); s.remove();
      return r.x < -1 || r.y < -1 || r.x + r.width > 25 || r.y + r.height > 25;
    }).map(([n]) => n),
  }));
  if (lib.blank.length) errs.push(`badge library: drew nothing for ${lib.blank.join(', ')}`);
  if (lib.stray.length) errs.push(`glyphs outside the 24 x 24 grid: ${lib.stray.join(', ')}`);
  if (thumbs) await writeThumbs(page, file, styles);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(file); await page.waitForTimeout(150);
  const sx = await H.sideways(page);
  if (sx > 0) errs.push(`phone width: page scrolls sideways by ${sx}px`);
  await browser.close();
  H.finish(errs, `ok: ${styles.length} styles x ${examples.length} examples rendered clean`);
});

// thumbs/: the picker's style grid as one contact sheet, and one PNG per style.
async function writeThumbs(page, file, styles) {
  const dir = path.join(__dirname, 'thumbs');
  require('fs').mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 1500, height: 1000 });
  await H.go(page, file, 300);
  await H.shot(page, '#grid', path.join(dir, 'contact-sheet.png'));
  for (const st of styles) await H.shot(page, `#grid .thumb[data-id="${st}"]`, path.join(dir, `${st}.png`));
  console.log(`thumbs/: contact-sheet.png and ${styles.length} style thumbnails`);
}
