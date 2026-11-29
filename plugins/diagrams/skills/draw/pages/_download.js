/* DG download: a Download menu beside the Light / Dark / Auto toggle, so the diagram on a page can be saved as
   PNG or SVG, light or dark. page.js inlines this file after _dg.js and calls dgDownloads() once the toggle is
   wired; build.py inlines it into the style picker and preview, which use dgSave for their own buttons.
   Saving: inside a claude.ai artifact, links with `download` and script-started downloads do nothing, so the file
   goes through the page's `downloads` capability (publish the page with capabilities {downloads: true}). Anywhere
   else (a file opened on a computer, a docs site) it falls back to an ordinary download link.
   Files: by default each file is drawn from the page's own twins (the inline light and dark <svg>), with the
   page's @font-face rules copied in, and the PNG is rendered at 2x on the page's ground for that theme
   (PAGE.ground, which page.js writes from each twin's own ground). Set window.DG_FILES = {png: {light, dark},
   svg: {light, dark}} (URLs) before this runs to hand out ready-made export files instead; a file that cannot be
   fetched is drawn from the twin as above.
     dgSave(filename, blob)  save one file; resolves to a short message for the reader ('' when there is nothing to say)
     dgDownloads({ name })   add the menu beside every .dg-theme on the page; `name` is the file stem (default MODEL.id) */
let dgCap = null;
function dgSave(filename, blob) {
  if (!dgCap) dgCap = window.claude && typeof window.claude.use === 'function' ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null) : Promise.resolve(null);
  const framed = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  return dgCap.then(async d => {
    if (d) {
      try { await d.save({ filename, data: blob }); return 'Saved ' + filename; }
      catch (e) {
        const c = e && e.code;
        return c === 'declined' ? '' : c === 'rate_limited' ? 'One moment, then try again' : c === 'host_unavailable' ? 'Open this page in a browser to save files' : 'Could not save: ' + (c || (e && e.message) || e);
      }
    }
    // Inside an artifact without the capability a download link would silently do nothing: say so instead.
    if (framed && window.claude) return 'Downloads are not switched on for this page';
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return '';
  });
}
function dgDownloads(opts) {
  const stem = (opts && opts.name) || (typeof MODEL !== 'undefined' && MODEL.id) || 'diagram';
  // The whole drawing: the main figure, else the first one that is not cropped, else the first.
  const fig = () => document.querySelector('.dg[data-dg="main"]') || [...document.querySelectorAll('.dg[data-dg]')].find(d => !d.querySelector(':scope > svg[data-vb]')) || document.querySelector('.dg[data-dg]');
  const fontCss = () => {
    let css = '';
    for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (e) { continue; }
      for (const r of rules) if (r instanceof CSSFontFaceRule) css += r.cssText + '\n'; }
    return css;
  };
  function twinSvg(theme) {
    const dg = fig(); if (!dg) throw new Error('no diagram on this page');
    const src = dg.querySelector(`:scope > svg.dg-${theme === 'dark' ? 'd' : 'l'}`) || dg.querySelector(':scope > svg');
    const c = src.cloneNode(true);
    c.removeAttribute('class'); c.removeAttribute('style'); c.removeAttribute('data-vb');
    c.querySelectorAll('.on').forEach(x => x.classList.remove('on'));
    // The drawing as drawn: a crop only changes the viewBox, and data-vb keeps the original.
    const vb = (src.dataset.vb || src.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if (src.dataset.vb) c.setAttribute('viewBox', src.dataset.vb);
    const w = vb.length === 4 && vb[2] ? vb[2] : +(dg.dataset.dw || dg.dataset.w), h = vb.length === 4 && vb[3] ? vb[3] : +dg.dataset.h;
    c.setAttribute('width', w); c.setAttribute('height', h);
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    st.textContent = fontCss(); c.insertBefore(st, c.firstChild);
    return { text: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c), w, h };
  }
  // The ground for a theme: PAGE.ground from page.js, else the --dg-ground page.js writes into the page's CSS.
  function ground(theme) {
    if (typeof PAGE !== 'undefined' && PAGE.ground && PAGE.ground[theme]) return PAGE.ground[theme];
    const css = [...document.querySelectorAll('style')].map(x => x.textContent).join('\n');
    const m = theme === 'dark' ? css.match(/:root\[data-theme="dark"\]\{[^}]*--dg-ground:\s*([^;}]+)/) : css.match(/:root\{[^}]*--dg-ground:\s*([^;}]+)/);
    return m ? m[1].trim() : (theme === 'dark' ? '#14181e' : '#ffffff');
  }
  function toPng(svgText, w, h, bg) {
    return new Promise((ok, bad) => {
      const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' })), img = new Image();
      img.onload = () => {
        const k = 2, cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        const g = cv.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); }
        g.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        cv.toBlob(b => b ? ok(b) : bad(new Error('PNG failed')), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('drawing failed to load')); };
      img.src = url;
    });
  }
  async function make(kind, theme) {
    const given = window.DG_FILES && window.DG_FILES[kind] && window.DG_FILES[kind][theme];
    if (given) { try { const r = await fetch(given); if (r.ok) return await r.blob(); } catch (e) {} }
    const t = twinSvg(theme);
    return kind === 'svg' ? new Blob([t.text], { type: 'image/svg+xml' }) : toPng(t.text, t.w, t.h, ground(theme));
  }
  const items = [['png', 'light', 'PNG, light'], ['png', 'dark', 'PNG, dark'], ['svg', 'light', 'SVG, light'], ['svg', 'dark', 'SVG, dark']];
  document.querySelectorAll('.dg-theme').forEach(tg => {
    if (tg.parentNode.querySelector('.dg-dl')) return;
    const box = document.createElement('details'); box.className = 'dg-dl';
    box.innerHTML = '<summary>Download</summary><div class="dg-dl-menu" role="group" aria-label="Download this diagram">' +
      items.map(([k, t, l]) => `<button type="button" data-k="${k}" data-theme="${t}">${l}</button>`).join('') + '<p class="dg-dl-say" aria-live="polite"></p></div>';
    const sayEl = box.querySelector('.dg-dl-say'), say = m => { sayEl.textContent = m; };
    // The menu hangs from the button's right edge; where that would run off the left of a narrow screen (the toolbar
    // wraps and the button ends up on the left), it hangs from the left edge instead, and is pulled back on screen.
    const menuEl = box.querySelector('.dg-dl-menu');
    box.addEventListener('toggle', () => {
      if (!box.open) return;
      menuEl.style.left = menuEl.style.right = '';
      if (menuEl.getBoundingClientRect().left < 8) { menuEl.style.right = 'auto'; menuEl.style.left = '0'; }
      const r = menuEl.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 8);
      if (over > 0) menuEl.style.left = `${Math.max(8 - box.getBoundingClientRect().left, -over)}px`;
    });
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
      const k = b.dataset.k, t = b.dataset.theme; say('Preparing…');
      try { say(await dgSave(`${stem}${t === 'dark' ? '-dark' : ''}.${k}`, await make(k, t))); }
      catch (e) { say('Could not make the file: ' + (e.message || e)); }
    }));
    // The fallback link's own click is not trusted and must not close the menu (it would hide the message).
    document.addEventListener('click', e => { if (e.isTrusted && !box.contains(e.target)) box.open = false; });
    const tools = document.createElement('span'); tools.className = 'dg-tools';
    tg.replaceWith(tools); tools.append(box, tg);
  });
}
