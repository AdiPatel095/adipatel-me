import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { cover, design, freeze, preserve, rewrite } from '../../deploy/preserve.mjs';

const put = (file, contents) => {
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, contents);
};
const read = file => readFileSync(file, 'utf8');
const run = (command, ...args) =>
  execFileSync(command, args, {encoding: 'utf8', stdio: 'pipe'}).trim();
const git = (...args) => run('git', ...args);
const commit = () => {
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  return git('rev-parse', 'HEAD');
};
function fixture(t) {
  const start = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'preserve-'));
  t.after(() => {
    process.chdir(start);
    rmSync(dir, {recursive: true, force: true});
  });
  process.chdir(dir);
  git('init', '-q', '-b', 'main');
  git('config', 'commit.gpgSign', 'false');
  return dir;
}

test('only presentation changes create new editions, retries leave existing files intact', async t => {
  fixture(t);
  put('web/styles/home.css', 'main{}');
  const first = commit();
  for (const path of ['docs/guide.md', 'web/hall/index.html', 'web/public/adi-patel-resume.pdf',
    'web/ts/models/sync/copy.ts', 'web/ts/models/sync/rules.ts', 'src/content.rs']) put(path, 'new copy');
  const before = commit();
  assert.equal(design(first), design(before));
  assert.equal(await preserve(first, before), undefined);
  put('web/styles/home.css', 'h1{}');
  const after = commit();
  const key = design(before);
  assert.notEqual(key, design(after));
  const target = 'web/hall/editions/preserved-' + key.slice(0, 20);
  put(target + '/archive.txt', ['date', first, key].join('\n'));
  put(target + '/index.html', 'unchanged');
  await assert.rejects(preserve(before, after), /Incomplete/);
  put(target + '/cover.webp', 'cover');
  assert.equal(await preserve(before, after), undefined);
  assert.equal(read(target + '/index.html'), 'unchanged');
  put(target + '/archive.txt', ['date', before, design(after)].join('\n'));
  await assert.rejects(preserve(before, after), /conflicting/);
  assert.throws(() => design('main'), /commit SHA/);
});

test('freeze keeps pages, fonts, modules, images and downloads within their own edition', t => {
  fixture(t);
  put('dist/index.html', '<a href="/hall"><span>Hall</span></a><a href="/projects/example/">Case</a>' +
    '<a href="#work">Work</a><a href="https://example.org/">Profile</a>' +
    '<img src="/art.webp"><a href="/cv.pdf" download>CV</a><script src="/_assets/boot.js"></script>');
  put('dist/projects/example/index.html', '<a href="https://adipatel.me/#work">Back</a><a href="/hall/#old">Archive</a>');
  put('dist/_assets/main.css', '@font-face{src:url("/_assets/font.woff2")}');
  put('dist/_assets/boot.js', "if (location.pathname !== '/') return; import('./lazy.js');");
  put('dist/_assets/lazy.js', "export const home='/#work';");
  for (const file of ['art.webp', 'cv.pdf', '_assets/font.woff2', 'hall/index.html', 'robots.txt', 'sitemap.xml', 'index.html.gz', 'index.html.br']) {
    put('dist/' + file, Buffer.from([128, 0]));
  }
  freeze('dist', 'archive', 'demo');
  const html = read('archive/index.html');
  assert.doesNotMatch(html, /Hall/);
  for (const part of ['/projects/example/', '/art.webp', '/cv.pdf', '/_assets/boot.js']) {
    assert.ok(html.includes('"/hall/editions/demo' + part + '"'));
  }
  assert.match(html, /href="#work"/);
  assert.match(html, /target="_blank" href="https:\/\/example.org/);
  assert.equal(read('archive/projects/example/index.html'), '<a href="/hall/editions/demo/#work">Back</a>');
  assert.match(read('archive/_assets/main.css'), /\/hall\/editions\/demo\/_assets\/font.woff2/);
  assert.equal(read('archive/_assets/boot.js'), "if (location.pathname !== '/hall/editions/demo/') return; import('./lazy.js');");
  assert.equal(read('archive/_assets/lazy.js'), "export const home='/hall/editions/demo/#work';");
  assert.deepEqual(readFileSync('archive/cv.pdf'), Buffer.from([128, 0]));
  for (const file of ['hall', 'robots.txt', 'sitemap.xml', 'index.html.gz', 'index.html.br']) assert.ok(!existsSync('archive/' + file));
});

test('invalid snapshot inputs stop the export', t => {
  fixture(t);
  put('dist/index.html', '<img src="/missing.webp">');
  assert.throws(() => freeze('dist', 'archive', 'demo'), /references/);
  put('dist/index.html', '<a href="/../other/">Escape</a>');
  assert.throws(() => freeze('dist', 'archive', 'demo'), /references/);
  assert.throws(() => rewrite('<img src="/hall/a">', '.html', '/example'), /another Hall/);
  symlinkSync('index.html', 'dist/link');
  assert.throws(() => freeze('dist', 'archive', 'demo'), /Unexpected output/);
});

test('the cover loads the frozen page and waits for the illustration to paint', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hall-cover-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const target = join(dir, 'edition');
  put(join(target, 'index.html'), '<main class="hero"><h1>Edition</h1><div data-fields></div>' +
    '<script src="/hall/editions/demo/paint.js"></script></main>');
  put(join(target, 'paint.js'), `requestAnimationFrame(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches && innerWidth === 1280 && innerHeight === 768)
      document.querySelector('.hero').setAttribute('data-painted', '');
  });`);
  await cover(target, 'demo', dir);
  const png = readFileSync(join(dir, 'cover.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 768]);
  const webp = readFileSync(join(target, 'cover.webp'));
  assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8 ');
  assert.deepEqual([webp.readUInt16LE(26), webp.readUInt16LE(28)], [320, 192]);
});

test('an out-of-date publisher adds just one folder per design without overwriting earlier editions', t => {
  const script = join(import.meta.dirname, '../../deploy/publish-archive.sh');
  const dir = fixture(t);
  put('web/hall/editions/legacy/index.html', 'original');
  commit();
  // This remote is a temporary local directory. Both writers start at the same tip.
  git('clone', '-q', '--bare', '.', 'remote.git');
  for (const name of ['one', 'two']) git('clone', '-q', 'remote.git', name);
  const publish = (name, key, body) => {
    const source = join(dir, 'edition-' + key);
    const id = 'preserved-' + key.repeat(20);
    put(join(source, 'archive.txt'), ['date', 'a'.repeat(40), key.repeat(64)].join('\n'));
    put(join(source, 'index.html'), body);
    put(join(source, 'cover.webp'), 'cover');
    process.chdir(join(dir, name));
    run('bash', script, id, source);
    return 'web/hall/editions/' + id;
  };
  const first = publish('one', 'b', 'first');
  const second = publish('two', 'c', 'second');
  publish('two', 'b', 'should be ignored');
  assert.equal(git('rev-list', '--count', 'HEAD'), '3');
  assert.equal(read(first + '/index.html'), 'first');
  assert.equal(read(second + '/index.html'), 'second');
  assert.equal(read('web/hall/editions/legacy/index.html'), 'original');
  assert.ok(git('diff', '--name-only', 'HEAD^', 'HEAD').split('\n').every(path => path.startsWith(second + '/')));
  assert.throws(() => run('bash', script, '../unexpected', dir));
});
