// Install only into a private copy of the built site. The shipping homepage
// and its animation loop have no measurement code or analytics.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root) throw new Error('Pass the directory containing the private preview');
const html = readFileSync(join(root, 'index.html'), 'utf8');
if (!html.includes('class="hero"') || !html.includes('data-fields')) throw new Error('Missing hero');
const dest = join(root, 'frame-test');
mkdirSync(dest, { recursive: true });
for (const file of ['measure.js', 'measure.css', 'stats.mjs']) {
  copyFileSync(new URL(file, import.meta.url), join(dest, file));
}
const head =
  '<meta name="robots" content="noindex"><link rel="stylesheet" href="./measure.css?v=3">' +
  '<script type="module" src="./measure.js?v=3"></script>';
writeFileSync(join(dest, 'index.html'), html.replace('</head>', head + '</head>'));
