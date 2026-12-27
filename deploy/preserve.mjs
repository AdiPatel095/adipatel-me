// Freeze the outgoing main revision. Only built public files and font
// licenses enter the Hall. Old build scripts run in a read-only CI job.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { Browser } from '../web/tests/browser/cdp.ts';

const editions = 'web/hall/editions';
const read = path => readFileSync(path, 'utf8');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const presentation = ['src/render.rs', 'src/html.rs', 'web/styles', 'web/art', 'web/fonts', 'web/public', 'web/ts'];

export function design(revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Expected a full commit SHA');
  const tree = git('ls-tree', '-r', '-z', revision, '--', ...presentation).split('\0').filter(entry => {
    const path = entry.slice(entry.indexOf('\t') + 1);
    return path && path !== 'web/public/adi-patel-resume.pdf' && !path.startsWith('web/fonts/LICENSE')
      && !/^web\/ts\/models\/[^/]+\/(rules|copy)\.ts$/.test(path);
  }).join('\0');
  if (!tree) throw new Error('No presentation files at ' + revision);
  return createHash('sha256').update(tree).digest('hex');
}

export function rewrite(text, extension, prefix) {
  const local = path => {
    if (/^\/hall(?:[/?#]|$)/.test(path)) throw new Error('A snapshot cannot depend on another Hall');
    return prefix + path;
  };
  if (extension === '.html') {
    // The static renderer emits quoted attributes and complete anchor tags.
    text = text.replace(/<a\b[^>]*\bhref=["'](?:https:\/\/adipatel\.me)?\/hall\/?(?:[?#][^"']*)?["'][^>]*>[\s\S]*?<\/a>/gi, '');
    text = text.replace(/(<a\b[^>]*\bhref=["'])https:\/\/adipatel\.me\//gi, '$1/');
    text = text.replace(/(\b(?:href|src|poster|action)=["'])(\/(?!\/)[^"']*)/gi,
      (_, start, path) => start + local(path));
    text = text.replaceAll('https://adipatel.me/', 'https://adipatel.me' + prefix + '/');
    // External sites generally disallow framing. Keep the edition open in its sandbox.
    text = text.replace(/<a\b[^>]*\bhref=["']https?:\/\/[^>]*>/gi, tag =>
      /\btarget=/.test(tag) ? tag : tag.replace(/^<a\b/i, '<a target="_blank"'));
  }
  if (extension === '.css' || extension === '.svg' || extension === '.html') {
    text = text.replace(/(url\(\s*["']?)(\/(?!\/)[^"')\s]*)/gi, (_, start, path) => start + local(path));
  }
  if (extension === '.js') {
    // Keep same-page focus management and scroll tracking inside the iframe.
    text = text.replace(/(location\.pathname\s*[!=]==?\s*["'])\/(["'])/g, '$1' + prefix + '/$2')
      .replace(/(["'])(\/(?:_assets|projects)\/[^"']*|\/#[\w-]+)(["'])/g, (_, a, path, b) => a + local(path) + b);
  }
  return text;
}

function collect(dir, relative = '') {
  return readdirSync(join(dir, relative), { withFileTypes: true }).flatMap(entry => {
    const path = join(relative, entry.name);
    if (path === 'hall' || /^(robots\.txt|sitemap\.xml)$|\.(br|gz)$/.test(path)) return [];
    if (entry.isDirectory()) return collect(dir, path);
    if (!entry.isFile()) throw new Error('Unexpected output file ' + path);
    return [path];
  });
}

export function freeze(dist, target, id) {
  const files = new Set(collect(dist));
  const prefix = '/hall/editions/' + id;
  if (!files.has('index.html')) throw new Error('Missing outgoing homepage');
  for (const path of files) {
    const source = join(dist, path), output = join(target, path);
    mkdirSync(dirname(output), { recursive: true });
    const ext = extname(path);
    if (!['.html', '.css', '.js', '.svg'].includes(ext)) {
      copyFileSync(source, output);
      continue;
    }
    const content = rewrite(read(source), ext, prefix);
    // Fail closed if a new layout points at a missing local resource.
    if (ext === '.html' || ext === '.css') {
      for (const [, url] of content.matchAll(/(?:\b(?:href|src|poster)=["']|url\(\s*["']?)(\/(?!\/)[^"')\s]*)/gi)) {
        const resource = new URL(url, 'https://adipatel.me').pathname;
        const file = resource.slice(prefix.length+1) + (resource.endsWith('/') ? 'index.html' : '');
        if (!resource.startsWith(prefix + '/') || !files.has(file)) throw new Error(path + ' references ' + url);
      }
    }
    writeFileSync(output, content);
  }
}

// Render only the frozen files. Serve them under their final URL prefix so
// Chrome resolves modules, fonts and dynamic imports just as the Hall does.
export async function cover(target, id, scratch) {
  const files = new Set(collect(target));
  const prefix = '/hall/editions/' + id + '/';
  const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };
  const server = createServer((req, res) => {
    const url = req.url.split('?')[0];
    const file = url.slice(prefix.length) + (url.endsWith('/') ? 'index.html' : '');
    if (!url.startsWith(prefix) || !files.has(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; base-uri 'self'" });
    res.end(readFileSync(join(target, file)));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let browser, timer;
  try {
    const png = join(scratch, 'cover.png');
    // Chrome's command-line screenshot can exit successfully without loading
    // the local page. Check the rendered document before capturing its viewport.
    browser = await Browser.launch();
    const capture = async () => {
      const page = await browser.newPage({ width: 1280, height: 768, reducedMotion: true });
      await page.goto('http://127.0.0.1:' + server.address().port + prefix);
      if (!await page.evaluate('document.querySelector("h1")?.getBoundingClientRect().height > 0'))
        throw new Error('Missing rendered heading for ' + id);
      if (await page.evaluate('!!document.querySelector(".hero [data-fields]")'))
        await page.waitFor('document.querySelector(".hero[data-painted]")', 15000);
      return page.capture();
    };
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out capturing ' + id)), 45000);
    });
    writeFileSync(png, Buffer.from(await Promise.race([capture(), deadline]), 'base64'));
    execFileSync('cwebp', ['-quiet', '-q', '90', '-resize', '320', '192', png, '-o', join(target, 'cover.webp')]);
  } finally {
    clearTimeout(timer);
    server.close();
    await browser?.close();
  }
}

export async function preserve(before, after, initial) {
  const key = design(before);
  if (after && key === design(after)) return;
  const id = 'preserved-' + key.slice(0, 20);
  const target = join(editions, id);
  if (existsSync(target)) {
    if (read(join(target, 'archive.txt')).split('\n')[2] !== key ||
        !existsSync(join(target, 'index.html')) || !existsSync(join(target, 'cover.webp'))) {
      throw new Error('Incomplete or conflicting snapshot ' + id);
    }
    return;
  }
  const timestamp = new Date(Number(git('show', '-s', '--format=%ct', before)) * 1000);
  const date = timestamp.toISOString();
  const scratch = mkdtempSync(join(tmpdir(), 'hall-'));
  const source = join(scratch, 'source');
  const staging = mkdtempSync(join('web', '.preserve-'));
  try {
    mkdirSync(source);
    const tar = join(scratch, 'source.tar');
    git('archive', '--format=tar', '--output=' + tar, before);
    execFileSync('tar', ['-xf', tar, '-C', source]);
    const config = join(source, 'web/edition.json');
    const info = initial ?? (existsSync(config) ? JSON.parse(read(config)) : {});
    const month = timestamp.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const palette = info.palette ?? ['#101115','#153eff','#a8cfff','#f8f9fb'];
    const fields = [date, before, key, info.title ?? 'Portfolio ' + date.slice(0,10), month, info.model ?? 'Unrecorded',
      info.description ?? 'Preserved from the main portfolio on ' + date.slice(0,10) + '.', palette.join(' ')];
    if (!fields.every(s => typeof s === 'string' && s.trim() && !/[\r\n]/.test(s)) ||
        palette.length !== 4 || palette.some(c => !/^#[a-f0-9]{6}$/i.test(c))) throw new Error('Invalid edition metadata');
    execFileSync('cargo', ['run', '--locked', '--release', '--', 'build'], { cwd: source, stdio: 'inherit',
      env: { ...process.env, SITE_ROOT: source, BUILD_MONTH: date.slice(0,7), CARGO_TARGET_DIR: join(scratch, 'target') } });
    freeze(join(source, 'dist'), staging, id);
    const fonts = join(source, 'web/fonts');
    if (existsSync(fonts)) {
      mkdirSync(join(staging, 'licenses'), { recursive: true });
      for (const file of readdirSync(fonts).filter(f => f.startsWith('LICENSE'))) {
        copyFileSync(join(fonts, file), join(staging, 'licenses', file));
      }
    }
    await cover(staging, id, scratch);
    writeFileSync(join(staging, 'archive.txt'), fields.join('\n') + '\n');
    renameSync(staging, target);
    return id;
  } finally {
    rmSync(staging, { recursive: true, force: true });
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [, , before, after] = process.argv;
  if (!before || !after) throw new Error('Usage: node deploy/preserve.mjs BEFORE_SHA AFTER_SHA');
  const id = await preserve(before, after);
  console.log(id ? 'Preserved ' + before + ' as ' + id : 'No new edition to preserve.');
  if (id && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'edition=' + id + '\n');
}
