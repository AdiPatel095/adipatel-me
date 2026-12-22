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
        // The SVG scales with the controls. Its labels must stay readable at both ends of the range.
        expect(await page.evaluate(`[...document.querySelectorAll('.recon__diagram, .recon__controls, .recon__controller .model-tile, .model-switch, .contact-row')]
          .every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)`)).toBe(true);
        expect(await page.evaluate(`(() => {
          const lock = document.querySelector('.recon__lock');
          const status = document.querySelector('.recon__status').getBoundingClientRect();
          const log = document.querySelector('#home-reconciler [data-model-log]').getBoundingClientRect();
          return lock.scrollWidth <= lock.clientWidth + 1 && Math.abs(status.left - log.left) < 1;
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
          const actions = document.querySelector('.hero__actions a:last-child').getBoundingClientRect();
          const profiles = document.querySelector('.hero__profiles').getBoundingClientRect();
          const [south, wells, glass, crown, truist] =
            ['.south-tryon', '.one-wells-fargo', '.one-bank-of-america', '.spire', '.truist-center']
              .map(roof => document.querySelector('.skyline ' + roof).getBoundingClientRect());
          const train = document.querySelector('.blue-line').getBoundingClientRect();
          const sun = document.querySelector('.sun-disc').getBoundingClientRect();
          return city.left <= 0 && city.right >= innerWidth && city.bottom <= innerHeight &&
            south.left >= 0 && truist.right <= innerWidth && train.bottom <= profiles.top &&
            south.right < wells.left && wells.right < glass.left && glass.left < crown.left &&
            crown.left < glass.right && crown.right < truist.left &&
            crown.top < truist.top && truist.top < south.top && south.top < wells.top &&
            (sun.top > actions.bottom || sun.left > actions.right);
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

  it('sends a surge through the visible racks and lets a hot worker cool by touch or keyboard', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/#citadel-ops');
      await page.waitFor('document.activeElement.id === "citadel-ops-heading"');
      await mounted(page, '#home-reconciler');
      const racks = () => page.evaluate(`[...document.querySelectorAll('.fleet [data-rack]')].map(rack =>
        [rack.dataset.state, rack.querySelectorAll('[data-occupied]').length])`);
      await page.click('[data-rack="2"]');
      expect(await racks()).toEqual([['running', 6], ['hot', 2], ['stopped', 0]]);
      await page.click('[data-recon-surge]');
      expect(await text(page, '[data-recon-count]')).toBe('16');
      expect(await text(page, '.recon__waiting [data-readout-value]')).toBe('8');
      expect(await text(page, '[data-recon-running]')).toBe('8');
      await page.evaluate(`document.querySelector('[data-recon-worker="2"] button').focus()`);
      await page.press(' ');
      expect(await racks()).toEqual([['running', 6], ['running', 6], ['running', 4]]);
      expect(await visible(page, '.recon__waiting')).toBe(false);
      expect(await text(page, '[data-recon-running]')).toBe('16');
      expect(await page.evaluate('document.querySelector(".fleet").getAnimations({ subtree: true }).length')).toBe(0);
      await page.click('[data-recon-surge]');
      expect(await racks()).toEqual([['running', 6], ['running', 2], ['stopped', 0]]);
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
    });
  });

  it('animates the third worker starting and cancels the sequence on reset', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.goto(base + '/projects/citadel-ops/');
      await mounted(page, '#cs-reconciler');
      await page.click('[data-recon-surge]');
      await page.waitFor(`document.querySelector('[data-rack="3"]').dataset.state === "starting"`);
      expect((await logLines(page, '#cs-reconciler')).at(-1)).toBe('Changing from 8 to 16 sessions.');
      expect(await text(page, '#cs-reconciler .lead')).toBe('Starting worker 3 to take the extra sessions.');
      expect(await text(page, '[data-recon-running]')).toBe('12');
      await page.click('#cs-reconciler [data-model-reset]');
      await page.waitFor(`document.querySelector(".fleet").getAnimations({ subtree: true })
        .every(animation => animation.effect.getTiming().iterations === Infinity)`);
      expect(await page.evaluate(`document.querySelectorAll(".fleet [data-energized] + .packet").length`)).toBe(3);
      expect(await text(page, '[data-recon-running]')).toBe('8');
      expect(await page.evaluate('document.querySelectorAll("[data-occupied]").length')).toBe(8);
      expect(await text(page, '[data-recon-surge] span')).toBe('Simulate surge');
      expect((await logLines(page, '#cs-reconciler')).at(-1)).toBe('Reset.');
    });
  });

  it('keeps the surge instructions and log in step with the racks on a phone', async () => {
    await withPage({ width: 390, height: 844, reducedMotion: false }, async (page) => {
      await page.goto(base + '/#citadel-ops');
      await page.waitFor('document.activeElement.id === "citadel-ops-heading"');
      await mounted(page, '#home-reconciler');
      const prompt = () => text(page, '#home-reconciler .lead');
      const buttonY = () => page.evaluate('document.querySelector("[data-recon-surge]").offsetTop');
      const resting = await buttonY();
      await page.click('[data-recon-stall]');
      await page.waitFor('document.querySelector("[data-recon-stall][data-wake]")');
      await page.click('[data-recon-stall]');
      expect(await visible(page, '[data-recon-refusal]')).toBe(true);
      await page.click('[data-recon-surge]');
      expect(await visible(page, '[data-recon-refusal]')).toBe(false);
      expect(await prompt()).toBe('Placing new sessions on the workers…');
      expect(await buttonY()).toBe(resting);
      await page.waitFor('document.querySelector("[data-recon-running]").textContent === "16"');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Workers 1 and 2 are full. Started worker 3 and placed 4 on it.');
      expect(await prompt()).toBe('End the surge to release the extra capacity.');
      expect(await buttonY()).toBe(resting);
      await page.click('[data-recon-surge]');
      expect(await prompt()).toBe('Releasing extra sessions…');
      await page.waitFor('document.querySelector("[data-recon-running]").textContent === "8"');
      expect(await prompt()).toBe('Double the load to wake the third worker.');
    });
  });

  it('lights one Charlotte tower at a time and returns focus when the guide closes', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/');
      await page.click('.guide-switch');
      expect(await visible(page, '#landmarks')).toBe(true);
      expect(await page.evaluate('document.querySelector("[data-lit]").id')).toBe('corporate-center');
      for (const id of ['tryon-office', 'wells-office', 'corporate-center', 'truist']) {
        await page.press('Tab');
        expect(await page.evaluate(`[document.activeElement.dataset.towerId,
          ...[...document.querySelectorAll('[data-lit]')].map(el => el.id)]`)).toEqual([id, id]);
        expect(await page.evaluate(`(() => {
          const label = document.activeElement.querySelector('span').getBoundingClientRect();
          return label.left >= 0 && label.right <= innerWidth && label.top > document.querySelector('.hero__actions').getBoundingClientRect().bottom;
        })()`)).toBe(true);
      }
      await page.press('Escape');
      expect(await visible(page, '#landmarks')).toBe(false);
      expect(await page.evaluate('document.activeElement.matches(".guide-switch") && !document.querySelector("[data-lit]")')).toBe(true);
    });
  });

  it('keeps the sunset or night palette through Contact', async () => {
    await withPage({}, async (page) => {
      await page.goto(base + '/');
      for (const color of ['rgb(255, 242, 214)', 'rgb(16, 30, 64)']) {
        await page.evaluate("document.querySelector('#contact').scrollIntoView()");
        await page.waitFor('document.querySelector(".train[data-playing]")');
        expect(await page.evaluate(`['body','.hero','.site-header'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor)`))
          .toEqual([color, color, color]);
        await page.click('.light-switch');
      }
    });
  });

  it('pauses the flock, train and project playback and resumes from the header', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".flight canvas")?.width > 300');
      await page.evaluate('document.querySelector(".call-swifts").focus()');
      await page.press('Enter');
      await page.click('.motion-switch');
      expect(await page.evaluate('document.querySelector(".motion-switch").ariaLabel')).toBe('Resume motion');
      expect(await page.evaluate('document.querySelector(".call-swifts").disabled')).toBe(true);
      await page.waitFor('document.querySelector(".blue-line").getAnimations()[0]?.playState === "paused"');
      await page.click('.motion-switch');
      await page.waitFor('document.querySelector(".blue-line").getAnimations()[0]?.playState === "running"');
      await mounted(page, '#home-reconciler');
      await page.click('[data-recon-surge]');
      await page.evaluate('document.querySelector(".motion-switch").click()');
      expect(await text(page, '[data-recon-running]')).toBe('16');
      await page.waitFor(`document.querySelector('.fleet').getAnimations({ subtree: true })
        .every(animation => animation.playState === "paused")`);
      await page.evaluate('document.querySelector(".motion-switch").click()');
      await page.waitFor(`document.querySelector('.fleet').getAnimations({ subtree: true })
        .filter(animation => animation.animationName === 'traffic' && animation.playState === 'running').length === 4`);
    });
  });

  it('restores the illustrated birds if motion is reduced during a flight', async () => {
    await withPage({ width: 440, height: 956, reducedMotion: false }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".hero[data-flight]")');
      await page.click('.guide-switch');
      await page.click('.call-swifts');
      expect(await visible(page, '#landmarks')).toBe(false);
      await page.click('.light-switch');
      await page.waitFor('document.documentElement.hasAttribute("data-night")');
      await page.setReducedMotion(true);
      await page.waitFor('!document.querySelector(".hero[data-flight]")');
      expect(await visible(page, '.flight canvas')).toBe(false);
      expect(await visible(page, '.motion-switch')).toBe(false);
      await page.setReducedMotion(false);
      await page.waitFor('document.querySelector(".hero[data-flight]")');
      expect(await page.evaluate('document.querySelectorAll(".flight canvas").length')).toBe(1);
      expect(await visible(page, '.motion-switch')).toBe(true);
    });
  });

  it('keeps the drawing and landmarks usable without the optional flock module', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.block(/\/swifts\.js/);
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".uptown[data-playing]")');
      expect(await visible(page, '.swifts')).toBe(true);
      expect(await visible(page, '.call-swifts')).toBe(false);
      await page.click('.guide-switch');
      expect(await visible(page, '#landmarks')).toBe(true);
    });
  });

  for (const reducedMotion of [false, true]) {
    it(`links sunset and train travel to scroll with reduced motion ${reducedMotion}`, async () => {
      await withPage({ reducedMotion }, async (page) => {
        await page.goto(base + '/');
        const positions = () => page.evaluate<number[]>(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          resolve([box('.solar-orbit').top - box('.uptown').top, box('.rail-progress svg').left]);
        })))`);
        const start = await positions();
        await page.evaluate('window.scrollTo(0, innerHeight * .45)');
        const middle = await positions();
        await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
        const end = await positions();
        if (reducedMotion) {
          expect(await visible(page, '.motion-switch')).toBe(false);
          expect(await visible(page, '.call-swifts')).toBe(false);
          expect(await visible(page, '.flight canvas')).toBe(false);
          expect(middle).toEqual(start);
          expect(end).toEqual(start);
        } else {
          expect(middle[0] - start[0]).toBeGreaterThan(40);
          expect(middle[1]).toBeGreaterThan(start[1]);
          expect(end[1]).toBeGreaterThan(middle[1]);
        }
      });
    });

    it(`plays illustrations only in view and with motion allowed (reduced motion ${reducedMotion})`, async () => {
      await withPage({ reducedMotion }, async (page) => {
        await page.goto(base + '/');
        await page.waitFor('document.querySelector(".uptown[data-playing]")');
        const animated = (selector: string) => page.evaluate(
          `document.querySelector(${JSON.stringify(selector)}).getAnimations({ subtree: true }).length > 0`,
        );
        expect(await animated('.blue-line')).toBe(!reducedMotion);
        expect(await animated('.threadpilot')).toBe(false);
        await page.evaluate('document.querySelector(".threadpilot").scrollIntoView({block: "center"})');
        await page.waitFor('document.querySelector(".threadpilot[data-playing]")');
        expect(await animated('.voice')).toBe(!reducedMotion);
        expect(await animated('.blue-line')).toBe(false);
        await page.evaluate('document.querySelector(".train").scrollIntoView()');
        await page.waitFor('document.querySelector(".train[data-playing]")');
        expect(await animated('.train')).toBe(!reducedMotion);
      });
    });
  }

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
      for (const selector of ['.call-swifts', '.light-switch', '.motion-switch', '.guide-switch', '#landmarks', '[data-copy-button]']) {
        expect(await visible(page, selector)).toBe(false);
      }
      expect(await visible(page, '[data-menu-toggle]')).toBe(false);
      expect(await visible(page, '#home-sync [data-nojs-note]')).toBe(true);
      expect(await visible(page, '#home-reconciler [data-nojs-note]')).toBe(true);
      expect(await visible(page, '.fleet')).toBe(true);
      expect(await page.evaluate('document.querySelectorAll(".fleet [data-occupied]").length')).toBe(8);
      expect(await visible(page, '[data-recon-surge]')).toBe(false);
      expect(await page.evaluate('document.querySelectorAll("#contact li a").length')).toBe(7);
      expect(await page.evaluate('document.querySelectorAll(".record__row").length')).toBe(7);
    });
  });
});
