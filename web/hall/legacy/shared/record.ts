// The record's cross-reference: select a role to see its skills, or a skill to see its roles.
// This is the behaviour only. A design marks up rows and skills however it likes, gives them
// `data-row` or `data-skill`, `data-uses` and `data-caption`, and styles `data-state`.

export interface Selection {
  kind: 'row' | 'skill';
  id: string;
  /** The ids on the other side that this one connects to. */
  related: string[];
  element: HTMLElement;
}

type CaptionPart = string | { text: string; href: string };

export interface RecordOptions {
  /** Called after every change, with `null` when nothing is selected. */
  onChange?: (selection: Selection | null) => void;
  /** Writes the caption. The default replaces the caption element's children. */
  writeCaption?: (caption: HTMLElement, parts: CaptionPart[]) => void;
}

function defaultWrite(caption: HTMLElement, parts: CaptionPart[]): void {
  caption.replaceChildren(...parts.map((part) => {
    if (typeof part === 'string') return document.createTextNode(part);
    const link = document.createElement('a');
    link.href = part.href;
    link.textContent = part.text;
    return link;
  }));
}

export function captionText(parts: CaptionPart[]): string {
  return parts.map((part) => (typeof part === 'string' ? part : part.text)).join('');
}

export function setupRecord(root: HTMLElement, options: RecordOptions = {}): { clear(): void; select(kind: 'row' | 'skill', id: string): void } {
  const rows = [...root.querySelectorAll<HTMLElement>('[data-row]')];
  const skills = [...root.querySelectorAll<HTMLElement>('[data-skill]')];
  const caption = root.querySelector<HTMLElement>('[data-record-caption]');
  const resting: CaptionPart[] = caption ? [caption.textContent ?? ''] : [];
  const write = options.writeCaption ?? defaultWrite;
  let current: Selection | null = null;

  const idOf = (item: HTMLElement) => item.dataset.row ?? item.dataset.skill ?? '';
  const usesOf = (item: HTMLElement) => (item.dataset.uses ?? '').split(' ').filter(Boolean);

  function paint() {
    for (const item of [...rows, ...skills]) {
      const isRow = item.dataset.row !== undefined;
      let state = '';
      if (current) {
        const same = (current.kind === 'row') === isRow;
        if (same) state = idOf(item) === current.id ? 'selected' : 'muted';
        else state = current.related.includes(idOf(item)) ? 'related' : 'muted';
      }
      if (state) item.dataset.state = state;
      else delete item.dataset.state;
      item.setAttribute('aria-pressed', String(state === 'selected'));
    }
    if (caption) {
      const parts = current ? (JSON.parse(current.element.dataset.caption ?? '[]') as CaptionPart[]) : resting;
      write(caption, parts);
    }
    options.onChange?.(current);
  }

  function toggle(item: HTMLElement) {
    const kind = item.dataset.row !== undefined ? 'row' : 'skill';
    const id = idOf(item);
    current = current && current.kind === kind && current.id === id ? null : { kind, id, related: usesOf(item), element: item };
    paint();
  }

  function upgrade(items: HTMLElement[]) {
    items.forEach((item, index) => {
      item.setAttribute('role', 'button');
      item.setAttribute('aria-pressed', 'false');
      item.tabIndex = index === 0 ? 0 : -1;
      item.addEventListener('click', (event) => {
        if ((event.target as HTMLElement).closest('a')) return;
        toggle(item);
      });
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle(item);
          return;
        }
        if (event.key === 'Escape' && current) {
          current = null;
          paint();
          return;
        }
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        const target = event.key === 'Home' ? items[0] : event.key === 'End' ? items[items.length - 1] : step ? items[(index + step + items.length) % items.length] : undefined;
        if (!target) return;
        event.preventDefault();
        for (const other of items) other.tabIndex = other === target ? 0 : -1;
        target.focus();
      });
    });
  }

  upgrade(rows);
  upgrade(skills);
  for (const group of root.querySelectorAll<HTMLElement>('[data-toolbar-label]')) {
    group.setAttribute('role', 'toolbar');
    group.setAttribute('aria-label', group.dataset.toolbarLabel ?? '');
  }

  return {
    clear() {
      current = null;
      paint();
    },
    select(kind, id) {
      const item = (kind === 'row' ? rows : skills).find((candidate) => idOf(candidate) === id);
      if (!item) return;
      current = { kind, id, related: usesOf(item), element: item };
      paint();
    },
  };
}
