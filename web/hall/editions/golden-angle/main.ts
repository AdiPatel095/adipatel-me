// The page: the top bar, the timeline and skills, copying, the working models, and the flowers.

import { startGarden, type Garden } from './garden.js';
import { all, COPY_FEEDBACK, createCopyAction, must, whenSeen } from './kit.js';

const garden: Garden | null = startGarden();

bar();
record();
copying();
models();

/** The bar takes the ground of the section under it and marks where you are. */
function bar() {
  const header = document.querySelector<HTMLElement>('[data-bar]');
  const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!header) return;
  const fields = all<HTMLElement>(document, 'main .field, .foot'), links = all<HTMLAnchorElement>(header, '[data-section]');
  const sections = links.flatMap((link) => document.getElementById(link.dataset.section ?? '') ?? []);
  let frame = 0;
  const update = () => {
    frame = 0;
    const line = header.offsetHeight + 2;
    const under = fields.findLast((field) => field.getBoundingClientRect().top <= line) ?? fields[0];
    const ground = under?.dataset.ground;
    if (ground && header.dataset.ground !== ground) {
      header.dataset.ground = ground;
      const colour = getComputedStyle(under).backgroundColor;
      theme?.setAttribute('content', colour);
      document.documentElement.style.backgroundColor = colour;
    }
    const at = sections.findLast((section) => section.getBoundingClientRect().top <= innerHeight * 0.4);
    const here = at && at.getBoundingClientRect().bottom > line ? at.id : '';
    for (const link of links) {
      if (link.dataset.section === here) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  const ask = () => { frame ||= requestAnimationFrame(update); };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  update();
}

type Inline = string | { text: string; href: string };

/** Turns roles and skills into toggles that show what each one connects to. */
function record() {
  const caption = document.querySelector<HTMLElement>('[data-record-caption]'), wheel = document.querySelector<HTMLElement>('.wheel__flower');
  if (!caption) return;
  const start = caption.textContent ?? '';
  const upgrade = (selector: string) => all<HTMLElement>(document, selector).map((element, index) => {
    const button = document.createElement('button');
    for (const { name, value } of element.attributes) button.setAttribute(name, value);
    button.type = 'button';
    button.tabIndex = index ? -1 : 0;
    button.setAttribute('aria-pressed', 'false');
    button.append(...element.childNodes);
    element.replaceWith(button);
    return button;
  });
  const rows = upgrade('[data-row]'), skills = upgrade('[data-skill]');
  for (const group of all<HTMLElement>(document, '[data-toolbar]')) {
    group.setAttribute('aria-label', group.dataset.toolbar ?? '');
    group.setAttribute('role', 'group');
  }
  const uses = (button: HTMLElement) => new Set((button.dataset.uses ?? '').split(' ').filter(Boolean));
  const words = wheel && garden?.of(wheel);
  let chosen: HTMLButtonElement | null = null;

  const paint = () => {
    const linked = chosen ? uses(chosen) : null;
    const on = (button: HTMLElement, id: string) => !linked || button === chosen || linked.has(id);
    for (const row of rows) {
      const lit = on(row, row.dataset.row ?? '');
      row.classList.toggle('is-quiet', !lit);
      row.setAttribute('aria-pressed', String(row === chosen));
      const flower = row.querySelector('[data-flower]'), bloom = flower && garden?.of(flower);
      if (bloom) bloom.foldGoal = lit ? 0 : 1;
    }
    skills.forEach((skill, index) => {
      const lit = on(skill, skill.dataset.skill ?? '');
      skill.classList.toggle('is-quiet', !lit);
      skill.classList.toggle('is-lit', Boolean(linked) && lit);
      skill.setAttribute('aria-pressed', String(skill === chosen));
      // Linked petals come forward and take colour; the rest fade towards the ground.
      words?.raise(index, linked && lit ? -0.12 : 0);
      words?.tint(index, !linked ? null : lit ? '#ff9ccd' : '#ffe08e');
    });
    const parts: Inline[] = chosen ? JSON.parse(chosen.dataset.caption ?? '[]') as Inline[] : [start];
    caption.replaceChildren(...parts.map((part) => {
      if (typeof part === 'string') return part;
      const link = document.createElement('a');
      link.href = part.href;
      link.textContent = part.text;
      return link;
    }));
    garden?.flora.wake();
  };

  for (const items of [rows, skills]) items.forEach((item, index) => {
    item.addEventListener('click', () => { chosen = chosen === item ? null : item; paint(); });
    item.addEventListener('focus', () => { for (const other of items) other.tabIndex = other === item ? 0 : -1; });
    item.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      const next = event.key === 'Home' ? items[0] : event.key === 'End' ? items[items.length - 1] : step ? items[(index + step + items.length) % items.length] : null;
      if (event.key === 'Escape' && chosen) { chosen = null; paint(); }
      if (!next) return;
      event.preventDefault();
      next.focus();
    });
  });
}

function copying() {
  const button = document.querySelector<HTMLButtonElement>('[data-copy]');
  if (!button) return;
  const label = button.textContent ?? '', status = must<HTMLElement>(document, '[data-copy-status]');
  const action = createCopyAction(button.dataset.value ?? '', (value) => navigator.clipboard?.writeText(value), (state) => {
    button.textContent = state === 'copied' ? COPY_FEEDBACK.copied : label;
    status.textContent = state === 'copied' ? button.dataset.done ?? '' : state === 'failed' ? COPY_FEEDBACK.failure : '';
    status.classList.toggle('visually-hidden', state !== 'failed');
    if (state === 'failed') getSelection()?.selectAllChildren(must(document, '[data-copy-text]'));
  });
  button.hidden = false;
  button.addEventListener('click', () => void action.copy());
}

type View = typeof import('./models/engine/view.js');

/** A model's code arrives shortly before the model does. If it cannot, the figure stays at rest and says so. */
function models() {
  for (const element of all<HTMLElement>(document, '[data-model]')) {
    const name = element.dataset.model, note = must<HTMLElement>(element, '[data-model-note]');
    // Browsers remember a module that failed, so another try asks for it under another address.
    const retry = (attempt: number) => import(new URL(`./models/${name}/view.js?try=${attempt}`, import.meta.url).href) as Promise<View>;
    const first = (): Promise<View> => (name === 'engine' ? import('./models/engine/view.js') : import('./models/ledger/view.js'));
    const start = async (attempt: number) => {
      try {
        const view = await (attempt ? retry(attempt) : first());
        view.mount(element, garden);
      } catch {
        const again = document.createElement('button');
        again.type = 'button';
        again.className = 'button button--line model__retry';
        again.textContent = note.dataset.retry ?? '';
        again.addEventListener('click', () => { again.remove(); void start(attempt + 1); });
        note.textContent = note.dataset.failure ?? '';
        note.after(again);
      }
    };
    whenSeen(element, 0, () => void start(0), '700px');
  }
}
