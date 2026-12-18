// Turns app/become-it.html into an installable offline app in dist/.
// Run: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'static'), dist, { recursive: true });

let html = fs.readFileSync(path.join(root, 'app', 'become-it.html'), 'utf8');

// Use the fonts bundled with the app instead of Google Fonts, so text looks right offline.
html = html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/g, '');

const head = `
<link rel="stylesheet" href="fonts.css">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Become It">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<script src="claude-shim.js"></script>
`;
const tail = `
<script>
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// iPhone keeps a Home Screen app paused in memory, so it can miss updates.
// When the app opens or comes back to the front online, check for a newer version and reload into it.
(() => {
  let checking = false;
  async function checkForUpdate() {
    if (checking || !navigator.onLine || document.visibilityState !== 'visible') return;
    checking = true;
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const { version } = await r.json();
      let tried = '';
      try { tried = sessionStorage.getItem('bi-update-tried') || ''; } catch (e) {}
      if (version && version !== '__BUILD_VERSION__' && tried !== version) {
        try { sessionStorage.setItem('bi-update-tried', version); } catch (e) {}
        const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update().catch(() => {});
        location.reload();
        return;
      }
    } catch (e) {}
    checking = false;
  }
  addEventListener('load', () => setTimeout(checkForUpdate, 1500));
  document.addEventListener('visibilitychange', checkForUpdate);
  addEventListener('online', checkForUpdate);
})();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
</script>
`;
if (!html.includes('</head>') || !html.includes('</body>')) throw new Error('app HTML is missing </head> or </body>');
html = html.replace('</head>', head + '</head>');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + tail + html.slice(at);
fs.writeFileSync(path.join(dist, 'index.html'), html);

// List every file to save for offline use, and version the cache by their contents.
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else files.push(path.relative(dist, p).split(path.sep).join('/'));
  }
})(dist);
files.sort();
const hash = crypto.createHash('sha256');
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
const version = hash.digest('hex').slice(0, 12);
const list = ['./', ...files.filter(f => f !== 'index.html')];
const sw = fs.readFileSync(path.join(root, 'scripts', 'sw.template.js'), 'utf8')
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(list));
fs.writeFileSync(path.join(dist, 'sw.js'), sw);
fs.writeFileSync(path.join(dist, 'index.html'), html.replace('__BUILD_VERSION__', version));
fs.writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ version }));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log(`Built dist/ (version ${version}, ${list.length} files cached for offline)`);
