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

export function setupRecord() {
  const record = document.querySelector<HTMLElement>('[data-record]');
  const rowsBar = record?.querySelector<HTMLElement>('[data-record-rows]');
  const skillsBar = record?.querySelector<HTMLElement>('[data-record-skills]');
  const caption = record?.querySelector<HTMLElement>('[data-record-caption]');
  const fan = record?.querySelector<SVGSVGElement>('[data-record-fan]');
  if (!record || !rowsBar || !skillsBar || !caption || !fan) return;

  const rows = collect(rowsBar, 'row');
  const skills = collect(skillsBar, 'skill');
  const items = [...rows, ...skills];
  const defaultCaption = caption.textContent ?? '';
  const sideBySide = matchMedia('(min-width: 1280px)');
  let selected: Item | null = null;
  let shown: Item | null = null;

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

  // Streamlines from the active item to everything it used, drawn only where the two columns sit side by side.
  function drawFan(active: Item | null) {
    fan!.replaceChildren();
    if (!active || !sideBySide.matches) return;
    const frame = record!.getBoundingClientRect();
    const bus = skillsBar!.getBoundingClientRect().left - frame.left - 30;
    const pairs = items.filter((item) => related(active, item))
      .map((item) => active.kind === 'row' ? [active, item] : [item, active]);
    // Each line leaves the role's bar, drops to the rail under a row of skills, and taps the skill from below.
    const paths = pairs.map(([row, skill], index) => {
      const bar = (row.button.querySelector('.bar') ?? row.button).getBoundingClientRect();
      const chip = skill.button.getBoundingClientRect();
      const x0 = bar.right - frame.left + 8;
      const y0 = bar.top + bar.height / 2 - frame.top;
      const rail = chip.bottom - frame.top + 4;
      const tap = chip.left + Math.min(18, chip.width / 2) - frame.left;
      const bend = Math.max(40, (bus - x0) * 0.55);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${x0} ${y0}C${x0 + bend} ${y0} ${bus - bend} ${rail} ${bus} ${rail}H${tap - 4}q4 0 4 -4`);
      path.setAttribute('pathLength', '100');
      path.style.transitionDelay = `${Math.min(index * 14, 220)}ms`;
      return path;
    });
    fan!.append(...paths);
    // Start the draw-in on the next frame so the dash offset has a starting value.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const path of paths) path.setAttribute('data-drawn', '');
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
    drawFan(active);
  }

  function select(item: Item | null) {
    selected = item;
    for (const other of items) other.button.setAttribute('aria-pressed', String(other === item));
    writeCaption(item);
    shown = undefined as unknown as Item | null;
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

  let resizeTimer = 0;
  new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => drawFan(shown), 120);
  }).observe(record);
}
