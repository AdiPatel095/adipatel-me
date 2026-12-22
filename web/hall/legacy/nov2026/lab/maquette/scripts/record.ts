import type { Kind } from './solid.js';

type Sort = 'row' | 'skill';
type Inline = string | { text: string; href: string };

interface Entry {
  button: HTMLButtonElement;
  sort: Sort;
  id: string;
  uses: string[];
}

/** The schedule and the key. Choosing a role marks its plot on the model in yellow, and choosing a skill marks every plot that used it. */
export function setupSchedule(look: (station: string) => void) {
  const sheet = document.querySelector<HTMLElement>('[data-record]');
  const caption = sheet?.querySelector<HTMLElement>('[data-record-caption]');
  if (!sheet || !caption) return;
  const list = (sort: Sort): Entry[] => [...sheet.querySelectorAll<HTMLButtonElement>(`[data-${sort}]`)].map((button) => ({
    button, sort, id: button.dataset[sort]!, uses: (button.dataset.uses ?? '').split(' ').filter(Boolean),
  }));
  const rows = list('row');
  const skills = list('skill');
  const entries = [...rows, ...skills];
  const plots = new Map([...document.querySelectorAll<HTMLElement>('[data-plot]')].map((plot) => [plot.dataset.plot!, plot]));
  const resting = new Map([...plots].map(([id, plot]) => [id, plot.dataset.kind as Kind]));
  const idle = caption.textContent ?? '';
  let chosen: Entry | null = null;

  function mark(active: Entry | null) {
    for (const entry of entries) {
      if (!active || entry === active || entry.sort === active.sort) delete entry.button.dataset.rs;
      else entry.button.dataset.rs = active.uses.includes(entry.id) ? 'lit' : 'mute';
    }
    for (const [id, plot] of plots) {
      const lit = active !== null && (active.sort === 'row' ? active.id === id : active.uses.includes(id));
      plot.dataset.kind = lit ? 'live' : resting.get(id)!;
    }
  }

  function choose(entry: Entry | null) {
    chosen = entry;
    for (const other of entries) other.button.setAttribute('aria-pressed', String(other === entry));
    if (!entry) caption!.textContent = idle;
    else {
      caption!.replaceChildren(...(JSON.parse(entry.button.dataset.caption!) as Inline[]).map((part) => {
        if (typeof part === 'string') return part;
        const link = document.createElement('a');
        link.href = part.href;
        link.textContent = part.text;
        return link;
      }));
    }
    mark(entry);
    look('record');
  }

  for (const [group, upright] of [[rows, true], [skills, false]] as const) {
    group.forEach((entry, index) => {
      entry.button.addEventListener('click', () => choose(chosen === entry ? null : entry));
      entry.button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') mark(entry);
      });
      entry.button.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') mark(chosen);
      });
      entry.button.addEventListener('keydown', (event) => {
        const back = upright ? ['ArrowUp'] : ['ArrowLeft', 'ArrowUp'];
        const on = upright ? ['ArrowDown'] : ['ArrowRight', 'ArrowDown'];
        let to: number;
        if (back.includes(event.key)) to = (index - 1 + group.length) % group.length;
        else if (on.includes(event.key)) to = (index + 1) % group.length;
        else if (event.key === 'Home') to = 0;
        else if (event.key === 'End') to = group.length - 1;
        else if (event.key === 'Escape' && chosen) return choose(null);
        else return;
        event.preventDefault();
        for (const other of group) other.button.tabIndex = -1;
        group[to].button.tabIndex = 0;
        group[to].button.focus();
      });
    });
  }
}
