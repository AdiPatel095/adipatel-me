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
  it(`opens Rooftop, switches to moonlight and returns to Queen City at ${width}×${height}`, async () => {
    const page = await browser.newPage({ width, height });
    try {
      await page.goto(base + '/hall');
      await page.waitFor('!!document.querySelector("iframe.ready")');
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
      expect(await page.evaluate('document.querySelector("iframe").src')).toBe(
        await page.evaluate('document.querySelector("#shelf a[data-id]").href'));
      await page.goto(base + '/hall/#rooftop');
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
      expect(await page.evaluate('document.querySelector(".hall-link")')).toBe(null);
      expect(await preview(page, 'document.querySelector("a.hall")')).toBe(null);
      expect(await page.evaluate('document.querySelector("#model").textContent')).toBe('Astra 6.3');
      expect(await page.evaluate('document.querySelector("#shelf [data-id=rooftop] img").naturalWidth')).toBe(320);
      if (width === 440) await page.click('[data-menu-toggle]');
      expect(await page.evaluate(`[...document.querySelectorAll('.site-nav [data-section-link]')]
        .filter(a => a.checkVisibility()).map(a => a.getAttribute('href'))`))
        .toEqual(['/#work', '/#projects', '/#builds', '/#experience', '/#contact']);
      if (width === 440) await page.press('Escape');
      expect(await preview(page, `(async () => {
        const button = document.querySelector('[data-night]');
        button.click();
        const image = document.querySelector('.hero img');
        await image.decode();
        const story = document.querySelectorAll('[data-story]')[1];
        story.click();
        return [button.ariaPressed, new URL(image.src).pathname, story.ariaPressed, location.hash === '#' + story.dataset.story];
      })()`)).toEqual(['true', '/hall/editions/rooftop/moonlight.webp', 'true', true]);
      await page.press('ArrowRight');
      await page.waitFor('location.hash !== "#rooftop" && !!document.querySelector("iframe.ready")');
      await page.press('ArrowLeft');
      await page.waitFor('location.hash === "#rooftop" && !!document.querySelector("iframe.ready")');
      await page.click('.site-nav__brand');
      await page.waitFor('location.pathname === "/" && !!document.querySelector(".hero")');
      expect(page.errors).toEqual([]);
    } finally {
      await page.close();
    }
  });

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
    const ids = await page.evaluate<string[]>('Array.from(document.querySelectorAll("#shelf a[data-id]"), link => link.dataset.id)');
    expect(ids.length).toBeGreaterThan(13);
    for (const id of ['golden-angle', 'trade-and-tryon']) {
      expect(ids.includes(id), id).toBe(true);
      expect(await page.evaluate(`(() => {
        const link = document.querySelector('#shelf [data-id="${id}"]');
        return [link.dataset.model, link.dataset.date];
      })()`), id).toEqual(['Opus 5.6', 'December 2026']);
    }
    for (const id of ids) {
      await page.click(`[data-id="${id}"]`);
      const prefix = '/hall/editions/' + id + '/';
      expect(await preview(page, `[...document.links].some(a => a.pathname === "/" || /^\\/hall\\/?$/.test(a.pathname))`), id).toBe(false);
      const state = await preview(page, `[
        location.pathname,
        document.documentElement.classList.contains("no-js"),
        document.documentElement.scrollWidth <= innerWidth,
        [...document.links].map(link => link.pathname).filter(path => path.includes('/projects/')),
      ]`) as [string, boolean, boolean, string[]];
      expect(state.slice(0, 3), id).toEqual([prefix, false, true]);
      if (id === 'golden-angle' || id === 'trade-and-tryon') {
        expect(new Set(state[3]).size, id).toBe(2);
      }
      if (id === 'trade-and-tryon') {
        expect(await preview(page, `document.querySelector('footer a[href="https://www.openstreetmap.org/copyright"]').textContent`))
          .toBe('Map data from OpenStreetMap');
      }
      for (const path of new Set(state[3])) {
        expect(path.startsWith(prefix), path).toBe(true);
        const response = await fetch(new URL(path, base));
        expect(response.status, path).toBe(200);
        // A link back to the live homepage would be blocked in the sandbox.
        const html = await response.text();
        expect(html.includes('href="/"'), path).toBe(false);
        if (id === 'trade-and-tryon') expect(html.includes('Map data from OpenStreetMap'), path).toBe(true);
      }
    }
    expect(page.errors).toEqual([]);
  } finally {
    await page.close();
  }
});
