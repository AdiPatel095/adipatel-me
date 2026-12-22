type Kind = 'row' | 'skill';
type Inline = string | { text: string; href: string };

interface Item {
  button: HTMLButtonElement;
  kind: Kind;
  id: string;
  uses: string[];
}

function collect(toolbar: HTMLElement, kind: Kind): Item[] {
  return [...toolbar.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`)].map((button) => ({
    button, kind, id: button.dataset[kind]!, uses: (button.dataset.uses ?? '').split(' ').filter(Boolean),
  }));
}

function related(active: Item, item: Item) {
  return item.kind !== active.kind && active.uses.includes(item.id);
}

/** Roles and skills point at each other: choosing one sets what it used in heavy type and the rest in light. */
export function setupRecord() {
  const record = document.querySelector<HTMLElement>('[data-record]');
  const rowsBar = record?.querySelector<HTMLElement>('[data-record-rows]');
  const skillsBar = record?.querySelector<HTMLElement>('[data-record-skills]');
  const caption = record?.querySelector<HTMLElement>('[data-record-caption]');
  if (!record || !rowsBar || !skillsBar || !caption) return;

  const rows = collect(rowsBar, 'row');
  const skills = collect(skillsBar, 'skill');
  const items = [...rows, ...skills];
  const defaultCaption = caption.textContent ?? '';
  let selected: Item | null = null;
  let shown: Item | null | undefined;

  function writeCaption(item: Item | null) {
    if (!item) {
      caption!.textContent = defaultCaption;
      return;
    }
    const parts = JSON.parse(item.button.dataset.caption!) as Inline[];
    caption!.replaceChildren(...parts.map((part) => {
      if (typeof part === 'string') return part;
      const link = document.createElement('a');
      link.href = part.href;
      link.textContent = part.text;
      return link;
    }));
  }

  function show(active: Item | null) {
    if (shown === active) return;
    shown = active;
    for (const item of items) {
      if (!active || item === active) delete item.button.dataset.rs;
      else if (related(active, item)) item.button.dataset.rs = 'lit';
      else if (item.kind !== active.kind) item.button.dataset.rs = 'mute';
      else delete item.button.dataset.rs;
    }
  }

  function select(item: Item | null) {
    selected = item;
    for (const other of items) other.button.setAttribute('aria-pressed', String(other === item));
    writeCaption(item);
    shown = undefined;
    show(item);
  }

  for (const [list, vertical] of [[rows, true], [skills, false]] as const) {
    list.forEach((item, index) => {
      const { button } = item;
      button.addEventListener('click', () => select(selected === item ? null : item));
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') show(item);
      });
      button.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') show(selected);
      });
      button.addEventListener('keydown', (event) => {
        const previous = vertical ? ['ArrowUp'] : ['ArrowLeft', 'ArrowUp'];
        const next = vertical ? ['ArrowDown'] : ['ArrowRight', 'ArrowDown'];
        let target: number;
        if (previous.includes(event.key)) target = (index - 1 + list.length) % list.length;
        else if (next.includes(event.key)) target = (index + 1) % list.length;
        else if (event.key === 'Home') target = 0;
        else if (event.key === 'End') target = list.length - 1;
        else if (event.key === 'Escape' && selected) {
          select(null);
          return;
        } else return;
        event.preventDefault();
        for (const other of list) other.button.tabIndex = -1;
        list[target].button.tabIndex = 0;
        list[target].button.focus();
      });
    });
  }
}
