import { markScripted } from '../../../../shared/dom.js';
import { COPY_FEEDBACK } from '../../../content/clipboard.js';
import { modelEnvironment, type ModelView } from '../../../models/shared/env.js';
import { setupInstrument } from './kin.js';
import { setupRecord } from './record.js';

markScripted();

const views: Record<string, () => Promise<ModelView>> = {
  engine: () => import('./models/engine.js'),
  ledger: () => import('./models/ledger-assistant.js'),
};

function setupModels() {
  const pending = new Map<Element, () => void>();
  for (const figure of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const load = views[figure.dataset.model!];
    const failure = figure.querySelector<HTMLElement>('[data-model-load-failure]');
    const retry = failure?.querySelector<HTMLButtonElement>('[data-model-retry]');
    if (!load || !failure || !retry) continue;
    const controls = [...figure.querySelectorAll<HTMLElement>('[data-model-control], [data-model-log]')];

    const mount = async () => {
      if (figure.dataset.modelStatus === 'loading' || figure.dataset.modelStatus === 'ready') return;
      figure.dataset.modelStatus = 'loading';
      try {
        const view = await load();
        for (const control of controls) control.hidden = false;
        view.mount(figure, modelEnvironment(figure));
        figure.dataset.modelStatus = 'ready';
        failure.hidden = true;
      } catch {
        for (const control of controls) control.hidden = true;
        figure.dataset.modelStatus = 'failed';
        failure.hidden = false;
      }
    };
    retry.addEventListener('click', () => { void mount(); });
    pending.set(figure, () => { void mount(); });
  }
  if (!pending.size) return;

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      pending.get(target)?.();
      pending.delete(target);
    }
  }, { rootMargin: '600px 0px' });
  for (const target of pending.keys()) observer.observe(target);
}

function setupNav() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
  const sections = [...new Set(links.map((link) => link.dataset.sectionLink!))]
    .map((id) => ({ id, section: document.getElementById(id) }))
    .filter((entry): entry is { id: string; section: HTMLElement } => entry.section !== null);

  let current: string | undefined;
  function update() {
    const line = 140;
    let active: string | undefined;
    for (const { id, section } of sections) {
      if (section.getBoundingClientRect().top <= line) active = id;
    }
    if (active === current) return;
    current = active;
    for (const link of links) {
      if (link.dataset.sectionLink === active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }
  if (sections.length) {
    let queued = false;
    addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        update();
      });
    }, { passive: true });
    update();
  }

  // The contents sheet on a narrow screen: it closes on a choice, on Escape and on a press outside it.
  const menu = document.querySelector<HTMLDetailsElement>('[data-nav-menu]');
  if (!menu) return;
  const summary = menu.querySelector('summary');
  menu.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a')) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    summary?.focus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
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
    const text = value.dataset.copyValue ?? '';
    const announcement = status.dataset.copyAnnouncement ?? '';
    let attempt = 0;
    let timer = 0;
    let interaction: AbortController | undefined;

    function show(state: 'idle' | 'copied' | 'failed') {
      interaction?.abort();
      row.toggleAttribute('data-copied', state === 'copied');
      label!.textContent = state === 'copied' ? COPY_FEEDBACK.copied : COPY_FEEDBACK.label;
      error!.hidden = state !== 'failed';
      status!.textContent = state === 'copied' ? announcement : state === 'failed' ? COPY_FEEDBACK.failure : '';
      if (state !== 'failed') return;
      error!.textContent = COPY_FEEDBACK.failure;
      const range = document.createRange();
      range.selectNodeContents(value!);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      interaction = new AbortController();
      const options = { capture: true, signal: interaction.signal };
      document.addEventListener('pointerdown', clear, options);
      document.addEventListener('keydown', clear, options);
    }

    function clear() {
      attempt++;
      window.clearTimeout(timer);
      show('idle');
    }

    button.addEventListener('click', async () => {
      clear();
      const started = attempt;
      let copied = false;
      try {
        const write = navigator.clipboard?.writeText(text);
        if (write) {
          await write;
          copied = true;
        }
      } catch {
        // A refused write falls through to text selection.
      }
      if (started !== attempt) return;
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
  if (viewTransition && !(url && new URL(url).pathname.startsWith('/hall/editions/running-text/'))) viewTransition.skipTransition();
});

setupInstrument();
setupNav();
setupRecord();
setupCopy();
setupModels();
