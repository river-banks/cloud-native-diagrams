// Which version of diagrams drew a picture: the stamp every export and page carries, and /diagrams:version.
//   node version.js            print the installed version
//   node version.js --check    also read the latest published version and say "Up to date" or "Behind: ..." (the CLI update
//                              command only for a diagrams@cloud-native-diagrams install, else how to sync)
//                              (offline, it says so and still prints the installed version; a reply that is not a
//                              version, such as a 404 or a 5xx, is reported as a broken check, never as offline)
// The version has one source, plugins/diagrams/.claude-plugin/plugin.json. build.py plugin and build.py skill copy
// it into a VERSION file beside this script; in the source checkout, where there is no VERSION file, it is read
// from that manifest directly. DIAGRAMS_LATEST=<file> reads the "latest" plugin.json from a file instead (tests).
//   --help prints this.
if (require.main === module && process.argv.includes('--help')) { console.log(require('fs').readFileSync(__filename, 'utf8').match(/^(?:\/\/.*\n)+/)[0].replace(/^\/\/ ?/gm, '')); process.exit(0); }
const fs = require('fs'), path = require('path');

const REPO = 'river-banks/cloud-native-diagrams';
const LATEST_URL = `https://raw.githubusercontent.com/${REPO}/main/plugins/diagrams/.claude-plugin/plugin.json`;
const UPDATE = 'claude plugin marketplace update cloud-native-diagrams && claude plugin update diagrams@cloud-native-diagrams';
const SYNC = 'sync the plugin: in claude.ai, Customize > Plugins, open the cloud-native-diagrams marketplace and select Check for updates (or turn on Sync automatically), or download the newest diagrams-skill.zip; then start a new session';
// Only a Claude Code install from the cloud-native-diagrams marketplace (diagrams@cloud-native-diagrams) lives under
// .../marketplaces/cloud-native-diagrams/... or .../cache/cloud-native-diagrams/..., and only there does UPDATE work.
// A synced copy (diagrams@synced), an uploaded skill zip or a vendored copy gets the sync advice instead.
const CLI_ROUTE = /[\\/](?:marketplaces|cache)[\\/]cloud-native-diagrams[\\/]/;
const behindAdvice = (dir = __dirname) => CLI_ROUTE.test(dir + path.sep) ? `Behind: run \`${UPDATE}\`` : `Behind: ${SYNC}.`;
// MAJOR.MINOR.PATCH with no leading zeros (semver.org rule 2), so one version has one spelling: 1.0.0, never 01.0.0.
const SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

function installed() {
  try { const v = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim(); if (SEMVER.test(v)) return v; } catch (e) { /* not in a built skill */ }
  try { const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'plugins', 'diagrams', '.claude-plugin', 'plugin.json'), 'utf8')).version; if (SEMVER.test(v)) return v; } catch (e) { /* not in the checkout */ }
  return 'unknown';
}

// -1, 0 or 1 like a sort comparator; anything not semver sorts first. Numeric, not lexical (1.10.0 > 1.9.0), and in
// BigInt so a part past 2^53 still compares exactly (INVARIANTS.md V-2; proved in test/smt/prove.py).
function compare(a, b) {
  const p = v => SEMVER.test(v) ? v.split('.').map(BigInt) : [-1n, -1n, -1n];
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// An exported SVG: a first-line comment and data-diagrams-version on the root <svg>. Nothing that draws.
function stampSVG(svg, v = installed()) {
  const body = svg.replace(/^\s*<!-- drawn with diagrams [^>]*-->\s*/, '').replace(/(<svg\b[^>]*?)\sdata-diagrams-version="[^"]*"/, '$1');
  return `<!-- drawn with diagrams ${v} (${REPO}) -->\n` + body.replace(/<svg\b/, `<svg data-diagrams-version="${esc(v)}"`);
}

// A built page: <meta name="generator"> in the head and one quiet footer line at the end of the body.
function stampPage(html, v = installed()) {
  if (!/<meta charset="utf-8">/i.test(html) || !/<\/body>/i.test(html)) throw new Error('stampPage: the page needs <meta charset="utf-8"> and </body>');
  return html.replace(/<meta charset="utf-8">/i, m => `${m}\n<meta name="generator" content="diagrams ${esc(v)}">`)
    .replace(/<\/body>/i, m => `<p class="dg-version" style="margin:40px 16px 20px; text-align:center; font-size:12px; color:var(--muted, inherit)">Drawn with diagrams ${esc(v)}</p>\n${m}`);
}

// The latest published version, or null with the reason when it cannot be read. The reason is 'offline' only when
// nothing answered (no network, blocked, timed out); a reply that is not a version (a 404 after the manifest moved,
// a 5xx, a bad body) says what came back, so a broken check is never mistaken for being offline.
async function latest() {
  const parse = t => {
    let v;
    try { v = JSON.parse(t).version; } catch (e) { return { v: null, why: 'bad body (not JSON)' }; }
    return SEMVER.test(v) ? { v } : { v: null, why: `bad body (not a version: ${v})` };
  };
  if (process.env.DIAGRAMS_LATEST) {
    let t;
    try { t = fs.readFileSync(process.env.DIAGRAMS_LATEST, 'utf8'); }
    catch (e) { return { v: null, why: e.code === 'ENOENT' ? 'offline' : e.message }; }
    return parse(t);
  }
  try {
    const r = await fetch(LATEST_URL, { signal: AbortSignal.timeout(8000) });
    return r.ok ? parse(await r.text()) : { v: null, why: `HTTP ${r.status}` };
  } catch (e) { /* no direct route: try curl, which goes through a proxy when one is set */ }
  let out;
  try { out = require('child_process').execFileSync('curl', ['-sSL', '--max-time', '8', '-w', '\n%{http_code}', LATEST_URL], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { return { v: null, why: 'offline' }; }   // curl itself failed: no route, DNS, timeout
  const at = out.lastIndexOf('\n'), code = out.slice(at + 1).trim(), body = out.slice(0, at);
  if (code === '000') return { v: null, why: 'offline' };
  return code.startsWith('2') ? parse(body) : { v: null, why: `HTTP ${code}` };
}

async function check() {
  const have = installed(), l = await latest();
  const lines = [`installed: ${have}`, `latest:    ${l.v || `could not read it (${l.why}): ${LATEST_URL}`}`];
  const known = SEMVER.test(have);
  if (!l.v) lines.push(l.why === 'offline' ? 'Could not check: offline. Try again when online.'
    : `Could not check: the latest version could not be read (${l.why}). Tell the user: the version check is broken.`);
  // No VERSION file and no checkout manifest: nothing is known to be out of date, so never say Behind.
  else if (!known) lines.push('Could not check: the installed version could not be read (no VERSION file beside version.js).');
  else if (compare(have, l.v) >= 0) lines.push('Up to date');
  else lines.push(behindAdvice());
  return { have, latest: l.v, behind: known && !!l.v && compare(have, l.v) < 0, text: lines.join('\n') };
}

if (require.main === module) {
  if (process.argv.includes('--check')) check().then(r => console.log(r.text));
  else console.log(installed());
}
module.exports = { installed, compare, stampSVG, stampPage, latest, check, REPO, LATEST_URL, UPDATE, SYNC, behindAdvice };
