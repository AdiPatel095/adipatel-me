// The page module: navigation, the record, copy buttons and the lazy model loader.
// It is one file with `kit.ts` so the first load stays within the request budget.

import {
  announce,
  COPY_FEEDBACK,
  createCopyAction,
  isControlDisabled,
  modelEnvironment,
  motionPreference,
  setControlDisabled,
  setLamp,
  type ModelView,
} from './kit.js';

// Navigation ----------------------------------------------------------------------------------

const headingSelector = 'h1, h2, h3, h4, h5, h6';
const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
const restoring = entry?.type === 'back_forward' || entry?.type === 'reload';

function fragmentTarget(hash: string): HTMLElement | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  const target = document.getElementById(id);
  if (!target || target.matches(`${headingSelector}, [tabindex="-1"], .model-figure`)) return target;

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
  else {
    // Keep a deck's controls in view with the selected story when both fit.
    const destination = target.closest(
      '.model-figure, .chapter, .model-panel, .demonstration, .hero, .build, [data-deck], section[id]',
    ) ?? target;
    const heading = target.getBoundingClientRect();
    const space = innerHeight - parseFloat(getComputedStyle(root).scrollPaddingTop);
    if (heading.bottom - destination.getBoundingClientRect().top > space && heading.height < space) {
      target.scrollIntoView({ block: 'start', behavior });
      return;
    }
    destination.scrollIntoView({ block: 'start', behavior });
  }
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
    const section = atEnd
      ? sections.at(-1)
      : sections.find((candidate) => {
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
  const header = nav.parentElement!;
  const dialog = document.createElement('dialog');
  const nativeModal = typeof dialog.showModal === 'function';
  if (nativeModal) {
    dialog.className = 'menu-dialog';
    dialog.setAttribute('aria-label', toggle.dataset.openLabel!);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      setOpen(false);
    });
    header.append(dialog);
  }
  let origin: HTMLElement = toggle;
  let pending = 0;
  const reduced = motionPreference();
  document.querySelector('.open-field')?.addEventListener('click', toggleSheet);
  const update = () => header.toggleAttribute('data-scrolled', scrollY > 12);
  addEventListener('scroll', update, { passive: true });
  update();

  function setOpen(open: boolean) {
    clearTimeout(pending);
    pending = 0;
    if (open === !sheet.hidden) return;
    const root = document.documentElement;
    if (open) {
      // Preserve an existing scrollbar gap when locking scroll. Forcing one
      // on a full-width viewport would resize the canvas and GPU targets.
      root.dataset.menu = innerWidth > root.clientWidth ? 'gutter' : '';
      origin = document.activeElement?.matches('.open-field') ? (document.activeElement as HTMLElement) : toggle;
    } else delete root.dataset.menu;
    toggle.setAttribute('aria-expanded', String(open));
    label.textContent = (open ? toggle.dataset.closeLabel : toggle.dataset.openLabel)!;
    sheet.hidden = !open;
    // Put the same navigation and controls in the top layer. Native modal
    // isolation avoids restyling every descendant of the portfolio on iOS.
    if (nativeModal) {
      if (open) {
        dialog.append(nav);
        toggle.autofocus = true;
        dialog.showModal();
      } else {
        dialog.close();
        toggle.autofocus = false;
        header.prepend(nav);
      }
    } else {
      document.querySelector('main')!.inert = open;
      document.querySelector('footer')!.inert = open;
    }
    (open ? toggle : origin).focus({ preventScroll: true });
  }

  function toggleSheet() {
    if (pending) return setOpen(!sheet.hidden);
    if (reduced.matches || document.documentElement.hasAttribute('data-paused'))
      return setOpen(Boolean(sheet.hidden));
    // Let the current input and paint finish before moving focus.
    pending = window.setTimeout(() => setOpen(Boolean(sheet.hidden)), 0);
  }
  toggle.addEventListener('click', toggleSheet);

  document.addEventListener('focusin', (event) => {
    if (!sheet.hidden && event.target instanceof Node && !nav.contains(event.target)) toggle.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (sheet.hidden && !pending) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
    if (sheet.hidden || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const last = links.at(-1)!;
    if (event.shiftKey ? document.activeElement === brand : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : brand).focus();
    }
  });

  return (link: HTMLAnchorElement) => {
    if (pending || (!sheet.hidden && nav.contains(link))) setOpen(false);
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
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || (link.target && link.target !== '_self')) return;

    closeMenuFor(link);
    if (link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (
      url.origin !== location.origin ||
      url.pathname !== location.pathname ||
      url.search !== location.search ||
      !url.hash
    )
      return;
    const target = fragmentTarget(url.hash);
    if (!target) return;

    event.preventDefault();
    closeMenuFor(brand);
    // Keep a route back to the overview when a reader follows a highlight.
    // Switching individual samples within a deck still replaces that entry.
    if (link.closest('.highlights, .hero__actions') && url.href !== location.href)
      history.pushState(null, '', url);
    else history.replaceState(history.state, '', url);
    reveal(
      target,
      motion.matches || document.documentElement.hasAttribute('data-paused') ? 'instant' : 'smooth',
      link === brand,
    );
  });

  window.addEventListener('hashchange', () => {
    closeMenuFor(brand);
    const target = fragmentTarget(location.hash);
    if (target) reveal(target, 'instant');
    else document.body.removeAttribute('data-fragment-scroll-room');
  });

  const initialHref = location.href;
  const initialTarget = fragmentTarget(location.hash);
  if (initialTarget && restoring) {
    const details = initialTarget.closest('details');
    if (details) details.open = true;
  }
  if (initialTarget && !restoring) {
    // Let native fragment navigation finish before transferring focus from its anchor to the heading.
    const interaction = new AbortController();
    const stop = () => interaction.abort();
    const options = { capture: true, signal: interaction.signal };
    for (const type of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(type, stop, options);
    const loaded =
      document.readyState === 'complete'
        ? Promise.resolve()
        : new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
    void Promise.all([loaded, document.fonts.ready]).then(() =>
      requestAnimationFrame(() => {
        if (!interaction.signal.aborted && location.href === initialHref) reveal(initialTarget, 'instant');
        stop();
      }),
    );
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
      button,
      kind,
      id: button.dataset[kind]!,
      uses: (button.dataset.uses ?? '').split(' ').filter(Boolean),
      column: button.closest('[data-skill-group]'),
      lamp: button.querySelector<HTMLElement>('.lamp'),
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
  const clear = document.createElement('button');
  clear.className = 'record__clear';
  clear.type = 'button';
  clear.textContent = 'Clear';
  clear.setAttribute('aria-label', 'Clear selection');
  clear.disabled = true;
  caption.parentElement!.append(clear);
  // Draw from the real relationship table, so wrapping and new skills never
  // require hard-coded node coordinates or a separate list of edges.
  const svgNS = 'http://www.w3.org/2000/svg';
  const routes = document.createElementNS(svgNS, 'svg');
  routes.setAttribute('class', 'record__edges');
  routes.setAttribute('aria-hidden', 'true');
  record.prepend(routes);
  function route(active: Item | null) {
    routes.replaceChildren();
    if (!active || !routes.clientWidth) return;
    const base = routes.getBoundingClientRect();
    const from = active.button.getBoundingClientRect();
    const edge = skillList!.getBoundingClientRect().left;
    for (const item of active.kind === 'row' ? skills : rows) {
      if (!active.uses.includes(item.id)) continue;
      const to = item.button.getBoundingClientRect();
      const [a, b] = active.kind === 'row' ? [from, to] : [to, from];
      const x = a.right - base.left,
        y = a.top + a.height / 2 - base.top;
      // Approach the exact skill through the gap above its row, clear of other labels.
      const X = edge - base.left;
      const Y = b.top - base.top - b.height * 0.08;
      const end = b.left + b.width / 2 - base.left;
      const join = x + (X - x) * 0.48;
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', `M${x} ${y} C${join} ${y} ${join} ${Y} ${X} ${Y} H${end} V${b.top - base.top}`);
      path.setAttribute('pathLength', '1');
      routes.append(path);
    }
  }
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

  const highlight = (item: Item | null) => {
    renderHighlights(items, item);
    route(item);
  };
  new ResizeObserver(() => route(preview ?? selected)).observe(record);
  const select = (item: Item | null) => {
    selected?.button.setAttribute('aria-pressed', 'false');
    selected = item;
    clear.disabled = !selected;
    selected?.button.setAttribute('aria-pressed', 'true');
    preview = null;
    highlight(selected);
    if (!selected) {
      caption.textContent = defaultCaption;
      return;
    }
    const parts: Inline[] = JSON.parse(selected.button.dataset.caption!);
    caption.replaceChildren(
      ...parts.map((part) => {
        if (typeof part === 'string') return part;
        const link = document.createElement('a');
        link.href = part.href;
        link.textContent = part.text;
        return link;
      }),
    );
  };

  clear.addEventListener('click', () => {
    const previous = selected;
    const keyboard = clear.matches(':focus-visible');
    select(null);
    if (keyboard) previous?.button.focus();
  });

  for (const item of items) {
    item.button.addEventListener('pointerenter', (event) => {
      if (selected || event.pointerType === 'touch' || event.buttons !== 0) return;
      preview = item;
      highlight(preview);
    });
    item.button.addEventListener('pointerleave', () => {
      if (preview !== item) return;
      preview = null;
      highlight(selected);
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
    if (!item) return;
    setTabStop(item);
    if (!item.button.matches(':focus-visible')) return;
    // Native focus scrolling knows about the header but not the sticky caption.
    const bar = caption.parentElement!;
    if (getComputedStyle(bar).position === 'sticky') {
      const overlap = bar.getBoundingClientRect().bottom + 6 - item.button.getBoundingClientRect().top;
      if (overlap > 0) window.scrollBy({ top: -overlap, behavior: 'instant' });
    }
  });
  record.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && (selected || preview)) {
      event.preventDefault();
      const restoreFocus = caption.parentElement!.contains(document.activeElement);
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
    const action = createCopyAction(
      copyValue,
      (text) => navigator.clipboard?.writeText(text),
      (state) => {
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
        announce(
          status,
          state === 'copied' ? copiedAnnouncement : state === 'failed' ? COPY_FEEDBACK.failure : '',
        );
      },
    );
    button.addEventListener('click', () => {
      void action.copy();
    });
  }
}

// Model loader --------------------------------------------------------------------------------

interface ViewEntry {
  load(): Promise<ModelView>;
  url: string;
}

// Each view registers itself through `portfolioModelRetries` when it is requested with `?retry=n`.
const views: Readonly<Record<string, ViewEntry | undefined>> = {
  approval: {
    load: () => import('./models/approval/view.js'),
    url: new URL('./models/approval/view.js', import.meta.url).href,
  },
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
    const callbacks = (window.portfolioModelRetries ??= new Map());
    callbacks.set(source.href, resolve);
    const failed = () => reject(new Error('Model module did not register.'));
    script.addEventListener('error', failed, { signal });
    script.addEventListener('load', failed, { signal });
    signal.addEventListener(
      'abort',
      () => {
        script.remove();
        callbacks.delete(source.href);
        if (callbacks.size === 0) delete window.portfolioModelRetries;
      },
      { once: true },
    );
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

  const controls = [
    ...figure.querySelectorAll<HTMLElement>('[data-model-control], .model-figure__controls [data-js-only]'),
  ].filter((control) => !control.hidden);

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
        controls
          .find(
            (control) =>
              control.matches('[data-model-control]') && control.tabIndex >= 0 && !isControlDisabled(control),
          )
          ?.focus();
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

  retry.addEventListener('click', () => {
    void load(true);
  });
  return () => {
    void load(false);
  };
}

export function setupModelLoader() {
  const reduced = motionPreference();
  for (const lab of document.querySelectorAll<HTMLDetailsElement>('.lab')) {
    const summary = lab.querySelector('summary')!;
    const controls = lab.querySelector('.approval__actions, .recon__controls')!;
    // Wait for native disclosure and the other project's collapse before
    // measuring. Keep the switch and close targets accessible above the model.
    lab.addEventListener('toggle', () => {
      if (!lab.open || lab.querySelector('.model-figure:focus-within')) return;
      const root = document.documentElement;
      const offset = parseFloat(getComputedStyle(root).scrollPaddingTop);
      if (summary.getBoundingClientRect().top < offset || controls.getBoundingClientRect().bottom > innerHeight) {
        summary.scrollIntoView({
          block: 'start',
          behavior: reduced.matches || root.hasAttribute('data-paused') ? 'instant' : 'smooth',
        });
      }
    });
  }
  const pending = new Map<Element, () => void>();
  for (const figure of document.querySelectorAll<HTMLElement>('figure[data-model]')) {
    const id = figure.dataset.model!;
    const entry = Object.hasOwn(views, id) ? views[id] : undefined;
    if (!entry) continue;
    const load = prepareFigure(figure, entry);
    if (load) pending.set(figure, load);
  }
  if (pending.size === 0) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        pending.get(target)?.();
        pending.delete(target);
      }
    },
    { rootMargin: '600px 0px' },
  );
  for (const target of pending.keys()) observer.observe(target);
}

// One set of anchors drives pointer, keyboard, deep links and the static fallback.
function setupDecks() {
  for (const deck of document.querySelectorAll<HTMLElement>('[data-deck]')) {
    const links = [...deck.querySelectorAll<HTMLAnchorElement>('a[data-choice]')];
    const panels = links.map((link) => document.getElementById(link.hash.slice(1))!);
    const art = deck.querySelector<HTMLElement>('.kinetic')!;
    function choose(index: number) {
      const selected = Math.max(0, index);
      panels.forEach((panel, i) => {
        const on = i === selected;
        panel.toggleAttribute('data-inactive', !on);
        if (panel instanceof HTMLDetailsElement) panel.open = on;
        if (on) links[i].setAttribute('aria-current', 'true');
        else links[i].removeAttribute('aria-current');
      });
      deck.dataset.index = String(selected);
      art.dispatchEvent(new Event('pick'));
    }
    const incoming = () => {
      const i = links.findIndex((link) => link.hash === location.hash);
      if (i !== -1 || !deck.hasAttribute('data-index')) choose(i);
    };
    incoming();
    addEventListener('hashchange', incoming);
    document.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element)?.closest<HTMLAnchorElement>('a');
        if (!a || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.button || a.pathname !== location.pathname)
          return;
        const i = links.findIndex((link) => link.hash === a.hash);
        if (i === -1) return;
        choose(i);
        if (links.includes(a)) {
          e.preventDefault();
          history.replaceState(history.state, '', a.href);
        }
      },
      { capture: true },
    );
    links.forEach((link, i) =>
      link.addEventListener('keydown', (e) => {
        const n =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? links.length - 1
              : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                ? i - 1
                : e.key === 'ArrowRight' || e.key === 'ArrowDown'
                  ? i + 1
                  : null;
        if (n === null) return;
        e.preventDefault();
        const next = links[(n + links.length) % links.length];
        next.focus({ preventScroll: true });
        next.click();
      }),
    );
  }
}

// Start ---------------------------------------------------------------------------------------

setupDecks();
setupNavigation();
setupRecord();
setupCopyButtons();
setupModelLoader();

// Charlotte observes daylight saving time. Update only on the minute boundary.
const clock = document.querySelector<HTMLTimeElement>('[data-charlotte-time]');
if (clock) {
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  });
  const tick = () => {
    const now = new Date();
    clock.dateTime = now.toISOString();
    clock.textContent = local.format(now);
    clock.hidden = false;
    window.setTimeout(tick, 60_000 - (now.getTime() % 60_000));
  };
  tick();
}

// Scene activity is independent of motion preference. CSS selects the allowed
// animations, so changing the OS setting works without scrolling again.
const scenes = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    target.toggleAttribute('data-playing', isIntersecting);
  }
});
document.querySelectorAll('[data-scene]').forEach((scene) => scenes.observe(scene));

const pause = document.querySelector<HTMLButtonElement>('.motion-switch');
if (pause) {
  const reduced = motionPreference();
  const sync = () => {
    pause.hidden = reduced.matches;
  };
  reduced.addEventListener('change', sync);
  sync();
  pause.addEventListener('click', () => {
    const paused = document.documentElement.toggleAttribute('data-paused');
    pause.title = paused ? 'Resume motion' : 'Pause motion';
    pause.setAttribute('aria-label', pause.title);
    document.dispatchEvent(new Event('motionchange'));
  });
}

const intro = document.querySelector<HTMLElement>('.hero');
function loadField(root: HTMLElement) {
  void import('./field.js').then(({ mount }) => mount(root, motionPreference())).catch(() => {});
}
if (intro) loadField(intro);
else {
  // Detail pages load the same particle index only when a visitor opens it.
  document.querySelector('[data-menu-toggle]')?.addEventListener(
    'click',
    () => {
      const sheet = document.getElementById('nav-sheet')!;
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      sheet.prepend(canvas);
      loadField(sheet);
    },
    { once: true },
  );
}

// Draw all visible illustrations on one clock. A change in scroll position,
// preference or layout also paints a static frame when motion is off.
function setupArtwork() {
  const reduced = motionPreference();
  const menu = document.getElementById('nav-sheet')!;
  const still = () => reduced.matches || document.documentElement.hasAttribute('data-paused');
  const elements = [...document.querySelectorAll<HTMLElement>('[data-art]')];
  type Graphics = typeof import('./graphics.js');
  let graphics: Graphics | undefined;
  let loading = false;
  let frame = 0,
    last = 0,
    dirty = true;

  function scene(root: HTMLElement) {
    const sequence = root.closest('[data-sequence]');
    const beats = [...(sequence?.querySelectorAll<HTMLElement>('[data-beat]') ?? [])];

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const pen = canvas.getContext('2d');
    let t = 0,
      phase = 0,
      active = -1;
    let control: ReturnType<Graphics['interact']> | undefined;

    function matchChapter() {
      if (!beats.length || !control) return;
      const stacked = innerWidth < 800 && innerHeight >= 500;
      const line = innerHeight * (stacked ? 0.59 : 0.56);
      const stops = beats.map((beat) => {
        const rect = beat.getBoundingClientRect();
        const center = Math.min(rect.height * 0.5, innerHeight * (stacked ? 0.28 : 0.32));
        return scrollY + rect.top + center - line;
      });
      // A shared row on the wide infrastructure layout can have two headings.
      const n = Math.max(
        0,
        stops.findLastIndex((stop) => stop <= scrollY),
      );
      const interval = stops[n + 1] - stops[n];
      const u = interval > 0 ? Math.max(0, Math.min(1, (scrollY - stops[n]) / interval)) : 0;
      const index = Math.round(n + u);
      phase = still() ? index : n + u;
      control.chapter(index, phase, stops);
      if (index === active) return;
      active = index;
    }

    return {
      render(dt: number) {
        const draw = graphics?.graphics[root.dataset.art!];
        if (!pen || !graphics || !draw) return;
        if (!control) control = graphics.interact(root, beats, schedule, still);
        if (dirty || !canvas.width) {
          matchChapter();
          control.layout();
          const area = root.querySelector<SVGSVGElement>(':scope > svg') ?? root;
          const scale = Math.min(2, devicePixelRatio, 1700 / Math.max(area.clientWidth, area.clientHeight));
          const width = Math.round(area.clientWidth * scale),
            height = Math.round(area.clientHeight * scale);
          if (canvas.width !== width) canvas.width = width;
          if (canvas.height !== height) canvas.height = height;
        }
        const { width, height } = canvas;
        if (!width || !height) return;
        t += dt;
        const hand = control.advance(dt);
        // Native scrolling drives the approach and departure of each scene.
        // Keep the simulation state intact when someone reverses direction.
        const rect = root.getBoundingClientRect();
        hand.reveal = dt
          ? Math.max(
              0,
              Math.min(
                1,
                (innerHeight - rect.top) / (rect.height * 0.7),
                (rect.bottom - 65) / (rect.height * 0.45),
              ),
            )
          : 1;
        pen.clearRect(0, 0, width, height);
        const unit = Math.min(width, height) / 600;
        pen.save();
        pen.setTransform(unit, 0, 0, unit, width / 2, height / 2);
        draw(pen, t, phase, hand.x * hand.strength, width / height, hand);
        pen.restore();
        if (!canvas.isConnected) root.append(canvas);
      },
      matchChapter,
      release() {
        canvas.width = canvas.height = 0;
        canvas.remove();
      },
    };
  }
  const all = new Map(elements.map((root) => [root, scene(root)]));
  const visible = new Set<ReturnType<typeof scene>>();
  function schedule() {
    if (!frame && visible.size && graphics && menu.hidden && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function layout() {
    dirty = true;
    schedule();
  }
  function tick(now: number) {
    frame = 0;
    if (!menu.hidden) return;
    const paused = still();
    const delta = Math.max(0, Math.min(64, now - last));
    if (dirty || paused || delta >= 1000 / 60 - 1) {
      last = now;
      for (const art of visible) art.render(paused ? 0 : delta / 1000);
      dirty = false;
    }
    if (!paused) schedule();
  }
  const visibility = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const art = all.get(target as HTMLElement)!;
      if (isIntersecting) visible.add(art);
      else {
        visible.delete(art);
        art.release();
      }
    }
    if (visible.size && !loading) {
      loading = true;
      void import('./graphics.js')
        .then((module) => {
          graphics = module;
          layout();
        })
        .catch(() => {});
    }
    layout();
  });
  const sizing = new ResizeObserver(layout);
  for (const root of elements) {
    visibility.observe(root);
    sizing.observe(root);
  }
  // A modal covers the whole page, but the illustrations behind it still
  // intersect the viewport. Resume their clocks where the visitor left them.
  new MutationObserver(() => {
    if (menu.hidden && visible.size) {
      last = performance.now();
      layout();
    }
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  addEventListener(
    'scroll',
    () => {
      for (const art of visible) art.matchChapter();
      if (still()) schedule();
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('motionchange', layout);
  reduced.addEventListener('change', layout);
}

setupArtwork();

// Historical Hall is a standalone viewer and has no cross-document transitions.
// End the outgoing animation here so it never carries into that document.
addEventListener('pageswap', (event) => {
  const transition = event.viewTransition;
  const next = event.activation?.entry?.url;
  if (!transition || !next) return;
  if (document.documentElement.hasAttribute('data-paused') || /^\/hall\/?$/.test(new URL(next).pathname)) {
    void transition.ready.catch(() => {});
    transition.skipTransition();
  }
});

// Give the clicked heading to the browser's cross-document transition.
// Normal links still own navigation, modifier clicks and Back/Forward.
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a') : null;
  const project = link?.closest('.model-panel');
  if (!link || !project || link.hash || link.origin !== location.origin) return;
  project.querySelector('h2,h3')?.setAttribute('data-transfer', '');
  const art = project.querySelector('.kinetic');
  art?.setAttribute('data-transfer-art', '');
});
addEventListener('pageshow', () => {
  document.querySelector('[data-transfer]')?.removeAttribute('data-transfer');
  document.querySelector('[data-transfer-art]')?.removeAttribute('data-transfer-art');
});
