// What the browser checks (check.js, check-pages.js, check-gallery.js) share: Chromium, pages that record their
// own errors, model.js's colour maths on every page, settling, screenshots, and one way to report and exit.
// A library, not a command: --help prints this.
require('./cli.js').help(module);
const fs = require('fs'), path = require('path'), DM = require('./model.js');
// CHK.rgb(css) is [r, g, b] for #rgb, #rrggbb or rgb(a) (or an [r, g, b] as is); CHK.lum and CHK.ratio are
// model.js's lum and WCAG contrast on any of those; CHK.over(c, a, under) is c painted at alpha a over under.
function chk(M) {
  const rgb = c => { if (Array.isArray(c)) return c; c = String(c || '').trim(); if (c[0] === '#') { if (c.length === 4) c = '#' + [...c.slice(1)].map(x => x + x).join(''); return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); } const m = c.match(/[\d.]+/g); return m && m.length >= 3 ? m.map(Number).slice(0, 3) : null; };
  const hex = c => '#' + rgb(c).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  return { rgb, lum: c => M.lum(hex(c)), ratio: (a, b) => M.contrast(hex(a), hex(b)), over: (c, a, u) => c.map((v, i) => v * a + u[i] * (1 - a)) };
}
// Runs before each page's own scripts: model.js in its own scope (the page may define DiagramModel too), then CHK.
const INIT = `window.CHK = (() => {\n${fs.readFileSync(path.join(__dirname, 'model.js'), 'utf8')}\nreturn (${chk})(DiagramModel);\n})();`;
// Records p's page errors as tag[0] + message and its console errors (unless skip matches) as tag[1] + text.
const watch = (p, out, tag = ['', ''], skip = /$^/) => {
  p.on('pageerror', e => out.push(tag[0] + e.message));
  p.on('console', m => m.type() === 'error' && !skip.test(m.text()) && out.push(tag[1] + m.text()));
  return p;
};
const settle = async (p, ms = 150) => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(ms); };
module.exports = {
  CHK: chk(DM), watch, settle,
  launch: () => require('playwright').chromium.launch(),
  // A browser context (or one page) whose pages all have CHK.
  context: async (b, o) => { const c = await b.newContext(o); await c.addInitScript(INIT); return c; },
  go: async (p, url, ms) => { await p.goto(url); await settle(p, ms); },
  sideways: p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  theme: (p, t) => p.click(`.dg-theme button[data-t="${t}"]`),
  shot: async (p, sel, file, grey) => { if (grey) await p.addStyleTag({ content: `${sel} { filter: grayscale(1); }` }); await p.locator(sel).screenshot({ path: file }); },
  // Prints every failure and exits 1, or prints ok (if any).
  finish: (errs, ok) => { if (errs.length) { console.error(errs.join('\n')); process.exit(1); } if (ok) console.log(ok); },
  run: f => f().catch(e => { console.error(e.stack || e); process.exit(1); }),
};
