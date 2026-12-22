// The essay's one kind of motion: type that re-sets itself. `resetText` rewrites a sentence so the
// words it keeps glide to their new places, the words it loses are struck, and new ones are marked
// as inserted. `flip` moves word chips between sentences.
import { prefersReducedMotion } from '../shared/dom.js';

export type Part = string | { text: string; href: string };

interface Word {
  key: string;
  element: HTMLElement;
}

const set = new WeakMap<HTMLElement, Word[]>();
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

function make(part: Part): Word[] {
  if (typeof part !== 'string') {
    const link = document.createElement('a');
    link.className = 'es-word es-link';
    link.href = part.href;
    link.textContent = part.text;
    return [{ key: `link:${part.text}`, element: link }];
  }
  return part.split(/\s+/).filter(Boolean).map((word) => {
    const span = document.createElement('span');
    span.className = 'es-word';
    span.textContent = word;
    return { key: word, element: span };
  });
}

/** Indexes of a longest run of keys the two lists share, in order. */
function common(before: string[], after: string[]): [number, number][] {
  const rows = before.length + 1;
  const columns = after.length + 1;
  const table = new Uint16Array(rows * columns);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      table[i * columns + j] = before[i] === after[j]
        ? table[(i + 1) * columns + j + 1] + 1
        : Math.max(table[(i + 1) * columns + j], table[i * columns + j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) pairs.push([i++, j++]);
    else if (table[(i + 1) * columns + j] >= table[i * columns + j + 1]) i++;
    else j++;
  }
  return pairs;
}

export function resetText(target: HTMLElement, parts: Part[], animate = true): void {
  const next = parts.flatMap(make);
  const previous = set.get(target) ?? [];
  const moving = animate && !prefersReducedMotion() && previous.length > 0;
  const origin = target.getBoundingClientRect();
  const before = new Map(previous.map((word) => [word.element, word.element.getBoundingClientRect()]));
  const kept = common(previous.map((word) => word.key), next.map((word) => word.key));
  for (const [from, to] of kept) next[to].element = previous[from].element;
  const keptElements = new Set(kept.map(([from]) => previous[from].element));

  const nodes: Node[] = [];
  next.forEach((word, index) => {
    word.element.toggleAttribute('data-new', moving && !keptElements.has(word.element));
    nodes.push(word.element);
    if (index + 1 < next.length) nodes.push(document.createTextNode(' '));
  });
  target.replaceChildren(...nodes);
  set.set(target, next);
  if (!moving) return;

  target.style.position = 'relative';
  for (const word of previous) {
    if (keptElements.has(word.element)) continue;
    const rect = before.get(word.element);
    if (!rect) continue;
    const ghost = word.element.cloneNode(true) as HTMLElement;
    ghost.setAttribute('data-old', '');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.removeAttribute('href');
    ghost.style.left = `${rect.left - origin.left}px`;
    ghost.style.top = `${rect.top - origin.top}px`;
    target.append(ghost);
    setTimeout(() => ghost.remove(), 440);
  }
  for (const element of keptElements) {
    const old = before.get(element);
    const now = element.getBoundingClientRect();
    if (!old) continue;
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE });
  }
}

/**
 * Moves chips to wherever `mutate` puts them. A chip that did not exist before starts from `birth`,
 * when one is given.
 */
export function flip(scope: HTMLElement, selector: string, mutate: () => void, animate: boolean, birth?: DOMRect): void {
  const before = new Map([...scope.querySelectorAll<HTMLElement>(selector)].map((chip) => [chip, chip.getBoundingClientRect()]));
  mutate();
  if (!animate || prefersReducedMotion()) return;
  for (const chip of scope.querySelectorAll<HTMLElement>(selector)) {
    const old = before.get(chip) ?? birth;
    if (!old) continue;
    const now = chip.getBoundingClientRect();
    const dx = old.left - now.left;
    const dy = old.top - now.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    chip.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
  }
}

/** Fades a chip out where it stands, then removes it. */
export function retire(chip: HTMLElement, animate: boolean): void {
  if (!animate || prefersReducedMotion()) {
    chip.remove();
    return;
  }
  const fade = chip.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: 760, easing: 'linear' });
  fade.finished.then(() => chip.remove(), () => chip.remove());
}
