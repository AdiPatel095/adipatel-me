// The archive runs with an opaque origin. Inspect the separate Chrome target via DevTools
// so the test does not need to weaken the sandbox or add a test hook to the site.
import { after, before, it } from 'node:test';
import { expect } from '../expect.js';
import { Browser, type Page } from './cdp.js';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:8080';
let browser: Browser;
before(async () => { browser = await Browser.launch(); });
after(async () => { await browser.close(); });

// Chrome composites the separate sandbox process after the outer page has laid out.
async function painted(page: Page) {
  await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
}

async function preview(page: Page, expression: string) {
  await page.waitFor('!!document.querySelector("iframe.ready")');
  const { targetInfos } = await browser.send('Target.getTargets') as {
    targetInfos: { type: string; browserContextId: string; targetId: string; url: string }[];
  };
  const target = targetInfos.find(t => t.type === 'iframe' && t.browserContextId === page.context && t.url.startsWith(base));
  if (!target) throw new Error('Missing sandboxed edition');
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: true }) as { sessionId: string };
  try {
    const result = await browser.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return (result.result as { value: unknown }).value;
  } finally {
    await browser.send('Target.detachFromTarget', { sessionId });
  }
}

for (const [width, height] of [[440, 956], [1920, 1080], [3840, 2160]]) {
  it(`Historical Hall at ${width}×${height} switches real editions and preserves state on resize`, async () => {
    const page = await browser.newPage({ width, height });
    try {
      await page.goto(base + '/hall#stackup');
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
      expect(await page.evaluate('document.querySelector("iframe").contentDocument')).toBeNull();
      expect(await preview(page, `(() => {
        const button = document.querySelector('[data-stack-apart]');
        const old = button.ariaPressed;
        button.click();
        return [self.origin, button.ariaPressed !== old, innerWidth >= 1200];
      })()`)).toEqual(['null', true, width > 440]);
      await page.click(width === 440 ? '#desktop' : '#mobile');
      await painted(page);
      const expected = width === 440 ? 1200 : 440;
      expect(await preview(page, `new Promise(resolve => {
        const report = () => { if (innerWidth === ${expected}) resolve(innerWidth); };
        addEventListener('resize', report);
        report();
        setTimeout(() => resolve(innerWidth), 2000);
      })`)).toBe(expected);
      await page.click('#expand');
      expect(await page.evaluate('document.body.classList.contains("expanded")')).toBe(true);
      await page.press('Escape');
      await painted(page);
      if (width === 440) {
        await page.click('#browse');
        await painted(page);
      }
      await page.click('[data-id="maquette"]');
      expect(await preview(page, 'document.documentElement.classList.contains("js")')).toBe(true);
      expect(await page.evaluate('location.hash')).toBe('#maquette');
      expect(await page.evaluate('document.querySelector("#model").textContent')).toBe('Claude Fable 5.2');
      await painted(page);
      await page.click('#next');
      expect(await page.evaluate('location.hash !== "#maquette"')).toBe(true);
      await page.evaluate('history.back()');
      await page.waitFor('document.querySelector("#title").textContent === "Maquette"');
      expect(page.errors).toEqual([]);
    } finally {
      await page.close();
    }
  });
}

it('loads every edition, its local scripts and its project links', async () => {
  const page = await browser.newPage({ width: 1920, height: 1080 });
  try {
    await page.goto(base + '/hall/');
    const ids = await page.evaluate<string[]>('Array.from(document.querySelectorAll("nav a"), link => link.dataset.id)');
    for (const id of ids) {
      await page.click(`[data-id="${id}"]`);
      const prefix = '/hall/editions/' + id + '/';
      const state = await preview(page, `[
        location.pathname,
        document.documentElement.classList.contains("no-js"),
        document.documentElement.scrollWidth <= innerWidth,
        [...document.querySelectorAll('a[href*="/projects/"]')].map(link => link.pathname),
      ]`) as [string, boolean, boolean, string[]];
      expect(state.slice(0, 3), id).toEqual([prefix, false, true]);
      for (const path of new Set(state[3])) {
        expect(path.startsWith(prefix), path).toBe(true);
        expect((await fetch(new URL(path, base))).status, path).toBe(200);
      }
    }
    expect(page.errors).toEqual([]);
  } finally {
    await page.close();
  }
});
