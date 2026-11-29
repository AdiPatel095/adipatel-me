const travel = new WeakMap<Element, Animation>();
const flow = new WeakMap<SVGPathElement, Animation>();

export const ROW_TRAVEL_MS = 320;

export function rowTravelDelay(index: number) {
  return Math.min(index * 30, 240);
}

export function stopTravel(elements: readonly Element[]) {
  for (const element of elements) {
    travel.get(element)?.cancel();
    travel.delete(element);
  }
}

export function flip(elements: readonly Element[], update: () => void, animate: boolean, stagger = true, delay = 0) {
  // Read the current visual positions so a new action can interrupt travel in progress.
  const first = animate ? elements.map((element) => element.getBoundingClientRect()) : [];
  stopTravel(elements);
  update();
  if (!animate) return;

  const moves = elements.flatMap((element, index) => {
    const last = element.getBoundingClientRect();
    const x = first[index].left - last.left;
    const y = first[index].top - last.top;
    return x || y ? [{ element, x, y }] : [];
  });
  moves.forEach(({ element, x, y }, index) => {
    travel.set(element, element.animate([
      { transform: `translate(${x}px, ${y}px)` },
      { transform: 'translate(0, 0)' },
    ], {
      duration: ROW_TRAVEL_MS,
      delay: delay + (stagger ? rowTravelDelay(index) : 0),
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'backwards',
    }));
  });
}

export function energize(path: SVGPathElement, active: boolean, animate: boolean) {
  const wasActive = path.hasAttribute('data-energized');
  if (wasActive === active && animate) return 0;
  flow.get(path)?.cancel();
  flow.delete(path);
  path.toggleAttribute('data-energized', active);
  if (!active || !animate) return 0;

  // For the orthogonal connectors the total length is their width plus height.
  const { width, height } = path.getBoundingClientRect();
  const length = width + height;
  if (!length) return 0;
  const duration = Math.max(160, Math.min(900, length / 480 * 1000));
  const dash = `${length}px`;
  flow.set(path, path.animate([
    { strokeDasharray: dash, strokeDashoffset: dash, strokeWidth: '3px', stroke: 'var(--line)' },
    { strokeDasharray: dash, strokeDashoffset: '0px', strokeWidth: '5px', stroke: 'var(--ink)' },
  ], { duration, easing: 'linear', fill: 'backwards' }));
  return duration;
}
