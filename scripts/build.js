// Copies theme assets to the same public path Shopify used (/cdn/shop/t/18/assets/…).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, 'theme', 'assets');
const dest = path.join(root, 'public', 'cdn', 'shop', 't', '18', 'assets');
fs.mkdirSync(dest, { recursive: true });
for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dest, f));
console.log('copied', fs.readdirSync(src).length, 'theme assets');

// Netlify only exposes COMMIT_REF during the build, so keep it (and the commit message)
// for the function, which uses it for asset cache-busting and the deploy notice.
if (process.env.COMMIT_REF) {
  let message = '';
  try { message = require('child_process').execSync('git log -1 --format=%B', { cwd: root, encoding: 'utf8' }).trim(); } catch (e) { /* no git */ }
  fs.writeFileSync(path.join(root, 'data', 'build-info.json'), JSON.stringify({ COMMIT_REF: process.env.COMMIT_REF, COMMIT_MESSAGE: message }));
}
