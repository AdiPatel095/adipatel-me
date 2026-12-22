// Browser tests against a running server (BASE_URL). `cargo run --release -- test-browser`
// builds the site, starts the server and runs these with headless Chrome.

import { after, before, describe, it } from 'node:test';
import { expect } from '../expect.js';
import { Browser, type Page } from './cdp.js';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:8080';
const email = 'adipatel095@gmail.com';
let browser: Browser;

before(async () => { browser = await Browser.launch(); });
after(async () => { await browser.close(); });

async function withPage(options: Parameters<Browser['newPage']>[0], body: (page: Page) => Promise<void>) {
  const page = await browser.newPage(options);
  try {
    await body(page);
    expect(page.errors, 'uncaught page errors').toEqual([]);
  } finally {
    await page.close();
  }
}

async function mounted(page: Page, figure: string) {
  await page.evaluate(`document.querySelector(${JSON.stringify(figure)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await page.waitFor(`document.querySelector(${JSON.stringify(figure)}).dataset.modelStatus === 'ready'`, 10_000);
}

const logLines = (page: Page, figure: string) =>
  page.evaluate<string[]>(`[...document.querySelectorAll(${JSON.stringify(`${figure} [data-log-line]`)})].map((line) => line.textContent)`);
const text = (page: Page, selector: string) =>
  page.evaluate<string | null>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
const visible = (page: Page, selector: string) =>
  page.evaluate<boolean>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.checkVisibility(); })()`);

describe('HTTP', () => {
  const get = (path: string, headers: Record<string, string> = {}) => fetch(new URL(path, base), { headers, redirect: 'manual' });

  it('sets the security headers and the cache rules', async () => {
    const home = await get('/');
    expect(home.status).toBe(200);
    expect(home.headers.get('content-security-policy')).toBe("default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'");
    expect(home.headers.get('strict-transport-security')).toBe('max-age=31536000');
    expect(home.headers.get('x-content-type-options')).toBe('nosniff');
    expect(home.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(home.headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(home.headers.get('cache-control')).toBe('no-cache');
    const asset = (await home.text()).match(/href="(\/_assets\/[^"]+\.css)"/)?.[1];
    const css = await get(asset!);
    expect(css.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect((await get('/adi-patel.vcf')).headers.get('content-type')).toBe('text/vcard; charset=utf-8');
    expect((await get('/robots.txt')).headers.get('cache-control')).toBe('public, max-age=3600');
  });

  // `fetch` cannot send a Host header; the www and run.app host rules are covered by the server's Rust tests.
  it('redirects forwarded HTTP and slashless pages', async () => {
    const http = await get('/?a=1', { 'x-forwarded-proto': 'http' });
    expect([http.status, http.headers.get('location')]).toEqual([301, `https://${new URL(base).host}/?a=1`]);
    const slashless = await get('/projects/sel');
    expect([slashless.status, slashless.headers.get('location')]).toEqual([301, '/projects/sel/']);
  });

  it('serves the custom 404 and the precompressed siblings', async () => {
    const missing = await get('/work/matching-funnel/');
    expect(missing.status).toBe(404);
    expect((await missing.text()).includes('Nothing at this address')).toBe(true);
    expect(missing.headers.get('cache-control')).toBe('no-cache');
    const gzip = await get('/', { 'accept-encoding': 'gzip' });
    expect(gzip.headers.get('content-encoding')).toBe('gzip');
  });
});

describe('pages', () => {
  for (const [width, height] of [[440, 956], [1920, 1080], [3840, 2160]]) {
    it(`keeps the portfolio sections and controls aligned at ${width}x${height}`, async () => {
      await withPage({ width, height }, async (page) => {
        await page.goto(base + '/');
        expect(await page.evaluate(`[...document.querySelectorAll('.features h3')].map(h => h.textContent)`))
          .toEqual(['HexThrone', 'ThreadPilot']);
        expect(await page.evaluate(`(() => {
          const bar = document.querySelector('.site-nav__bar').getBoundingClientRect();
          return [...document.querySelectorAll('.hero__identity, main > section.container, #contact .container, .site-footer__row')]
            .every(el => {
              const rect = el.getBoundingClientRect();
              return Math.abs(rect.left - bar.left) < 1 && Math.abs(rect.right - bar.right) < 1;
            });
        })()`)).toBe(true);
        if (width >= 1200) {
          expect(await page.evaluate(`['.features h3', '.features .lead', '#education .label', '.brief-panel .outcome']
            .every(selector => {
              const tops = [...document.querySelectorAll(selector)].map(el => el.getBoundingClientRect().top);
              return tops.length >= 2 && tops.every((top, i) => Math.abs(top - tops[i - i % 2]) < 1);
            })`)).toBe(true);
        }
        await mounted(page, '#home-reconciler');
        await page.click('#home-reconciler [data-recon-stall]');
        // The routes deliberately extend beyond each controller to the next tile.
        expect(await page.evaluate(`[...document.querySelectorAll('.recon__diagram, .recon__controller .model-tile, .model-switch, .contact-row')]
          .every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)`)).toBe(true);
        expect(await page.evaluate(`(() => {
          const lock = document.querySelector('.recon__lock');
          return lock.scrollWidth <= lock.clientWidth + 1;
        })()`)).toBe(true);
        await page.evaluate("document.querySelectorAll('details').forEach(el => el.open = true)");
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
      });
    });

    it(`fits Uptown Charlotte, the product headline and archive link at ${width}x${height}`, async () => {
      await withPage({ width, height }, async (page) => {
        await page.goto(`${base}/`);
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
        expect(await page.evaluate('document.querySelector(".hero").offsetHeight')).toBe(height);
        expect(await text(page, 'h1')).toBe('Adi Patel');
        expect(await page.evaluate('document.querySelector(".site-nav__brand").getAttribute("href")')).toBe('/');
        expect(await page.evaluate(`[...document.querySelectorAll(".site-nav__links a")].map(a => a.textContent)`))
          .toEqual(['Work', 'Projects', 'Builds', 'Experience', 'Contact']);
        expect(await page.evaluate('document.querySelector(".site-nav__bar").lastElementChild.className')).toBe('hall-link');
        expect(await page.evaluate('document.querySelector(".hall-link").getAttribute("href")')).toBe('/hall');
        expect(await page.evaluate(`['.hall-link', '.hero__actions', '.hero__profiles', '.explore', 'time'].every(selector => {
          const { left, right, top, bottom, width } = document.querySelector(selector).getBoundingClientRect();
          return width > 0 && left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
        })`)).toBe(true);
        expect(await text(page, '.hero__role')).toBe('A software engineer who delivers full products.');
        expect(await page.evaluate(`(() => {
          const city = document.querySelector('.uptown').getBoundingClientRect();
          const intro = document.querySelector('.introduction').getBoundingClientRect();
          return city.width > innerWidth * .48 && city.bottom <= innerHeight &&
            (city.top >= intro.bottom || city.left > document.querySelector('.hero__role').getBoundingClientRect().right - 32);
        })()`)).toBe(true);
        await page.click('.light-switch');
        expect(await page.evaluate('document.documentElement.hasAttribute("data-night")')).toBe(true);
        expect(await page.evaluate(`getComputedStyle(document.querySelector('.home-title')).color`)).toBe('rgb(255, 255, 255)');
        expect(await text(page, '.light-switch span')).toBe('Day view');
        await page.click('.light-switch');
        expect(await page.evaluate('document.documentElement.hasAttribute("data-night")')).toBe(false);
        await page.click('.explore');
        await page.waitFor('location.hash === "#background" && document.activeElement.closest("#background") !== null');
      });
    });
  }

  it('home loads with no third-party requests, storage or errors', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await mounted(page, '#home-sync');
      await mounted(page, '#home-reconciler');
      const origin = new URL(base).origin;
      expect(page.requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:'))).toEqual([]);
      expect(await page.evaluate('localStorage.length + sessionStorage.length + document.cookie.length')).toBe(0);
      expect(await page.evaluate('document.querySelectorAll("figure[data-model]").length')).toBe(2);
    });
  });

  it('the 404 page and case-study pager', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/not-a-page`);
      expect(await text(page, 'h1')).toBe('Nothing at this address');
      await page.goto(`${base}/projects/citadel-ops/`);
      expect(await text(page, '.pager__previous')).toBe('Previous: SEL');
      expect(await text(page, '.pager__next')).toBe('Back to the portfolio');
      await mounted(page, '#cs-reconciler');
    });
  });
});

describe('interactions', () => {
  it('opens the right disclosure for incoming links', async () => {
    await withPage({}, async (page) => {
      await page.goto(base + '/#ledger');
      await page.waitFor('document.querySelector("#ledger").open');
      expect(await visible(page, '#ledger .build-body')).toBe(true);
      await page.evaluate('location.hash = "#record"');
      await page.waitFor('document.querySelector(".skills").open');
      expect(await visible(page, '.record__timeline')).toBe(true);
    });
  });

  it('the record selects a role, cross-references its skills and clears with Escape', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await page.click('.skills > summary');
      await page.click('button[data-row="wells-fargo"]');
      expect(await page.evaluate('document.querySelector(\'button[data-row="wells-fargo"]\').getAttribute("aria-pressed")')).toBe('true');
      expect(await text(page, '[data-record-caption]')).toBe('Wells Fargo, Software Engineer III (Full-Stack). Mar 2026 to now. 9 skills. See the role');
      expect(await page.evaluate('document.querySelector(\'button[data-skill="java"]\').dataset.recordState')).toBe('highlight');
      expect(await page.evaluate('document.querySelector(\'button[data-skill="kotlin"]\').dataset.recordState')).toBe('muted');
      await page.press('ArrowDown');
      expect(await page.evaluate('document.activeElement.dataset.row')).toBe('dominos-backend');
      await page.press('Escape');
      expect(await text(page, '[data-record-caption]')).toBe('Select a role or a skill to cross-reference them.');
    });
  });

  it('the phone menu opens, closes with Escape and returns focus', async () => {
    await withPage({ width: 360, height: 740 }, async (page) => {
      await page.goto(`${base}/`);
      expect(await visible(page, '#nav-sheet')).toBe(false);
      await page.click('[data-menu-toggle]');
      expect(await visible(page, '#nav-sheet')).toBe(true);
      expect(await text(page, '[data-menu-label]')).toBe('Close');
      await page.press('Escape');
      expect(await visible(page, '#nav-sheet')).toBe(false);
      expect(await page.evaluate('document.activeElement.hasAttribute("data-menu-toggle")')).toBe(true);
    });
  });

  it('a section link moves focus to its heading', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await page.click('.site-nav__links [data-section-link="projects"]');
      await page.waitFor('location.hash === "#projects" && document.activeElement.id === "projects-heading"');
    });
  });

  it('copies the email address and announces it', async () => {
    await withPage({}, async (page) => {
      await page.grantClipboard(new URL(base).origin, true);
      await page.goto(`${base}/`);
      await page.click('[data-copy-button]');
      await page.waitFor('document.querySelector("[data-copy-label]").textContent === "Copied"');
      expect(await text(page, '[data-copy-announcement]')).toBe('Email address copied');
      expect(await page.evaluate('navigator.clipboard.readText()')).toBe(email);
    });
  });

  it('a refused copy selects the address and explains', async () => {
    await withPage({}, async (page) => {
      await page.grantClipboard(new URL(base).origin, false);
      await page.goto(`${base}/`);
      await page.click('[data-copy-button]');
      await page.waitFor('!document.querySelector("[data-copy-error]").hidden');
      expect(await text(page, '[data-copy-error]')).toBe("Couldn't copy. The text is selected: press Ctrl+C or ⌘C.");
      expect(await page.evaluate('String(getSelection())')).toBe(email);
    });
  });

  it('the sync model replays both logs after an older event arrives', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await mounted(page, '#home-sync');
      const phone = '#home-sync [data-sync-column="phone"]';
      const laptop = '#home-sync [data-sync-column="laptop"]';
      await page.click(`${phone} [data-sync-online]`);
      await page.click(`${phone} [data-sync-event="solve"]`);
      await page.click(`${laptop} [data-sync-event="miss"]`);
      await page.click(`${phone} [data-sync-event="solve"]`);
      await page.click(`${phone} [data-sync-online]`);
      expect(await logLines(page, '#home-sync')).toEqual([
        'Phone: solve at t5. Offline, kept in its own log.',
        'Phone pulled an older event and replayed. Streak 1.',
        'Laptop pulled an older event and replayed. Streak 1. Both devices agree.',
      ]);
      expect(await page.evaluate('[...document.querySelectorAll("#sel [data-model-lamp] .lamp")].map((lamp) => lamp.dataset.state)')).toEqual(['shown', 'shown', 'shown']);
      expect(await page.evaluate('[...document.querySelectorAll("#home-sync .sync__compare [data-readout-value]")].map((value) => value.textContent)')).toEqual(['1', '1']);
      await page.click('#home-sync [data-model-reset]');
      expect((await logLines(page, '#home-sync')).at(-1)).toBe('Reset.');
    });
  });

  it('the reconciler places a session, and a woken stale controller is refused', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await mounted(page, '#home-reconciler');
      await page.click('#home-reconciler [data-recon-add]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Want 9, have 8. Placed 1 on worker 2.');
      await page.click('#home-reconciler [data-recon-stall]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Controller A stalled. Its lock lapsed. B took the lock. Epoch 5.');
      expect(await text(page, '#home-reconciler [data-recon-stall-label]')).toBe('Wake controller A');
      await page.click('#home-reconciler [data-recon-stall]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Controller A woke with an epoch 4 command. Worker 1 refused: epoch is 5.');
      expect(await visible(page, '#home-reconciler [data-recon-refusal]')).toBe(true);
      await page.click('#home-reconciler [data-model-reset]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Reset.');
      expect(await text(page, '#home-reconciler [data-recon-count]')).toBe('8');
    });
  });

  it('a blocked model shows its resting state and loads on Try again', async () => {
    await withPage({}, async (page) => {
      await page.block(/\/models\/sync\/view\.js/);
      await page.goto(`${base}/`);
      await page.evaluate('document.querySelector("#sel").scrollIntoView({ behavior: "instant" })');
      await page.waitFor('document.querySelector("#home-sync").dataset.modelStatus === "failed"', 15_000);
      expect(await visible(page, '#sel [data-model-load-failure]')).toBe(true);
      expect(await page.evaluate('document.querySelectorAll("#home-sync [data-model-control]:not([hidden])").length')).toBe(0);
      await page.unblock();
      await page.click('#sel [data-model-retry]');
      await page.waitFor('document.querySelector("#home-sync").dataset.modelStatus === "ready"', 15_000);
      expect(await visible(page, '#sel [data-model-load-failure]')).toBe(false);
    });
  });
});

describe('without JavaScript', () => {
  it('shows the static figures, the note and every contact link, and hides script-only controls', async () => {
    await withPage({ javaScript: false }, async (page) => {
      await page.goto(`${base}/`);
      expect(await visible(page, '[data-copy-button]')).toBe(false);
      expect(await visible(page, '[data-menu-toggle]')).toBe(false);
      expect(await visible(page, '#home-sync [data-nojs-note]')).toBe(true);
      expect(await page.evaluate('document.querySelectorAll("#contact li a").length')).toBe(7);
      expect(await page.evaluate('document.querySelectorAll(".record__row").length')).toBe(7);
    });
  });
});
