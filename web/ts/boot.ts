// The page module: navigation, the record, copy buttons and the lazy model loader.
// It is one file with `kit.ts` so the first load stays within the request budget.

import {
  announce, COPY_FEEDBACK, createCopyAction, isControlDisabled, modelEnvironment, motionPreference, setControlDisabled, setLamp,
  type ModelView,
} from './kit.js';

// Navigation ----------------------------------------------------------------------------------

const headingSelector = 'h1, h2, h3, h4, h5, h6';

function fragmentTarget(hash: string): HTMLElement | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  const target = document.getElementById(id);
  if (!target || target.matches(`${headingSelector}, [tabindex="-1"]`)) return target;

  for (const label of (target.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
    const heading = document.getElementById(label);
    if (heading?.matches(headingSelector)) return heading;
  }
  return target.querySelector<HTMLElement>(headingSelector) ?? target;
}

function reveal(target: HTMLElement, behavior: ScrollBehavior, toTop = false) {
  const details = target.closest('details');
  if (details instanceof HTMLDetailsElement) details.open = true;
  const root = document.documentElement;
  const footer = document.querySelector('body > footer');
  if (footer && location.pathname !== '/') {
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop);
    const spaceBelow = footer.getBoundingClientRect().bottom - target.getBoundingClientRect().top;
    document.body.toggleAttribute('data-fragment-scroll-room', !toTop && spaceBelow < root.clientHeight - offset);
  }
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (toTop) window.scrollTo({ top: 0, behavior });
  else target.scrollIntoView({ block: 'start', behavior });
}

function trackCurrentSection(nav: HTMLElement) {
  if (location.pathname !== '/') return;
  const links = [...nav.querySelectorAll<HTMLAnchorElement>('[data-section-link]')];
  const ids = new Set(links.map((link) => link.dataset.sectionLink!));
  const sections = [...ids].map((id) => document.getElementById(id)).filter((section) => section !== null);
  let current: string | undefined;
  let frame = 0;

  function update() {
    frame = 0;
    const currentLine = nav.getBoundingClientRect().bottom + 32;
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
    const section = atEnd ? sections.at(-1) : sections.find((candidate) => {
      const { top, bottom } = candidate.getBoundingClientRect();
      return top <= currentLine && currentLine < bottom;
    });
    if (current === section?.id) return;
    current = section?.id;
    for (const link of links) {
      if (link.dataset.sectionLink === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  function scheduleUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  const resize = new ResizeObserver(scheduleUpdate);
  for (const section of sections) resize.observe(section);
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  update();
}

function setupMenu(nav: HTMLElement, brand: HTMLAnchorElement) {
  const toggle = nav.querySelector<HTMLButtonElement>('[data-menu-toggle]')!;
  const label = toggle.querySelector<HTMLElement>('[data-menu-label]')!;
  const sheet = document.getElementById(toggle.getAttribute('aria-controls')!)!;
  const links = [...sheet.querySelectorAll<HTMLAnchorElement>('a[href]')];
  const mobile = matchMedia('(width < 768px)');

  function setOpen(open: boolean) {
    sheet.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    label.textContent = (open ? toggle.dataset.closeLabel : toggle.dataset.openLabel)!;
    (mobile.matches ? toggle : brand).focus({ preventScroll: true });
  }

  toggle.addEventListener('click', () => setOpen(Boolean(sheet.hidden)));
  mobile.addEventListener('change', () => {
    if (!mobile.matches && !sheet.hidden) setOpen(false);
  });
  document.addEventListener('focusin', (event) => {
    if (!sheet.hidden && event.target instanceof Node && !nav.contains(event.target)) toggle.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (sheet.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const last = links.at(-1)!;
    if (event.shiftKey ? document.activeElement === brand : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : brand).focus();
    }
  });

  return (link: HTMLAnchorElement) => {
    if (!sheet.hidden && (sheet.contains(link) || link === brand)) setOpen(false);
  };
}

export function setupNavigation() {
  const nav = document.querySelector<HTMLElement>('.site-nav');
  const brand = nav?.querySelector<HTMLAnchorElement>('.site-nav__brand');
  if (!nav || !brand) return;

  const closeMenuFor = setupMenu(nav, brand);
  const motion = motionPreference();
  trackCurrentSection(nav);

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || (link.target && link.target !== '_self')) return;

    closeMenuFor(link);
    if (link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search || !url.hash) return;
    const target = fragmentTarget(url.hash);
    if (!target) return;

    event.preventDefault();
    closeMenuFor(brand);
    history.replaceState(history.state, '', url);
    reveal(target, motion.matches || document.documentElement.hasAttribute('data-paused') ? 'instant' : 'smooth', link === brand);
  });

  window.addEventListener('hashchange', () => {
    closeMenuFor(brand);
    const target = fragmentTarget(location.hash);
    if (target) reveal(target, 'instant');
    else document.body.removeAttribute('data-fragment-scroll-room');
  });

  const initialHref = location.href;
  const initialTarget = fragmentTarget(location.hash);
  if (initialTarget) {
    // Let native fragment navigation finish before transferring focus from its anchor to the heading.
    const interaction = new AbortController();
    const stop = () => interaction.abort();
    const options = { capture: true, signal: interaction.signal };
    for (const type of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(type, stop, options);
    const loaded = document.readyState === 'complete'
      ? Promise.resolve()
      : new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
    void Promise.all([loaded, document.fonts.ready]).then(() => requestAnimationFrame(() => {
      if (!interaction.signal.aborted && location.href === initialHref) reveal(initialTarget, 'instant');
      stop();
    }));
  }
}

// The record ----------------------------------------------------------------------------------

type Inline = string | { text: string; href: string };
type Kind = 'row' | 'skill';

interface Item {
  button: HTMLButtonElement;
  kind: Kind;
  id: string;
  uses: string[];
  column: Element | null;
  lamp: HTMLElement | null;
}

function upgradeToolbar(toolbar: HTMLElement, kind: Kind): Item[] {
  toolbar.setAttribute('role', 'toolbar');
  toolbar.removeAttribute('aria-labelledby');
  toolbar.setAttribute('aria-label', toolbar.dataset.toolbarLabel!);
  if (kind === 'row') toolbar.setAttribute('aria-orientation', 'vertical');

  return [...toolbar.querySelectorAll<HTMLElement>(`[data-${kind}]`)].map((element, index) => {
    const button = document.createElement('button');
    for (const { name, value } of element.attributes) button.setAttribute(name, value);
    button.type = 'button';
    button.tabIndex = index === 0 ? 0 : -1;
    button.setAttribute('aria-pressed', 'false');

    const identity = element.querySelector('.record__identity');
    if (identity) {
      const span = document.createElement('span');
      span.className = identity.className;
      span.append(...identity.childNodes);
      identity.replaceWith(span);
    }
    button.append(...element.childNodes);
    element.replaceWith(button);

    return {
      button, kind, id: button.dataset[kind]!, uses: (button.dataset.uses ?? '').split(' '),
      column: button.closest('[data-skill-group]'), lamp: button.querySelector<HTMLElement>('.lamp'),
    };
  });
}

function renderHighlights(items: Item[], active: Item | null) {
  for (const item of items) {
    if (item === active || (active && item.kind !== active.kind && active.uses.includes(item.id))) {
      item.button.dataset.recordState = 'highlight';
      setLamp(item.lamp, 'highlight');
    } else if (active && item.kind !== active.kind) {
      item.button.dataset.recordState = 'muted';
      setLamp(item.lamp, 'off');
    } else {
      delete item.button.dataset.recordState;
      setLamp(item.lamp, 'on');
    }
  }
}

export function setupRecord() {
  const record = document.getElementById('record');
  const timeline = record?.querySelector<HTMLElement>('[data-record-timeline]');
  const skillList = record?.querySelector<HTMLElement>('[data-record-skills]');
  const caption = record?.querySelector<HTMLElement>('[data-record-caption]');
  if (!record || !timeline || !skillList || !caption) return;

  const rows = upgradeToolbar(timeline, 'row');
  const skills = upgradeToolbar(skillList, 'skill');
  const items = [...rows, ...skills];
  const byButton = new Map(items.map((item) => [item.button, item]));
  const tabStops = { row: rows[0]!.button, skill: skills[0]!.button };
  const defaultCaption = caption.textContent;
  const columns = matchMedia('(min-width: 1280px)');
  let selected: Item | null = null;
  let preview: Item | null = null;

  function itemFor(target: EventTarget | null) {
    const button = target instanceof Element ? target.closest('button') : null;
    return button ? byButton.get(button) : undefined;
  }

  function setTabStop(item: Item) {
    tabStops[item.kind].tabIndex = -1;
    tabStops[item.kind] = item.button;
    item.button.tabIndex = 0;
  }

  const select = (item: Item | null) => {
    selected?.button.setAttribute('aria-pressed', 'false');
    selected = item;
    selected?.button.setAttribute('aria-pressed', 'true');
    preview = null;
    renderHighlights(items, selected);
    if (!selected) {
      caption.textContent = defaultCaption;
      return;
    }
    const parts: Inline[] = JSON.parse(selected.button.dataset.caption!);
    caption.replaceChildren(...parts.map((part) => {
      if (typeof part === 'string') return part;
      const link = document.createElement('a');
      link.href = part.href;
      link.textContent = part.text;
      return link;
    }));
  };

  for (const item of items) {
    item.button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return;
      preview = item;
      renderHighlights(items, preview);
    });
    item.button.addEventListener('pointerleave', () => {
      if (preview !== item) return;
      preview = null;
      renderHighlights(items, selected);
    });
  }

  record.addEventListener('click', (event) => {
    const item = itemFor(event.target);
    if (!item) return;
    setTabStop(item);
    select(selected === item ? null : item);
  });
  record.addEventListener('focusin', (event) => {
    const item = itemFor(event.target);
    if (item) setTabStop(item);
  });
  record.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (selected || preview)) {
      event.preventDefault();
      const restoreFocus = caption.contains(document.activeElement);
      const previous: Item | null = selected;
      select(null);
      if (restoreFocus) previous?.button.focus();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const item = itemFor(event.target);
    if (!item) return;

    const group = item.kind === 'row' ? rows : skills;
    const index = group.indexOf(item);
    let next: Item | undefined;
    if (event.key === 'Home') next = group[0];
    else if (event.key === 'End') next = group.at(-1);
    else if (item.kind === 'skill' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      next = group[index + (event.key === 'ArrowLeft' ? -1 : 1)];
    } else if ((item.kind === 'row' || columns.matches) && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      const adjacent = group[index + (event.key === 'ArrowUp' ? -1 : 1)];
      if (adjacent && adjacent.column === item.column) next = adjacent;
    } else return;
    event.preventDefault();
    next?.button.focus();
  });
}

// Copy buttons --------------------------------------------------------------------------------

function selectText(value: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(value);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function setupCopyButtons(root: ParentNode = document) {
  for (const row of root.querySelectorAll<HTMLElement>('[data-copy-row]')) {
    const button = row.querySelector<HTMLButtonElement>('[data-copy-button]');
    const label = button?.querySelector<HTMLElement>('[data-copy-label]');
    const lamp = button?.querySelector<HTMLElement>('.lamp') ?? null;
    const value = row.querySelector<HTMLElement>('[data-copy-value]');
    const error = row.querySelector<HTMLElement>('[data-copy-error]');
    const status = row.querySelector<HTMLElement>('[data-copy-announcement]');
    if (!button || !label || !value || !error || !status) continue;
    const copyValue = value.dataset.copyValue;
    const copiedAnnouncement = status.dataset.copyAnnouncement;
    if (copyValue === undefined || copiedAnnouncement === undefined) continue;

    let interaction: AbortController | undefined;
    const action = createCopyAction(copyValue, (text) => navigator.clipboard?.writeText(text), (state) => {
      interaction?.abort();
      label.textContent = state === 'copied' ? COPY_FEEDBACK.copied : COPY_FEEDBACK.label;
      setLamp(lamp, state === 'copied' ? 'shown' : 'off');
      error.hidden = state !== 'failed';
      if (state === 'failed') {
        error.textContent = COPY_FEEDBACK.failure;
        selectText(value);
        interaction = new AbortController();
        const options = { capture: true, signal: interaction.signal };
        document.addEventListener('pointerdown', action.clear, options);
        document.addEventListener('keydown', action.clear, options);
      }
      announce(status, state === 'copied' ? copiedAnnouncement : state === 'failed' ? COPY_FEEDBACK.failure : '');
    });
    button.addEventListener('click', () => { void action.copy(); });
  }
}

// Model loader --------------------------------------------------------------------------------

interface ViewEntry {
  load(): Promise<ModelView>;
  url: string;
}

// Each view registers itself through `portfolioModelRetries` when it is requested with `?retry=n`.
const views: Readonly<Record<string, ViewEntry | undefined>> = {
  sync: { load: () => import('./models/sync/view.js'), url: new URL('./models/sync/view.js', import.meta.url).href },
  reconciler: {
    load: () => import('./models/reconciler/view.js'),
    url: new URL('./models/reconciler/view.js', import.meta.url).href,
  },
};

const timeoutMs = 10_000;
let retrySequence = 0;

function retryImport(url: string, signal: AbortSignal): Promise<ModelView> {
  const source = new URL(url, location.href);
  source.searchParams.set('retry', String(++retrySequence));
  const script = document.createElement('script');
  script.type = 'module';
  script.src = source.href;

  return new Promise((resolve, reject) => {
    const callbacks = window.portfolioModelRetries ??= new Map();
    callbacks.set(source.href, resolve);
    const failed = () => reject(new Error('Model module did not register.'));
    script.addEventListener('error', failed, { signal });
    script.addEventListener('load', failed, { signal });
    signal.addEventListener('abort', () => {
      script.remove();
      callbacks.delete(source.href);
      if (callbacks.size === 0) delete window.portfolioModelRetries;
    }, { once: true });
    document.head.append(script);
  });
}

async function withTimeout(load: (signal: AbortSignal) => Promise<ModelView>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Model module timed out.')), timeoutMs);
    });
    return await Promise.race([load(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function prepareFigure(figure: HTMLElement, entry: ViewEntry) {
  const failure = figure.querySelector<HTMLElement>('[data-model-load-failure]');
  const retry = failure?.querySelector<HTMLButtonElement>('[data-model-retry]');
  if (!failure || !retry) return;

  const controls = [...figure.querySelectorAll<HTMLElement>('[data-model-control], .model-figure__controls [data-js-only]')]
    .filter((control) => !control.hidden);

  const load = async (retrying: boolean) => {
    if (figure.dataset.modelStatus === 'loading' || figure.dataset.modelStatus === 'ready') return;
    figure.dataset.modelStatus = 'loading';
    if (retrying) setControlDisabled(retry, `${figure.id}-loading`);
    try {
      // A fresh URL bypasses cached module errors and imports that are still pending.
      const view = await withTimeout(retrying ? (signal) => retryImport(entry.url, signal) : entry.load);
      for (const control of controls) control.hidden = false;
      view.mount(figure, modelEnvironment(figure));
      figure.dataset.modelStatus = 'ready';
      const restoreFocus = document.activeElement === retry;
      failure.hidden = true;
      if (restoreFocus) {
        controls.find((control) => control.matches('[data-model-control]') && control.tabIndex >= 0
          && !isControlDisabled(control))?.focus();
      }
    } catch {
      const restoreFocus = controls.some((control) => control.contains(document.activeElement));
      for (const control of controls) control.hidden = true;
      figure.dataset.modelStatus = 'failed';
      if (failure.parentElement === figure) figure.after(failure);
      failure.hidden = false;
      if (restoreFocus) retry.focus();
    } finally {
      if (retrying) setControlDisabled(retry, null);
    }
  };

  retry.addEventListener('click', () => { void load(true); });
  return () => { void load(false); };
}

export function setupModelLoader() {
  const pending = new Map<Element, () => void>();
  for (const figure of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const id = figure.dataset.model!;
    const entry = Object.hasOwn(views, id) ? views[id] : undefined;
    if (!entry) continue;
    const load = prepareFigure(figure, entry);
    if (load) pending.set(figure.closest('.model-panel') ?? figure, load);
  }
  if (pending.size === 0) return;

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

// Start ---------------------------------------------------------------------------------------

setupNavigation();
setupRecord();
setupCopyButtons();
setupModelLoader();

// Charlotte observes daylight saving time. Update only on the minute boundary.
const clock = document.querySelector<HTMLTimeElement>('[data-charlotte-time]');
if (clock) {
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit',
  });
  const tick = () => {
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = local.format(now);
    clock.hidden = false;
    window.setTimeout(tick, 60_000 - now.getTime() % 60_000);
  };
  tick();
}

const lights = document.querySelector<HTMLButtonElement>('.light-switch');
if (lights) {
  lights.hidden = false;
  const changeLight = () => {
    const night = document.documentElement.toggleAttribute('data-night');
    lights.querySelector('span')!.textContent = night ? 'Day view' : 'Night view';
  };
  lights.addEventListener('click', () => {
    if (document.startViewTransition && !motionPreference().matches && !document.documentElement.hasAttribute('data-paused')) {
      document.startViewTransition(changeLight);
    } else changeLight();
  });
}

// Only visible artwork runs. The static drawings stand alone without script.
function setupScenes() {
  // Bring the tile rows out of the shared SVG definitions so each has its own timeline.
  const board = document.querySelector('.board use[href="#islands"]');
  const islands = document.getElementById('islands');
  if (board && islands) board.replaceWith(islands);
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      if (!isIntersecting || intersectionRatio >= .14) {
        target.toggleAttribute('data-playing', isIntersecting);
      }
    }
  }, { threshold: [0, .14] });
  document.querySelectorAll('[data-scene]').forEach((scene) => observer.observe(scene));
}

setupScenes();

const guide = document.querySelector<HTMLButtonElement>('.guide-switch');
const landmarks = document.getElementById('landmarks');
if (guide && landmarks) {
  const pins = [...landmarks.querySelectorAll<HTMLButtonElement>('[data-tower-id]')];
  function illuminate(active?: HTMLButtonElement) {
    for (const pin of pins) {
      pin.setAttribute('aria-pressed', String(pin === active));
      document.getElementById(pin.dataset.towerId!)!.toggleAttribute('data-lit', pin === active);
    }
  }
  guide.hidden = false;
  guide.addEventListener('click', () => {
    landmarks.hidden = !landmarks.hidden;
    guide.setAttribute('aria-expanded', String(!landmarks.hidden));
    illuminate(landmarks.hidden ? undefined : pins.find(pin => pin.dataset.towerId === 'corporate-center'));
  });
  for (const pin of pins) {
    pin.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') illuminate(pin);
    });
    pin.addEventListener('focus', () => illuminate(pin));
    pin.addEventListener('click', () => illuminate(pin));
  }
  document.addEventListener('keydown', (event) => {
    if (landmarks.hidden || event.key !== 'Escape' || event.defaultPrevented) return;
    const inside = landmarks.contains(document.activeElement);
    if (inside || document.activeElement === guide) {
      guide.click();
      if (inside) guide.focus({ preventScroll: true });
    }
  });
}

const pause = document.querySelector<HTMLButtonElement>('.motion-switch');
if (pause) {
  const reduced = motionPreference();
  const sync = () => { pause.hidden = reduced.matches; };
  reduced.addEventListener('change', sync);
  sync();
  pause.addEventListener('click', () => {
    const paused = document.documentElement.toggleAttribute('data-paused');
    pause.title = paused ? 'Resume motion' : 'Pause motion';
    pause.setAttribute('aria-label', pause.title);
    document.dispatchEvent(new Event('motionchange'));
  });
}

const hero = document.querySelector<HTMLElement>('.hero');
const sky = hero?.querySelector<HTMLElement>('.flight > div');
const callSwifts = hero?.querySelector<HTMLButtonElement>('.call-swifts');
if (hero && sky && callSwifts) {
  const reduced = motionPreference();
  callSwifts.addEventListener('click', () => {
    if (guide && landmarks && !landmarks.hidden) guide.click();
  });
  const loadFlight = () => {
    if (reduced.matches) return;
    reduced.removeEventListener('change', loadFlight);
    // The five illustrated swifts stay in place if the optional module is unavailable.
    void import('./swifts.js').then(({ startFlight }) => startFlight(hero, sky, callSwifts)).catch(() => {});
  };
  reduced.addEventListener('change', loadFlight);
  loadFlight();
}
