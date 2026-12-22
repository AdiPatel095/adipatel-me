type Kind = 'row' | 'skill';
type Inline = string | { text: string; href: string };

interface Entry {
  button: HTMLButtonElement;
  kind: Kind;
  id: string;
  uses: string[];
}

/** The bill: choosing a credit lights the skills it used, and choosing a skill lights the credits that used it. */
export function setupRecord() {
  const bill = document.querySelector<HTMLElement>('[data-record]');
  const caption = bill?.querySelector<HTMLElement>('[data-record-caption]');
  if (!bill || !caption) return;
  const collect = (kind: Kind): Entry[] => [...bill.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`)].map((button) => ({
    button, kind, id: button.dataset[kind]!, uses: (button.dataset.uses ?? '').split(' ').filter(Boolean),
  }));
  const credits = collect('row');
  const cast = collect('skill');
  const all = [...credits, ...cast];
  const resting = caption.textContent ?? '';
  let chosen: Entry | null = null;

  function light(active: Entry | null) {
    for (const entry of all) {
      if (!active || entry === active || entry.kind === active.kind) delete entry.button.dataset.rs;
      else entry.button.dataset.rs = active.uses.includes(entry.id) ? 'lit' : 'mute';
    }
  }

  function choose(entry: Entry | null) {
    chosen = entry;
    for (const other of all) other.button.setAttribute('aria-pressed', String(other === entry));
    if (!entry) {
      caption!.textContent = resting;
    } else {
      const parts = JSON.parse(entry.button.dataset.caption!) as Inline[];
      caption!.replaceChildren(...parts.map((part) => {
        if (typeof part === 'string') return part;
        const link = document.createElement('a');
        link.href = part.href;
        link.textContent = part.text;
        return link;
      }));
    }
    light(entry);
  }

  for (const [group, vertical] of [[credits, true], [cast, false]] as const) {
    group.forEach((entry, index) => {
      const { button } = entry;
      button.addEventListener('click', () => choose(chosen === entry ? null : entry));
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') light(entry);
      });
      button.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') light(chosen);
      });
      button.addEventListener('keydown', (event) => {
        const back = vertical ? ['ArrowUp'] : ['ArrowLeft', 'ArrowUp'];
        const on = vertical ? ['ArrowDown'] : ['ArrowRight', 'ArrowDown'];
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
