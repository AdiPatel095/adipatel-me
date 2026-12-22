import { markScripted } from '../../../../shared/dom.js';
import { COPY_FEEDBACK } from '../../../content/clipboard.js';
import { modelEnvironment, type ModelView } from '../../../models/shared/env.js';
import { setupRecord } from './record.js';
import { setupSpot } from './spot.js';

markScripted();

const views: Record<string, () => Promise<ModelView>> = {
  engine: () => import('./models/engine.js'),
  ledger: () => import('./models/ledger-assistant.js'),
};

/** A stage loads its model when it is about to come into the window, and says so if it cannot. */
function setupStages() {
  const waiting = new Map<Element, () => void>();
  for (const stage of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const load = views[stage.dataset.model!];
    const failure = stage.querySelector<HTMLElement>('[data-model-load-failure]');
    const retry = failure?.querySelector<HTMLButtonElement>('[data-model-retry]');
    if (!load || !failure || !retry) continue;
    const live = [...stage.querySelectorAll<HTMLElement>('.stage__desk, [data-model-log]')];
    const mount = async () => {
      if (stage.dataset.modelStatus === 'loading' || stage.dataset.modelStatus === 'ready') return;
      stage.dataset.modelStatus = 'loading';
      try {
        const view = await load();
        for (const part of live) part.hidden = false;
        view.mount(stage, modelEnvironment(stage));
        stage.dataset.modelStatus = 'ready';
        failure.hidden = true;
      } catch {
        for (const part of live) part.hidden = true;
        stage.dataset.modelStatus = 'failed';
        failure.hidden = false;
      }
    };
    retry.addEventListener('click', () => { void mount(); });
    waiting.set(stage, () => { void mount(); });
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
  for (const stage of waiting.keys()) near.observe(stage);
}

/** The wing marks the scene that is playing, and the scene menu on a narrow screen closes on a choice. */
function setupRail() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
  const scenes = [...new Set(links.map((link) => link.dataset.sectionLink!))]
    .map((id) => ({ id, node: document.getElementById(id) }))
    .filter((scene): scene is { id: string; node: HTMLElement } => scene.node !== null);
  let playing: string | undefined;
  const mark = () => {
    let now: string | undefined;
    for (const { id, node } of scenes) if (node.getBoundingClientRect().top <= innerHeight * 0.4) now = id;
    if (now === playing) return;
    playing = now;
    for (const link of links) {
      if (link.dataset.sectionLink === now) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  if (scenes.length) {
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

  const menu = document.querySelector<HTMLDetailsElement>('[data-nav-menu]');
  if (!menu) return;
  menu.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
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

// The dip to black happens between this design's own pages only. Leaving for another design is a plain load.
addEventListener('pageswap', (event) => {
  const { activation, viewTransition } = event as Event & {
    activation?: { entry?: { url?: string | null } } | null;
    viewTransition?: { skipTransition(): void } | null;
  };
  const url = activation?.entry?.url;
  if (viewTransition && !(url && new URL(url).pathname.startsWith('/hall/editions/house-lights/'))) viewTransition.skipTransition();
});

setupSpot();
setupRail();
setupRecord();
setupCopy();
setupStages();
