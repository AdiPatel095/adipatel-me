type Kind = 'row' | 'skill';
type Inline = string | { text: string; href: string };

interface Part {
  button: HTMLButtonElement;
  kind: Kind;
  id: string;
  uses: string[];
}

/** The shelf: press a role and the chips it used come up green; press a chip and the roles that used it do. */
export function setupShelf() {
  const shelf = document.querySelector<HTMLElement>('[data-record]');
  const caption = shelf?.querySelector<HTMLElement>('[data-record-caption]');
  if (!shelf || !caption) return;
  const gather = (kind: Kind): Part[] => [...shelf.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`)].map((button) => ({
    button, kind, id: button.dataset[kind]!, uses: (button.dataset.uses ?? '').split(' ').filter(Boolean),
  }));
  const roles = gather('row');
  const chips = gather('skill');
  const parts = [...roles, ...chips];
  const idle = caption.textContent ?? '';
  let picked: Part | null = null;

  const raise = (active: Part | null) => {
    for (const part of parts) {
      if (!active || part === active || part.kind === active.kind) delete part.button.dataset.rs;
      else part.button.dataset.rs = active.uses.includes(part.id) ? 'lit' : 'mute';
    }
  };

  const pick = (part: Part | null) => {
    picked = part;
    for (const other of parts) other.button.setAttribute('aria-pressed', String(other === part));
    if (!part) caption.textContent = idle;
    else {
      caption.replaceChildren(...(JSON.parse(part.button.dataset.caption!) as Inline[]).map((piece) => {
        if (typeof piece === 'string') return piece;
        const link = document.createElement('a');
        link.href = piece.href;
        link.textContent = piece.text;
        return link;
      }));
    }
    raise(part);
  };

  for (const [set, upright] of [[roles, true], [chips, false]] as const) {
    set.forEach((part, index) => {
      part.button.addEventListener('click', () => pick(picked === part ? null : part));
      part.button.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'mouse') raise(part);
      });
      part.button.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') raise(picked);
      });
      part.button.addEventListener('keydown', (event) => {
        const before = upright ? ['ArrowUp'] : ['ArrowLeft', 'ArrowUp'];
        const after = upright ? ['ArrowDown'] : ['ArrowRight', 'ArrowDown'];
        let next: number;
        if (before.includes(event.key)) next = (index - 1 + set.length) % set.length;
        else if (after.includes(event.key)) next = (index + 1) % set.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = set.length - 1;
        else if (event.key === 'Escape' && picked) return pick(null);
        else return;
        event.preventDefault();
        for (const other of set) other.button.tabIndex = -1;
        set[next].button.tabIndex = 0;
        set[next].button.focus();
      });
    });
  }
}
