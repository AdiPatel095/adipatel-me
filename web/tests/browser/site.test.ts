// Browser tests against a running server (BASE_URL). `cargo run --release -- test-browser`
// builds the site, starts the server and runs these with headless Chrome.

import { after, before, describe, it } from 'node:test';
import { expect } from '../expect.js';
import { Browser, type Page } from './cdp.js';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:8080';
const email = 'adipatel095@gmail.com';
let browser: Browser;

before(async () => {
  browser = await Browser.launch({ gpu: process.env.SITE_DISABLE_GPU !== '1' });
});
after(async () => {
  await browser.close();
});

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
  const disclosure = figure === '#home-approval' ? '#treno' : figure === '#home-reconciler' ? '#citadel-ops' : null;
  if (disclosure && !(await visible(page, figure))) {
    const summary = disclosure + ' summary';
    // Let the disclosure finish its own scroll before centering a model to test it.
    await page.evaluate(`document.querySelector('${summary}').scrollIntoView({block: 'end'})`);
    await page.click(summary);
    await page.waitFor(`Math.abs(document.querySelector('${summary}').getBoundingClientRect().top -
      document.querySelector('.site-nav__bar').getBoundingClientRect().bottom) <= 1`);
  }
  await page.evaluate(
    `document.querySelector(${JSON.stringify(figure)}).scrollIntoView({ block: 'center', behavior: 'instant' })`,
  );
  await page.waitFor(`document.querySelector(${JSON.stringify(figure)}).dataset.modelStatus === 'ready'`, 10_000);
}

const logLines = (page: Page, figure: string) =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll(${JSON.stringify(`${figure} [data-log-line]`)})].map((line) => line.textContent)`,
  );
const text = (page: Page, selector: string) =>
  page.evaluate<string | null>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
const visible = (page: Page, selector: string) =>
  page.evaluate<boolean>(
    `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.checkVisibility(); })()`,
  );

describe('HTTP', () => {
  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(new URL(path, base), { headers, redirect: 'manual' });

  it('sets the security headers and the cache rules', async () => {
    const home = await get('/');
    expect(home.status).toBe(200);
    expect(home.headers.get('content-security-policy')).toBe(
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'",
    );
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
    const slashless = await get('/projects/treno');
    expect([slashless.status, slashless.headers.get('location')]).toEqual([301, '/projects/treno/']);
  });

  it('only indexes the current case studies', async () => {
    const sitemap = await (await get('/sitemap.xml')).text();
    for (const route of ['/projects/treno/', '/projects/citadel-ops/']) {
      expect(sitemap.includes(route)).toBe(true);
    }
    expect(sitemap.includes('/projects/sel/')).toBe(false);
    expect((await get('/projects/sel/')).status).toBe(404);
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
  for (const [width, height] of [
    [360, 800],
    [440, 956],
    [1280, 800],
    [1920, 1080],
    [3840, 2160],
  ]) {
    it(`keeps the portfolio sections and controls aligned at ${width}x${height}`, async () => {
      await withPage({ width, height }, async (page) => {
        await page.goto(base + '/');
        expect(
          await page.evaluate(`[...document.querySelectorAll('.features h3')].map(h => h.textContent)`),
        ).toEqual(['HexThrone', 'ThreadPilot']);
        expect(
          await page.evaluate(`(() => {
          const bar = document.querySelector('.site-nav__bar').getBoundingClientRect();
          return [...document.querySelectorAll('.hero__base, .hero__identity, .highlights, .routing, .collection, #contact .container, .site-footer__row')]
            .every(el => {
              const rect = el.getBoundingClientRect();
              return Math.abs(rect.left - bar.left) < 1 && Math.abs(rect.right - bar.right) < 1;
            });
        })()`),
        ).toBe(true);
        if (width >= 1200) {
          expect(
            await page.evaluate(`(() => {
            const box = selector => document.querySelector(selector).getBoundingClientRect();
            return box('.collection nav').right <= box('[data-art=voxels]').left &&
              box('[data-art=voxels]').right <= box('.descriptions').left &&
              box('#education .kinetic').bottom < box('#education h3').top;
          })()`),
          ).toBe(true);
        }
        expect(
          await page.evaluate(`[...document.querySelectorAll('[data-choice]')].every(link =>
          document.querySelector(link.hash) && link.getBoundingClientRect().height >= 44)`),
        ).toBe(true);
        await mounted(page, '#home-reconciler');
        await page.click('#home-reconciler [data-recon-stall]');
        // The SVG scales with the controls. Its labels must stay readable at both ends of the range.
        expect(
          await page.evaluate(`[...document.querySelectorAll('.recon__diagram, .recon__controls, .recon__controller .model-tile, .model-switch, .contact-row')]
          .every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)`),
        ).toBe(true);
        expect(
          await page.evaluate(`(() => {
          const lock = document.querySelector('.recon__lock');
          const status = document.querySelector('.recon__status').getBoundingClientRect();
          const log = document.querySelector('#home-reconciler [data-model-log]').getBoundingClientRect();
          return lock.scrollWidth <= lock.clientWidth + 1 && (innerWidth >= 1030 ? status.left > log.right : Math.abs(status.left - log.left) < 1);
        })()`),
        ).toBe(true);
        await page.evaluate("document.querySelectorAll('details').forEach(el => el.open = true)");
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
      });
    });

    it(`fits the field, identity, controls and archive link at ${width}x${height}`, async () => {
      await withPage({ width, height }, async (page) => {
        await page.goto(`${base}/`);
        expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width);
        await page.waitFor('document.querySelector(".hero[data-painted]")');
        expect(
          await page.evaluate('document.querySelector(".hero").getBoundingClientRect().bottom'),
        ).toBeLessThanOrEqual(height + 1);
        expect(await text(page, 'h1')).toBe('Adi Patel');
        expect(await page.evaluate('document.querySelector(".site-nav__brand").getAttribute("href")')).toBe('/');
        expect(
          await page.evaluate(`[...document.querySelectorAll(".site-nav__links a")].map(a => a.textContent)`),
        ).toEqual(['Work', 'Projects', 'Builds', 'Experience', 'Contact']);
        expect(await page.evaluate('document.querySelectorAll(".hall-link").length')).toBe(1);
        expect(await page.evaluate('document.querySelector(".hall-link").getAttribute("href")')).toBe('/hall');
        expect(
          await page.evaluate(`['.hall-link', '.open-field', '.explore', '.hero a[download]', '.hero__intro', 'time', '.hero canvas', '[data-fields]'].every(selector => {
          const { left, right, top, bottom, width } = document.querySelector(selector).getBoundingClientRect();
          return width > 0 && left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight + 1;
        })`),
        ).toBe(true);
        expect(await page.evaluate('document.querySelector(".profession").textContent.trim()')).toBe(
          'Full-stack engineer at Wells Fargo',
        );
        expect(
          await page.evaluate(`(() => {
          const r = selector => document.querySelector(selector).getBoundingClientRect();
          const buttons = r('[data-fields]'), orbit = r('.hero__orbit'), actions = r('.hero__actions');
          return r('.hero canvas').width === innerWidth &&
            (orbit.left >= actions.right || orbit.top >= actions.bottom) &&
            buttons.top >= orbit.bottom - 1 && buttons.bottom <= r('.hero__base').top &&
            r('.hall-link').left > r('.open-field').right &&
            [...document.querySelectorAll('.hero a, .hero button')].filter(el => el.checkVisibility()).every(el => {
              const b = el.getBoundingClientRect();
              return b.height >= 44 && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
            });
        })()`),
        ).toBe(true);
        await page.click('.explore');
        await page.waitFor('location.hash === "#work" && document.activeElement.id === "work-heading"');
        expect(await page.evaluate(`[...document.querySelectorAll('.highlight h3')].map(h => h.textContent)`))
          .toEqual(['Wells Fargo', "Domino's", 'Treno', 'Citadel Ops', 'How I use AI']);
        expect(await page.evaluate(`document.querySelector('.highlights').getBoundingClientRect().bottom`))
          .toBeLessThanOrEqual(width >= 1200 ? height : height * 2);
      });
    });
  }

  it('home loads with no third-party requests, storage or errors', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await mounted(page, '#home-approval');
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
      expect(await text(page, '.pager__previous')).toBe('Previous: Treno');
      expect(await text(page, '.pager__next')).toBe('Back to the portfolio');
      await mounted(page, '#cs-reconciler');
    });
  });
});

describe('interactions', () => {
  it('takes the reader to the selected detail and back to the work overview', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/');
      await page.click('.explore');
      for (const id of ['funnel', 'agent-instructions', 'dominos-backend', 'more-projects', 'experience', 'record']) {
        const selector = `.highlights a[href="#${id}"]`;
        await page.evaluate(`document.querySelector('${selector}').focus()`);
        await page.press('Enter');
        const active = id === 'record'
          ? 'document.querySelector(".skills").open && !!document.activeElement.closest("#record")'
          : `document.activeElement.id === "${id}-heading"`;
        await page.waitFor(`location.hash === "#${id}" && ${active}`);
        expect(await page.evaluate(`(() => {
          const r = document.activeElement.getBoundingClientRect();
          return r.top >= document.querySelector('.site-nav__bar').getBoundingClientRect().bottom &&
            r.bottom <= innerHeight;
        })()`), id).toBe(true);
        await page.evaluate('history.back()');
        await page.waitFor('location.hash === "#work" && document.activeElement.id === "work-heading"');
      }
      await page.evaluate('history.forward()');
      await page.waitFor('location.hash === "#record" && !!document.activeElement.closest("#record")');
      await page.evaluate('history.back()');
      await page.waitFor('location.hash === "#work" && document.activeElement.id === "work-heading"');
      for (const slug of ['treno', 'citadel-ops']) {
        await page.click(`.highlights a[href="/projects/${slug}/"]`);
        await page.waitFor(`location.pathname === "/projects/${slug}/" && !!document.getElementById("case-study-title")`);
        await page.evaluate('history.back()');
        await page.waitFor('location.hash === "#work" && !!document.getElementById("work-heading")');
      }
    });
  });

  for (const [width, height] of [[1280, 720], [1440, 900], [3840, 2160]]) {
    it(`keeps both project actions under the pointer through hover and disclosure at ${width}×${height}`, async () => {
      await withPage({ width, height, reducedMotion: false }, async (page) => {
        await page.goto(base + '/');
        expect(await page.evaluate("matchMedia('(hover: hover)').matches")).toBe(true);
        // Aim at the actual words, not the center of a potentially much larger hit area.
        const labels = () => page.evaluate<number[][]>(`Array.from(
          document.querySelectorAll('.model-panel__link, .lab summary'), el => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const r = range.getBoundingClientRect();
            return [r.x + r.width / 2, r.y + r.height / 2];
          })`);
        for (const [i, id] of ['treno', 'citadel-ops'].entries()) {
          await page.moveTo(0, 0);
          await page.evaluate(`document.querySelector('#${id} summary').scrollIntoView({block:'end'})`);
          const initial = await labels();
          const [x, y] = initial[2 * i + 1];
          const startX = width * (i / 2 + 0.33);
          const startY = y - height * 0.21;
          await page.moveTo(startX, startY);
          await page.waitFor(`document.querySelector('#${id} .project-cover:hover') !== null`);
          await new Promise(resolve => setTimeout(resolve, 700));
          expect(await labels(), id + ' cover hover').toEqual(initial);
          for (let step = 1; step <= 8; step++) {
            await page.moveTo(startX + (x - startX) * step / 8, startY + (y - startY) * step / 8);
          }
          await new Promise(resolve => setTimeout(resolve, 700));
          expect(await labels(), id + ' summary hover').toEqual(initial);
          await page.clickAt(x, y);
          await page.waitFor(`!!document.querySelector('#${id} .lab[open] [data-model-status=ready]')`);
          await page.waitFor(`document.querySelector('#${id} .model-figure__controls').getBoundingClientRect().bottom <= innerHeight`);
          await page.waitFor(`document.querySelector('#${id} summary').getBoundingClientRect().top <=
            parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 1`);
          const opened = await labels();
          for (const [n, [left, top]] of opened.entries()) {
            const target = n % 2 ? 'summary' : '.project-cover';
            const project = n < 2 ? 'treno' : 'citadel-ops';
            expect(await page.evaluate(`!!document.elementFromPoint(${left},${top}).closest('#${project} ${target}')`)).toBe(true);
          }
          const [otherX, otherY] = opened[i === 0 ? 3 : 1];
          await page.moveTo(otherX, otherY);
          await page.clickAt(otherX, otherY);
          const other = i === 0 ? 'citadel-ops' : 'treno';
          await page.waitFor(`!!document.querySelector('#${other} .lab[open] [data-model-status=ready]')`);
          expect(await page.evaluate("document.querySelectorAll('.lab[open]').length")).toBe(1);
          await page.press('Enter');
          expect(await page.evaluate("document.querySelector('.lab[open]')")).toBeNull();
          await page.press(' ');
          await page.waitFor(`!!document.querySelector('#${other} .lab[open]')`);
          await page.click('#' + other + ' summary');
        }
      });
    });
  }

  for (const [width, height] of [[320, 568], [568, 320]]) {
    it(`puts usable model controls within reach after a tap at ${width}×${height}`, async () => {
      await withPage({}, async (page) => {
        await page.emulatePhone(width, height);
        await page.goto(base + '/');
        for (const [id, action] of [['treno', '[data-approval=propose]'], ['citadel-ops', '[data-recon-surge]']]) {
          await page.evaluate(`document.querySelector('#${id} summary').scrollIntoView({block:'end'})`);
          await page.tap(width * 0.8, height - 30);
          await page.waitFor(`!!document.querySelector('#${id} details[open] [data-model-status=ready]')`);
          const [x, y, bottom] = await page.evaluate<number[]>(`(() => {
            const r = document.querySelector('#${id} ${action}').getBoundingClientRect();
            return [r.x + r.width / 2, r.y + r.height / 2, r.bottom];
          })()`);
          expect(bottom).toBeLessThanOrEqual(height);
          await page.tap(x, y);
          await page.waitFor(id === 'treno'
            ? 'document.querySelector("#home-approval .approval__proposal").textContent.includes("version 1")'
            : 'document.querySelector("[data-recon-count]").textContent === "160"');
          expect(await page.evaluate('location.pathname')).toBe('/');
        }
      });
    });
  }

  it('keeps the first menu item reachable on a short landscape screen', async () => {
    await withPage({ width: 568, height: 320 }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('!!document.querySelector(".hero[data-painted]")');
      await page.click('[data-menu-toggle]');
      expect(await page.evaluate(`document.querySelector('.site-nav__link').getBoundingClientRect().top >=
        document.querySelector('.site-nav__bar').getBoundingClientRect().bottom`)).toBe(true);
      await page.click('[data-section-link=work]');
      await page.waitFor('document.activeElement.id === "work-heading"');
      await page.click('[data-menu-toggle]');
      await page.click('.menu-base a[href="/#education"]');
      await page.waitFor('document.activeElement.id === "education-heading"');
      expect(await page.evaluate('document.activeElement.getBoundingClientRect().bottom')).toBeLessThanOrEqual(320);
    });
  });

  it('places incoming stacked items and their keyboard focus below the header on a small phone', async () => {
    await withPage({ width: 320, height: 568 }, async (page) => {
      await page.goto(base + '/');
      for (const id of ['pipeline', 'threadpilot', 'dominos-support', 'college', 'home-approval', 'home-reconciler']) {
        await page.evaluate(`location.hash = '#${id}'`);
        const focus = id.startsWith('home-') ? id : id + '-heading';
        await page.waitFor(`document.activeElement.id === '${focus}'`);
        expect(await page.evaluate(`(() => {
          const r = document.activeElement.getBoundingClientRect();
          return r.top >= document.querySelector('.site-nav__bar').getBoundingClientRect().bottom && r.top < innerHeight - 44;
        })()`), id).toBe(true);
      }
    });
  });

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
      expect(
        await page.evaluate(
          'document.querySelector(\'button[data-row="wells-fargo"]\').getAttribute("aria-pressed")',
        ),
      ).toBe('true');
      expect(await text(page, '[data-record-caption]')).toBe(
        'Wells Fargo, Software Engineer III (Full-Stack). Mar 2026 to now. 9 skills. See the role',
      );
      expect(
        await page.evaluate('document.querySelector(\'button[data-skill="java"]\').dataset.recordState'),
      ).toBe('highlight');
      expect(
        await page.evaluate('document.querySelector(\'button[data-skill="kotlin"]\').dataset.recordState'),
      ).toBe('muted');
      expect(await page.evaluate('document.querySelectorAll(".record__edges path").length')).toBe(9);
      await page.press('ArrowDown');
      expect(await page.evaluate('document.activeElement.dataset.row')).toBe('dominos-backend');
      await page.press('Escape');
      expect(await text(page, '[data-record-caption]')).toBe('Select a role or a skill to cross-reference them.');
    });
  });

  it('cross-references every row and skill and clears without losing keyboard focus', async () => {
    await withPage({ width: 820, height: 1180 }, async (page) => {
      await page.goto(base + '/#record');
      // Native fragment navigation expands details before the page finishes placing focus.
      await page.waitFor('!!document.activeElement?.closest("#record") && document.querySelector(".skills").open');
      for (const [kind, opposite] of [['row', 'skill'], ['skill', 'row']]) {
        const ids = await page.evaluate<string[]>(
          `Array.from(document.querySelectorAll('button[data-${kind}]'), e => e.dataset.${kind})`,
        );
        expect(ids.length).toBeGreaterThan(0);
        for (const id of ids) {
          const selector = `button[data-${kind}="${id}"]`;
          await page.evaluate(`document.querySelector('${selector}').scrollIntoView({block: 'center'})`);
          await page.click(selector);
          expect(await page.evaluate(`(() => {
            const el = document.querySelector('${selector}');
            const uses = el.dataset.uses.split(' ').filter(Boolean);
            return el.ariaPressed === 'true' && [...document.querySelectorAll('button[data-${opposite}]')].every(
              e => e.dataset.recordState === (uses.includes(e.dataset.${opposite}) ? 'highlight' : 'muted')
            );
          })()`), id).toBe(true);
        }
        await page.evaluate('document.querySelector(".record__clear").focus()');
        await page.press('Enter');
        expect(await page.evaluate(`document.activeElement.dataset.${kind}`)).toBe(ids.at(-1));
        expect(await page.evaluate('document.querySelectorAll("#record [data-record-state]").length')).toBe(0);
      }
      await page.press('Home');
      expect(await page.evaluate(`(() => {
        const r = document.activeElement.getBoundingClientRect();
        return document.activeElement.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })()`)).toBe(true);
    });
  });

  it('the phone menu opens, closes with Escape and returns focus', async () => {
    await withPage({ width: 360, height: 740 }, async (page) => {
      await page.goto(`${base}/`);
      expect(await visible(page, '#nav-sheet')).toBe(false);
      await page.click('[data-menu-toggle]');
      expect(await visible(page, '#nav-sheet')).toBe(true);
      expect(await text(page, '[data-menu-label]')).toBe('Close');
      expect(await page.evaluate('document.activeElement.matches("dialog:modal [data-menu-toggle]")')).toBe(true);
      await page.evaluate('document.querySelector(".site-nav__brand").focus()');
      await page.press('Tab', 8);
      expect(await page.evaluate('document.activeElement.matches(".menu-base a[download]")')).toBe(true);
      await page.press('Tab');
      expect(await page.evaluate('document.activeElement.matches(".site-nav__brand")')).toBe(true);
      await page.press('Escape');
      expect(await visible(page, '#nav-sheet')).toBe(false);
      expect(await page.evaluate('document.activeElement.hasAttribute("data-menu-toggle")')).toBe(true);
      await page.click('.open-field');
      await page.evaluate(
        'document.querySelector("dialog:modal").dispatchEvent(new Event("cancel", {cancelable:true}))',
      );
      expect(await visible(page, '#nav-sheet')).toBe(false);
      expect(await page.evaluate('document.activeElement.matches(".open-field")')).toBe(true);
    });
  });

  it('a section link moves focus to its heading', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await page.click('.open-field');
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
      expect(await text(page, '[data-copy-error]')).toBe(
        "Couldn't copy. The text is selected: press Ctrl+C or ⌘C.",
      );
      expect(await page.evaluate('String(getSelection())')).toBe(email);
    });
  });

  for (const [route, figure] of [['/', '#home-approval'], ['/projects/treno/', '#cs-approval']]) {
    it('prevents stale approvals, supports rejection and applies a fresh proposal on ' + route, async () => {
      await withPage({ width: 390, height: 844 }, async (page) => {
        await page.goto(base + route);
        await mounted(page, figure);
        const control = (name: string) => figure + ' [data-approval=' + name + ']';
        const act = (name: string) => page.click(control(name));
        const lane = () => page.evaluate(`document.querySelector('${figure} .approval__task').parentElement.dataset.lane`);
        const last = async () => (await logLines(page, figure)).at(-1);
        expect(await lane()).toBe('Draft');
        await act('propose');
        await act('edit');
        await act('approve');
        expect(await last()).toBe('Blocked. The task changed. Propose a new move and approve it.');
        expect(await lane()).toBe('Draft');
        await act('propose');
        await act('reject');
        expect(await lane()).toBe('Draft');
        await act('propose');
        await page.evaluate(`document.querySelector('${control('approve')}').focus()`);
        await page.press('Enter');
        expect(await lane()).toBe('Review');
        expect(await text(page, figure + ' [data-version]')).toBe('Version 3');
        expect(await page.evaluate(`document.querySelectorAll('[data-model-lamp] .lamp[data-state=shown]').length`)).toBe(3);
        await act('reset');
        expect(await lane()).toBe('Draft');
        expect(await last()).toBe('Reset.');
        expect(await text(page, figure + ' [data-version]')).toBe('Version 1');
      });
    });
  }

  it('makes every group of additional projects readable on a small phone', async () => {
    await withPage({ width: 320, height: 568 }, async (page) => {
      await page.goto(base + '/#more-projects');
      await page.waitFor('document.activeElement.id === "more-projects-heading"');
      for (const [index, count] of [3, 4, 3, 3].entries()) {
        const group = '.project-groups details:nth-child(' + (index + 1) + ')';
        const summary = group + ' summary';
        if (index === 0) await page.click(summary);
        expect(await visible(page, group + ' dl')).toBe(false);
        await page.evaluate(`document.querySelector('${summary}').focus()`);
        await page.press('Enter');
        expect(await visible(page, group + ' dl')).toBe(true);
        expect(await page.evaluate(`document.querySelectorAll('${group} dt .small').length`)).toBe(count);
        expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
        await page.press(' ');
        expect(await visible(page, group + ' dl')).toBe(false);
      }
    });
  });

  it('the reconciler places a batch of runtimes, and a woken stale controller is refused', async () => {
    await withPage({}, async (page) => {
      await page.goto(`${base}/`);
      await mounted(page, '#home-reconciler');
      await page.click('#home-reconciler [data-recon-add]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Want 90, have 80. Placed 10 on cell 2.');
      await page.click('#home-reconciler [data-recon-stall]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe(
        'Controller A stalled. Its lock lapsed. B took the lock. Epoch 5.',
      );
      expect(await text(page, '#home-reconciler [data-recon-stall-label]')).toBe('Wake controller A');
      await page.click('#home-reconciler [data-recon-stall]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe(
        'Controller A woke with an epoch 4 command. Cell 1 refused: epoch is 5.',
      );
      expect(await visible(page, '#home-reconciler [data-recon-refusal]')).toBe(true);
      await page.click('#home-reconciler [data-model-reset]');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe('Reset.');
      expect(await text(page, '#home-reconciler [data-recon-count]')).toBe('80');
    });
  });

  it('sends a surge through the visible racks and lets a hot cell cool by touch or keyboard', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/#citadel-ops');
      await page.waitFor('document.activeElement.id === "citadel-ops-heading"');
      await mounted(page, '#home-reconciler');
      const racks = () =>
        page.evaluate(`[...document.querySelectorAll('.fleet [data-rack]')].map(rack =>
        [rack.dataset.state, rack.querySelectorAll('[data-occupied]').length])`);
      await page.click('[data-rack="2"]');
      expect(await racks()).toEqual([
        ['running', 6],
        ['hot', 2],
        ['stopped', 0],
      ]);
      await page.click('[data-recon-surge]');
      expect(await text(page, '[data-recon-count]')).toBe('160');
      expect(await text(page, '.recon__waiting [data-readout-value]')).toBe('80');
      expect(await text(page, '[data-recon-running]')).toBe('80');
      await page.evaluate(`document.querySelector('[data-recon-worker="2"] button').focus()`);
      await page.press(' ');
      expect(await racks()).toEqual([
        ['running', 6],
        ['running', 6],
        ['running', 4],
      ]);
      expect(await visible(page, '.recon__waiting')).toBe(false);
      expect(await text(page, '[data-recon-running]')).toBe('160');
      expect(await page.evaluate(`[...document.querySelectorAll('.recon__worker [data-tile-state]')].map(el => el.textContent)`))
        .toEqual(['60 of 60', '60 of 60', '40 of 60']);
      expect(await page.evaluate('document.querySelector(".fleet").getAnimations({ subtree: true }).length')).toBe(
        0,
      );
      await page.click('[data-recon-surge]');
      expect(await racks()).toEqual([
        ['running', 6],
        ['running', 2],
        ['stopped', 0],
      ]);
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(390);
    });
  });

  it('animates the third cell starting and cancels the sequence on reset', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.goto(base + '/projects/citadel-ops/');
      await mounted(page, '#cs-reconciler');
      await page.click('[data-recon-surge]');
      await page.waitFor(`document.querySelector('[data-rack="3"]').dataset.state === "starting"`);
      expect((await logLines(page, '#cs-reconciler')).at(-1)).toBe('Changing from 80 to 160 runtimes.');
      expect(await text(page, '#cs-reconciler .lead')).toBe('Starting cell 3 to take the extra runtimes.');
      expect(await text(page, '[data-recon-running]')).toBe('120');
      await page.click('#cs-reconciler [data-model-reset]');
      await page.waitFor(`document.querySelector(".fleet").getAnimations({ subtree: true })
        .every(animation => animation.effect.getTiming().iterations === Infinity)`);
      expect(await page.evaluate(`document.querySelectorAll(".fleet [data-energized] + .packet").length`)).toBe(3);
      expect(await text(page, '[data-recon-running]')).toBe('80');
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
      expect(await prompt()).toBe('Placing new runtimes on the cells…');
      expect(await buttonY()).toBe(resting);
      await page.waitFor('document.querySelector("[data-recon-running]").textContent === "160"');
      expect((await logLines(page, '#home-reconciler')).at(-1)).toBe(
        'Cells 1 and 2 are full. Started cell 3 and placed 40 on it.',
      );
      expect(await prompt()).toBe('End the surge to release the extra capacity.');
      expect(await buttonY()).toBe(resting);
      await page.click('[data-recon-surge]');
      expect(await prompt()).toBe('Releasing extra runtimes…');
      await page.waitFor('document.querySelector("[data-recon-running]").textContent === "80"');
      expect(await prompt()).toBe('Double the load to wake the third cell.');
    });
  });

  it('reprojects a static attractor on demand and opens the map from the same surface', async () => {
    await withPage({ reducedMotion: true }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".hero[data-painted]")');
      expect(await visible(page, '.motion-switch')).toBe(false);
      const dimensions = () => page.evaluate(`(() => {
        const c = document.querySelector('.hero canvas');
        return [c.clientWidth, c.clientHeight, c.width, c.height];
      })()`);
      const size = await dimensions();
      const original = await page.capture('.hero canvas');
      await page.drag('.hero__orbit', 0.82, 0.24);
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Aizawa');
      expect((await page.capture('.hero canvas')) === original).toBe(false);
      await page.drag('.hero__orbit', 0.25, 0.7);
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Lorenz');
      expect((await page.capture('.hero canvas')) === original).toBe(true);
      await page.click('.hero__orbit');
      expect(await visible(page, '#nav-sheet')).toBe(true);
      // Modal dialogs make the rest of the page inert without an attribute.
      expect(
        await page.evaluate(`(() => {
        const focused = document.activeElement;
        document.querySelector('.open-field').focus();
        document.querySelector('footer a').focus();
        return focused === document.activeElement && focused.matches('dialog:modal [data-menu-toggle]');
      })()`),
      ).toBe(true);
      expect((await page.capture('.hero canvas')) === original).toBe(false);
      expect(await dimensions()).toEqual(size);
      await page.press('Escape');
      expect(await dimensions()).toEqual(size);
      expect(
        await page.evaluate(`(() => {
        document.querySelector('.open-field').focus();
        return document.activeElement.matches('.open-field');
      })()`),
      ).toBe(true);
    });
  });

  it('bounds the phone drawing buffer, takes touch input and keeps working after GPU loss', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.emulatePhone(390, 844);
      await page.goto(base + '/');
      const ready = 'document.querySelector(".hero[data-painted] canvas")';
      await page.waitFor(ready);
      const pixels =
        'document.querySelector(".hero canvas").width * document.querySelector(".hero canvas").height';
      expect(await page.evaluate(pixels)).toBeLessThanOrEqual(842000);
      const orbitY = await page.evaluate<number>(`(() => {
        const r = document.querySelector('.hero__orbit').getBoundingClientRect();
        return r.top + r.height / 2;
      })()`);
      await page.swipe(320, orbitY, 75);
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Aizawa');
      const gpuAvailable = await page.evaluate(`!!document.createElement('canvas').getContext('webgl2',
        {failIfMajorPerformanceCaveat: true})`);
      if (gpuAvailable) {
        expect(
          await page.evaluate(`(() => {
          const gl = document.querySelector(".hero canvas").getContext('webgl2');
          if (!gl || gl.getError() !== gl.NO_ERROR) return false;
          gl.getExtension('WEBGL_lose_context').loseContext();
          return true;
        })()`),
        ).toBe(true);
        await page.waitFor(`${ready}?.getContext('2d')`);
      }
      expect(await page.evaluate(pixels)).toBeLessThanOrEqual(322000);
      await page.swipe(320, orbitY, 75);
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Thomas');
      await page.click('.open-field');
      await page.waitFor('document.querySelector("dialog:modal #nav-sheet:not([hidden])")');
      await page.press('Escape');
      expect(await visible(page, '#nav-sheet')).toBe(false);
      // Escape before the deferred open runs must also cancel the request.
      await page.evaluate(`document.querySelector('.open-field').click();
        document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
        new Promise(resolve => setTimeout(resolve, 20))`);
      expect(await page.evaluate('document.querySelector("main").inert')).toBe(false);
      expect(await page.evaluate('document.querySelector("dialog:modal") === null')).toBe(true);
      expect(await visible(page, '#nav-sheet')).toBe(false);
    });
  });

  it('builds a particle index on demand on case pages', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/projects/treno/');
      await page.click('[data-menu-toggle]');
      await page.waitFor('document.querySelector("#nav-sheet[data-painted] canvas")');
      await page.click('[data-section-link="builds"]');
      // On a cross-page jump the new URL can arrive before the document has a body.
      await page.waitFor('location.hash === "#builds" && document.activeElement?.id === "builds-heading"');
    });
  });

  it('keeps the first tap on Work when the case menu finishes loading on a phone', async () => {
    await withPage({}, async (page) => {
      await page.emulatePhone(320, 568);
      await page.goto(base + '/projects/citadel-ops/');
      // Read synchronously while the dynamic import is still pending.
      const [x, y] = await page.evaluate<number[]>(`(() => {
        document.querySelector('[data-menu-toggle]').click();
        const box = document.querySelector('[data-section-link=work]').getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
      })()`);
      await page.waitFor('document.querySelector("#nav-sheet[data-painted] canvas")');
      await page.tap(x, y);
      await page.waitFor('location.hash === "#work" && document.activeElement?.id === "work-heading"');
    });
  });

  it('keeps rotating without measuring links every frame and realigns on resize and menu scroll', async () => {
    await withPage({ reducedMotion: false, width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".hero[data-painted]")');
      await page.evaluate(`(() => {
        const link = document.querySelector('#nav-sheet [data-section-link]');
        const measure = link.getBoundingClientRect.bind(link);
        window.measured = [];
        link.getBoundingClientRect = () => {
          const r = measure();
          window.measured.push(r.y);
          return r;
        };
      })()`);
      await page.click('.open-field');
      await page.waitFor('window.measured.length > 0');
      const readsAfterFiveFrames = () =>
        page.evaluate<number>(`(async () => {
          for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
          return window.measured.length;
        })()`);
      const count = await readsAfterFiveFrames();
      expect(await readsAfterFiveFrames()).toBe(count);
      await page.setViewport(390, 320);
      await page.waitFor(`window.measured.length > ${count} && window.measured.at(-1) !== window.measured[0]`);
      await page.evaluate('document.getElementById("nav-sheet").scrollTop = 40');
      await page.waitFor(`document.getElementById("nav-sheet").scrollTop > 0 &&
        window.measured.at(-1) === document.querySelector("#nav-sheet [data-section-link]").getClientRects()[0].y`);
    });
  });

  it('suspends covered illustrations and resumes them in place after closing the menu', async () => {
    await withPage({ reducedMotion: false, width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/');
      await page.evaluate('document.querySelector(\'[data-art="voxels"]\').scrollIntoView({block: "center"})');
      const canvas = `document.querySelector('[data-art="voxels"] canvas')`;
      await page.waitFor(canvas);
      const top = await page.evaluate('scrollY');
      await page.click('[data-menu-toggle]');
      await page.waitFor('document.querySelector("dialog:modal")');
      expect(
        await page.evaluate(`(async () => {
          const art = ${canvas};
          const before = art.toDataURL();
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
          return art === ${canvas} && art.toDataURL() === before;
        })()`),
      ).toBe(true);
      await page.press('Escape');
      expect(await page.evaluate('scrollY')).toBe(top);
      const art = '[data-art="voxels"]';
      expect((await page.capture(art)) !== (await page.capture(art))).toBe(true);
    });
  });

  it('can scrub and reverse all four workloads and deep-link to the active story', async () => {
    await withPage({ reducedMotion: true, width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/#pipeline');
      await page.waitFor(
        'document.querySelector(".routing canvas") && document.activeElement.id==="pipeline-heading"',
      );
      for (const [id, outcome] of [
        ['pipeline', 'Commit the batch'],
        ['rules-engine', 'Review before enabling'],
        ['agent-instructions', 'Review the change'],
        ['funnel', '4 sent for review'],
      ]) {
        await page.click('.routing [href="#' + id + '"]');
        expect(await page.evaluate('location.hash')).toBe('#' + id);
        expect(await visible(page, '#' + id)).toBe(true);
        const before = await page.capture('.test-bed .kinetic');
        await page.drag('.test-bed .kinetic', 0.06, 0.94);
        expect(await text(page, '.run output')).toBe(outcome);
        expect((await page.capture('.test-bed .kinetic')) === before).toBe(false);
        await page.evaluate('document.querySelector(".run input").focus()');
        await page.press('Home');
        expect((await page.capture('.test-bed .kinetic')) === before).toBe(true);
      }
    });
  });

  for (const [route, start, mid, end] of [
    ['treno', 'Relay · A producer invites an AI agent to the kickoff call.', 'Stage · The team adds the video to the pitch deck.', 'Courier · The producer approves the email to the client.'],
    ['citadel-ops', '5 per cell · 12 cells', '30 per cell · 2 cells', '60 per cell · 1 cell'],
  ]) {
    it(`keeps the ${route} diagram, range and explanation together through drag and keyboard reversal`, async () => {
      await withPage({ width: 390, height: 844, reducedMotion: true }, async (page) => {
        await page.goto(base + '/projects/' + route + '/');
        await page.waitFor('document.querySelector(".instrument canvas")');
        expect(await text(page, '.scrub output')).toBe(start);
        const before = await page.capture('.instrument .kinetic');
        await page.drag('.instrument .kinetic', 0.08, 0.92);
        expect(await text(page, '.scrub output')).toBe(end);
        expect(await page.evaluate('document.querySelector("#scrub").ariaValueText')).toBe(end);
        expect((await page.capture('.instrument .kinetic')) === before).toBe(false);
        await page.evaluate('document.querySelector("#scrub").focus()');
        await page.press('ArrowLeft');
        expect(await text(page, '.scrub output')).toBe(mid);
        await page.press('Home');
        expect(await text(page, '.scrub output')).toBe(start);
        expect((await page.capture('.instrument .kinetic')) === before).toBe(true);
        await page.click('.foreword a[href="#model"]');
        await page.waitFor('document.activeElement.id === "model"');
        // Keep the sticky chapter hint out of the model's landing view.
        expect(await page.evaluate(`Math.abs(
          document.querySelector('.narrative').getBoundingClientRect().bottom -
          document.querySelector('.site-nav__bar').getBoundingClientRect().bottom
        )`)).toBeLessThanOrEqual(1);
      });
    });
  }

  it('lets a visitor follow the whole Treno launch and separate the plan from the prototype', async () => {
    await withPage({ reducedMotion: true }, async (page) => {
      await page.emulatePhone(390, 844);
      await page.goto(base + '/projects/treno/');
      await page.waitFor('document.querySelector(".instrument canvas")');
      const apps = ['Relay', 'Folio', 'Cadence', 'Spool', 'Stage', 'Courier'];
      for (const [index, name] of apps.entries()) {
        const [x, y] = await page.evaluate<number[]>(`(() => {
          const r = document.querySelectorAll('[data-launch]')[${index}].getBoundingClientRect();
          return [r.left + r.width/2, r.top + r.height/2];
        })()`);
        await page.tap(x, y);
        expect(await text(page, '[data-launch][aria-pressed=true]')).toBe(name);
        expect((await text(page, '.scrub output'))?.startsWith(name + ' · ')).toBe(true);
        expect(await page.evaluate('document.querySelector("#scrub").valueAsNumber')).toBe(index * 20);
      }
      await page.click('.scrub button');
      expect(await text(page, '.scrub button')).toBe('Next');
      await page.click('.scrub button');
      expect(await text(page, '[data-launch][aria-pressed=true]')).toBe('Folio');
      await page.evaluate('document.querySelectorAll("[data-launch]")[3].focus()');
      await page.press('Enter');
      expect(await text(page, '[data-launch][aria-pressed=true]')).toBe(apps[3]);
      await page.click('.foreword a[href="#suite"]');
      await page.waitFor('document.activeElement.id === "suite-heading"');
      expect(await page.evaluate('document.querySelectorAll("#suite dt").length')).toBe(14);
      await page.click('#suite a[href="#progress"]');
      await page.waitFor('document.activeElement.id === "progress-heading"');
      expect(await page.evaluate(`document.querySelector("#progress-heading").getBoundingClientRect().top >=
        document.querySelector(".narrative .kinetic").getBoundingClientRect().bottom`)).toBe(true);
    });
  });

  it('stops a running replay at the visitor’s next input', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.goto(base + '/projects/treno/');
      await page.waitFor('document.querySelector(".instrument canvas")');
      await page.click('.scrub button');
      await page.waitFor('document.querySelector("#scrub").valueAsNumber >= 10');
      await page.evaluate('document.querySelector("#scrub").focus()');
      await page.press('End');
      expect(await text(page, '.scrub button')).toBe('Replay');
      expect(await text(page, '.scrub output')).toBe('Courier · The producer approves the email to the client.');
      await page.click('.scrub button');
      await page.waitFor('document.querySelector("#scrub").valueAsNumber < 50');
      await page.click('.motion-switch');
      const stopped = await page.capture('.instrument');
      expect((await page.capture('.instrument')) === stopped).toBe(true);
      expect(await text(page, '.scrub button')).toBe('Next');
      await page.click('.motion-switch');
      await page.waitFor('document.querySelector(".scrub button").textContent === "Play"');
    });
  });

  it('seeks Treno chapters below the phone header', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/projects/treno/#approach');
      await page.waitFor('document.querySelector(".narrative canvas")');
      const dial = '.narrative .kinetic';
      await page.evaluate('document.querySelector(".narrative .kinetic").focus()');
      for (const [key, id, title] of [
        ['End', 'progress', 'What I’ve built'],
        ['Home', 'problem', 'One project across apps'],
        ['ArrowRight', 'approach', 'Working with agents'],
        ['ArrowRight', 'decisions', 'Control over the work'],
      ]) {
        await page.press(key);
        await page.waitFor(`document.querySelector("${dial}").ariaValueText === "${title}"`);
        expect(
          await page.evaluate(`document.querySelector("#${id}-heading").getBoundingClientRect().top >=
          document.querySelector("${dial}").getBoundingClientRect().bottom`),
        ).toBe(true);
      }
    });
  });

  it('selects and restores all 60 runtime tops by touch on a phone', async () => {
    await withPage({ reducedMotion: true }, async (page) => {
      await page.emulatePhone(390, 844);
      await page.goto(base + '/projects/citadel-ops/#decisions');
      await page.waitFor('document.querySelector(".narrative canvas")');
      const [cx, cy, unit] = await page.evaluate<number[]>(`(() => {
        const {left, top, width, height} = document.querySelector(".narrative canvas").getBoundingClientRect();
        return [left + width / 2, top + height / 2, Math.min(width, height) / 600];
      })()`);
      const label = () => page.evaluate('document.querySelector(".narrative .kinetic").ariaLabel');
      for (let i = 0; i < 60; i++) {
        // Center of each projected top face with motion disabled, including its individual height.
        const column = i % 10, row = Math.floor(i / 10);
        const x = cx + unit * 35 * (column - row - 2);
        const y = cy + unit * (18 * (column + row - 7) + 30 - 48 - 8 * Math.sin(i));
        await page.tap(x, y);
        expect(await label()).toBe('59 running · Restore runtime ' + (i + 1));
        await page.tap(x, y);
        expect(await label()).toBe('60 running · Stop a runtime');
      }
    });
  });

  for (const reducedMotion of [false, true]) {
    it(`interrupts and restores a runtime in the placement diagram (reduced motion ${reducedMotion})`, async () => {
      await withPage({ reducedMotion }, async (page) => {
        await page.goto(base + '/projects/citadel-ops/#decisions');
        await page.waitFor('document.querySelector(".narrative canvas")');
        const dial = '.narrative .kinetic';
        await page.click(dial);
        await page.waitFor(`document.querySelector("${dial}").ariaLabel.startsWith("59 running")`);
        if (reducedMotion) await page.press('Enter');
        await page.waitFor(`document.querySelector("${dial}").ariaLabel.startsWith("60 running")`);
      });
    });
  }

  it('uses the artwork to select real builds, roles, schools and process stages', async () => {
    await withPage({ width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/#builds');
      for (const [art, id] of [
        ['voxels', 'threadpilot'],
        ['career', 'dominos-backend'],
        ['logic', 'college'],
      ]) {
        const selector = '[data-art="' + art + '"]';
        await page.evaluate(`document.querySelector('${selector}').scrollIntoView({block:'center'})`);
        await page.waitFor(`document.querySelector('${selector} canvas')`);
        await page.drag(selector, 0.77, 0.23);
        expect(await page.evaluate('location.hash')).toBe('#' + id);
        expect(await visible(page, '#' + id)).toBe(true);
        await page.evaluate(`document.querySelector('${selector}').focus()`);
        await page.press('ArrowLeft');
        expect(await visible(page, '#' + id)).toBe(false);
      }
      await page.evaluate('document.querySelector("#process").scrollIntoView()');
      await page.waitFor('document.querySelector(".site-flow li button")');
      await page.drag('[data-art="process"]', 0.01, 0.99);
      expect(
        await page.evaluate('document.querySelector(".site-flow button[aria-pressed=true]").textContent'),
      ).toBe('6 Acceptancedirector');
      expect((await text(page, '.site-flow figcaption'))!.includes('review')).toBe(true);
    });
  });

  it('pauses motion, finishes an active model sequence and resumes', async () => {
    await withPage({ reducedMotion: false }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".hero[data-painted]")');
      await page.click('.motion-switch');
      expect(await page.evaluate('document.querySelector(".motion-switch").ariaLabel')).toBe('Resume motion');
      const frozen = await page.capture('.hero canvas');
      expect((await page.capture('.hero canvas')) === frozen).toBe(true);
      await page.click('.motion-switch');
      expect((await page.capture('.hero canvas')) === frozen).toBe(false);
      await mounted(page, '#home-reconciler');
      await page.click('[data-recon-surge]');
      await page.evaluate('document.querySelector(".motion-switch").click()');
      expect(await text(page, '[data-recon-running]')).toBe('160');
      await page.waitFor(`document.querySelector('.fleet').getAnimations({ subtree: true }).length === 0`);
      await page.evaluate('document.querySelector(".motion-switch").click()');
      await page.waitFor(`document.querySelector('.fleet').getAnimations({ subtree: true })
        .filter(animation => animation.animationName === 'traffic' && animation.playState === 'running').length === 4`);
    });
  });

  it('keeps the selected system through changes to motion preferences', async () => {
    await withPage({ width: 390, height: 844, reducedMotion: false }, async (page) => {
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".hero[data-painted]")');
      await page.click('[data-fields] button:last-child');
      await page.setReducedMotion(true);
      await page.waitFor('document.querySelector(".motion-switch").hidden');
      const frozen = await page.capture('.hero canvas');
      expect((await page.capture('.hero canvas')) === frozen).toBe(true);
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Thomas');
      await page.setReducedMotion(false);
      await page.waitFor('!document.querySelector(".motion-switch").hidden');
      expect(await text(page, '[data-fields] [aria-pressed=true]')).toBe('Thomas');
    });
  });

  it('keeps an image and working links if the field module is blocked', async () => {
    await withPage({}, async (page) => {
      await page.block('*/field.js*');
      await page.goto(base + '/');
      await page.waitFor('document.querySelector(".poster").naturalWidth > 0');
      expect(await visible(page, '.poster')).toBe(true);
      expect(await visible(page, '[data-fields]')).toBe(false);
      expect(await visible(page, '.hero canvas')).toBe(false);
      await page.click('.explore');
      await page.waitFor('document.activeElement.id === "work-heading"');
    });
  });

  for (const reducedMotion of [false, true]) {
    it(`only animates visible build illustrations if motion is allowed (reduced motion ${reducedMotion})`, async () => {
      await withPage({ reducedMotion }, async (page) => {
        await page.goto(base + '/');
        const art = '[data-art="voxels"]';
        const animated = async () => (await page.capture(art)) !== (await page.capture(art));
        expect(await visible(page, art + ' canvas')).toBe(false);
        await page.evaluate('document.querySelector(".collection .kinetic").scrollIntoView({block: "center"})');
        await page.waitFor(`document.querySelector('[data-art="voxels"] canvas')`);
        expect(await animated()).toBe(!reducedMotion);
        await page.evaluate('document.querySelector("#contact").scrollIntoView()');
        await page.waitFor(`!document.querySelector('[data-art="voxels"] canvas')`);
        expect(await visible(page, art + ' canvas')).toBe(false);
      });
    });
  }

  it('a blocked model shows its resting state and loads on Try again', async () => {
    await withPage({}, async (page) => {
      await page.block('*/models/approval/view.js*');
      await page.goto(`${base}/`);
      await page.click('#treno summary');
      await page.waitFor('document.querySelector("#home-approval").dataset.modelStatus === "failed"', 15_000);
      expect(await visible(page, '#treno [data-model-load-failure]')).toBe(true);
      expect(
        await page.evaluate('document.querySelectorAll("#home-approval [data-model-control]:not([hidden])").length'),
      ).toBe(0);
      await page.unblock();
      await page.click('#treno [data-model-retry]');
      await page.waitFor('document.querySelector("#home-approval").dataset.modelStatus === "ready"', 15_000);
      expect(await visible(page, '#treno [data-model-load-failure]')).toBe(false);
    });
  });
});

describe('without JavaScript', () => {
  it('keeps the phone navigation clear of the intro and links to the static highlights', async () => {
    await withPage({ javaScript: false, width: 390, height: 844 }, async (page) => {
      await page.goto(base + '/');
      expect(await page.evaluate(`document.querySelector('.site-header').getBoundingClientRect().bottom <=
        document.querySelector('h1').getBoundingClientRect().top`)).toBe(true);
      await page.click('.explore');
      await page.waitFor('location.hash === "#work" && document.querySelector("#work-heading").getBoundingClientRect().bottom < innerHeight');
      expect(await page.evaluate(`[...document.querySelectorAll('.highlight')].filter(a => a.checkVisibility()).length`))
        .toBe(5);
    });
  });

  it('reaches the roadmap and the planned products without JavaScript', async () => {
    await withPage({ javaScript: false }, async (page) => {
      await page.goto(base + '/projects/treno/');
      await page.click('.foreword a[href="#suite"]');
      await page.waitFor('location.hash === "#suite" && document.querySelector("#suite").getBoundingClientRect().top < innerHeight');
      expect(await visible(page, '#suite .suite-groups')).toBe(true);
      expect(await page.evaluate('document.querySelectorAll(".instrument ol li").length')).toBe(6);
      await page.goto(base + '/#more-projects');
      expect(await visible(page, '#home-projects dl')).toBe(true);
      for (const id of ['apps', 'experiments', 'concepts']) {
        await page.click('#' + id + ' summary');
        expect(await visible(page, '#' + id + ' dl')).toBe(true);
      }
    });
  });

  it('shows the static figures, the note and every contact link, and hides script-only controls', async () => {
    await withPage({ javaScript: false }, async (page) => {
      await page.goto(`${base}/`);
      for (const selector of [
        '.open-field',
        '[data-fields]',
        '.motion-switch',
        '.hero canvas',
        '[data-copy-button]',
      ]) {
        expect(await visible(page, selector)).toBe(false);
      }
      expect(await visible(page, '[data-menu-toggle]')).toBe(false);
      expect(await visible(page, '.poster')).toBe(true);
      expect(await page.evaluate('document.querySelector(".poster").naturalWidth')).toBe(1440);
      await page.click('#treno summary');
      expect(await visible(page, '#home-approval [data-nojs-note]')).toBe(true);
      await page.click('#citadel-ops summary');
      expect(await visible(page, '#home-reconciler [data-nojs-note]')).toBe(true);
      expect(await visible(page, '.fleet')).toBe(true);
      expect(await page.evaluate('document.querySelectorAll(".fleet [data-occupied]").length')).toBe(8);
      expect(await visible(page, '[data-recon-surge]')).toBe(false);
      expect(await page.evaluate('document.querySelectorAll("#contact li a").length')).toBe(7);
      expect(await page.evaluate('document.querySelectorAll(".record__row").length')).toBe(7);
    });
  });
});
