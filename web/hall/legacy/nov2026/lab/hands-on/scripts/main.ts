import { markScripted } from '../../../../shared/dom.js';
import { COPY_FEEDBACK } from '../../../content/clipboard.js';
import { modelEnvironment, type ModelView } from '../../../models/shared/env.js';
import { setupGrab } from './grab.js';
import { setupShelf } from './record.js';
import { setupTilt } from './tilt.js';

markScripted();

const views: Record<string, () => Promise<ModelView>> = {
  engine: () => import('./models/engine.js'),
  ledger: () => import('./models/ledger-assistant.js'),
};

/** A bench loads its model when it is about to come into the window, and says so if it cannot. */
function setupBenches() {
  const waiting = new Map<Element, () => void>();
  for (const bench of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const load = views[bench.dataset.model!];
    const failure = bench.querySelector<HTMLElement>('[data-model-load-failure]');
    const retry = failure?.querySelector<HTMLButtonElement>('[data-model-retry]');
    if (!load || !failure || !retry) continue;
    const live = [...bench.querySelectorAll<HTMLElement>('.bench__keys, [data-model-log]')];
    const mount = async () => {
      if (bench.dataset.modelStatus === 'loading' || bench.dataset.modelStatus === 'ready') return;
      bench.dataset.modelStatus = 'loading';
      try {
        const view = await load();
        for (const part of live) part.hidden = false;
        view.mount(bench, modelEnvironment(bench));
        bench.dataset.modelStatus = 'ready';
        failure.hidden = true;
      } catch {
        for (const part of live) part.hidden = true;
        bench.dataset.modelStatus = 'failed';
        failure.hidden = false;
      }
    };
    retry.addEventListener('click', () => { void mount(); });
    waiting.set(bench, () => { void mount(); });
  }
  if (!waiting.size) return;
  const near = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      waiting.get(target)?.();
      waiting.delete(target);
    }
  }, { rootMargin: '600px 0px' });
  for (const bench of waiting.keys()) near.observe(bench);
}

/** The island marks the section in view. On a narrow screen it opens into the list, and closes on a choice or a press outside. */
function setupIsland() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
  const places = [...new Set(links.map((link) => link.dataset.sectionLink!))]
    .map((id) => ({ id, node: document.getElementById(id) }))
    .filter((place): place is { id: string; node: HTMLElement } => place.node !== null);
  let here: string | undefined;
  const mark = () => {
    let now: string | undefined;
    for (const { id, node } of places) if (node.getBoundingClientRect().top <= 160) now = id;
    if (now === here) return;
    here = now;
    for (const link of links) {
      if (link.dataset.sectionLink === now) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  if (places.length) {
    let queued = false;
    addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        mark();
      });
    }, { passive: true });
    mark();
  }

  const more = document.querySelector<HTMLDetailsElement>('[data-island]');
  if (!more) return;
  more.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) more.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !more.open) return;
    more.open = false;
    more.querySelector('summary')?.focus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (more.open && !more.contains(event.target as Node)) more.open = false;
  });
}

function setupCopy() {
  for (const row of document.querySelectorAll<HTMLElement>('[data-copy-row]')) {
    const button = row.querySelector<HTMLButtonElement>('[data-copy-button]');
    const label = button?.querySelector<HTMLElement>('[data-copy-label]');
    const value = row.querySelector<HTMLElement>('[data-copy-value]');
    const error = row.querySelector<HTMLElement>('[data-copy-error]');
    const status = row.querySelector<HTMLElement>('[data-copy-announcement]');
    if (!button || !label || !value || !error || !status) continue;
    let attempt = 0;
    let timer = 0;
    let watching: AbortController | undefined;

    const show = (state: 'idle' | 'copied' | 'failed') => {
      watching?.abort();
      row.toggleAttribute('data-copied', state === 'copied');
      label.textContent = state === 'copied' ? COPY_FEEDBACK.copied : COPY_FEEDBACK.label;
      error.hidden = state !== 'failed';
      status.textContent = state === 'copied' ? status.dataset.copyAnnouncement ?? '' : state === 'failed' ? COPY_FEEDBACK.failure : '';
      if (state !== 'failed') return;
      // A refused write selects the address instead, so it can still be copied by hand.
      error.textContent = COPY_FEEDBACK.failure;
      const range = document.createRange();
      range.selectNodeContents(value);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      watching = new AbortController();
      document.addEventListener('pointerdown', clear, { capture: true, signal: watching.signal });
      document.addEventListener('keydown', clear, { capture: true, signal: watching.signal });
    };
    function clear() {
      attempt++;
      window.clearTimeout(timer);
      show('idle');
    }
    button.addEventListener('click', async () => {
      clear();
      const mine = attempt;
      let copied = false;
      try {
        await navigator.clipboard.writeText(value.dataset.copyValue ?? '');
        copied = true;
      } catch {
        copied = false;
      }
      if (mine !== attempt) return;
      show(copied ? 'copied' : 'failed');
      if (copied) timer = window.setTimeout(clear, COPY_FEEDBACK.durationMs);
    });
  }
}

// Titles carry over between this design's own pages only. Leaving for another design is a plain load.
addEventListener('pageswap', (event) => {
  const { activation, viewTransition } = event as Event & {
    activation?: { entry?: { url?: string | null } } | null;
    viewTransition?: { skipTransition(): void } | null;
  };
  const url = activation?.entry?.url;
  if (viewTransition && !(url && new URL(url).pathname.startsWith('/hall/editions/hands-on/'))) viewTransition.skipTransition();
});

setupGrab();
setupTilt();
setupIsland();
setupShelf();
setupCopy();
setupBenches();
