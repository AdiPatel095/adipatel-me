import { markScripted } from '../../../../shared/dom.js';
import { COPY_FEEDBACK } from '../../../content/clipboard.js';
import { modelEnvironment, type ModelView } from '../../../models/shared/env.js';
import { setupCamera } from './camera.js';
import { setupSchedule } from './record.js';

markScripted();

const views: Record<string, () => Promise<ModelView>> = {
  engine: () => import('./models/engine.js'),
  ledger: () => import('./models/ledger-assistant.js'),
};

/** A rig loads its model when it is about to come into the window, and says so if it cannot. */
function setupRigs() {
  const waiting = new Map<Element, () => void>();
  for (const rig of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const load = views[rig.dataset.model!];
    const failure = rig.querySelector<HTMLElement>('[data-model-load-failure]');
    const retry = failure?.querySelector<HTMLButtonElement>('[data-model-retry]');
    if (!load || !failure || !retry) continue;
    const live = [...rig.querySelectorAll<HTMLElement>('.rig__controls, [data-model-log]')];
    const mount = async () => {
      if (rig.dataset.modelStatus === 'loading' || rig.dataset.modelStatus === 'ready') return;
      rig.dataset.modelStatus = 'loading';
      try {
        const view = await load();
        for (const part of live) part.hidden = false;
        view.mount(rig, modelEnvironment(rig));
        rig.dataset.modelStatus = 'ready';
        failure.hidden = true;
      } catch {
        for (const part of live) part.hidden = true;
        rig.dataset.modelStatus = 'failed';
        failure.hidden = false;
      }
    };
    retry.addEventListener('click', () => { void mount(); });
    waiting.set(rig, () => { void mount(); });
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
  for (const rig of waiting.keys()) near.observe(rig);
}

/** The title block marks the sheet being read. */
function setupTitleBlock() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
  const parts = links
    .map((link) => ({ link, node: document.getElementById(link.dataset.sectionLink!) }))
    .filter((part): part is { link: HTMLAnchorElement; node: HTMLElement } => part.node !== null);
  if (!parts.length) return;
  let current: HTMLAnchorElement | undefined;
  const mark = () => {
    const line = innerWidth >= 1000 ? innerHeight * 0.5 : innerHeight * 0.7;
    let now: HTMLAnchorElement | undefined;
    for (const { link, node } of parts) if (node.getBoundingClientRect().top <= line) now = link;
    if (now === current) return;
    current?.removeAttribute('aria-current');
    now?.setAttribute('aria-current', 'true');
    current = now;
    // Keep the current sheet in view in the strip. Only the strip scrolls, never the page.
    const strip = now?.parentElement;
    if (now && strip && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = now.offsetLeft - (strip.clientWidth - now.offsetWidth) / 2;
  };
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

const camera = setupCamera();
setupTitleBlock();
setupSchedule(camera.look);
setupCopy();
setupRigs();
