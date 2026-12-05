// What the command-line scripts here share: --help prints the script's own leading // comment, and esc for HTML.
function help(m) {
  if (require.main !== m || !process.argv.includes('--help')) return;
  console.log(require('fs').readFileSync(m.filename, 'utf8').match(/^(?:\/\/.*\n)+/)[0].replace(/^\/\/ ?/gm, ''));
  process.exit(0);
}
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// opt(argv, 'look', d): the value after --look, taken out of argv, or d
const opt = (argv, k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv.splice(i, 2)[1] : d; };
module.exports = { help, esc, opt };
help(module);
