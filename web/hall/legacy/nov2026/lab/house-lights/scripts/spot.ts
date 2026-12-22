/**
 * The spot. Each stage floor is lit by one pool of light. It follows the pointer or the finger, and when neither
 * is on the stage it holds its place in the room, so the floor moves under it as the page scrolls.
 */
interface Floor {
  node: HTMLElement;
  visible: boolean;
  x: number;
  y: number;
  toX: number;
  toY: number;
  held: boolean;
}

export function setupSpot() {
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-spot]')];
  if (!nodes.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const floors: Floor[] = nodes.map((node) => ({ node, visible: false, x: NaN, y: NaN, toX: 0, toY: 0, held: false }));
  let frame = 0;

  /** Where the spot rests: a third of the way down the window, on this floor's centre line. */
  function rest(floor: Floor) {
    const box = floor.node.getBoundingClientRect();
    floor.toX = box.width / 2;
    floor.toY = Math.min(box.height, Math.max(0, innerHeight * 0.36 - box.top));
  }

  function tick() {
    frame = 0;
    let moving = false;
    for (const floor of floors) {
      if (!floor.visible) continue;
      if (!floor.held) rest(floor);
      if (Number.isNaN(floor.x)) {
        floor.x = floor.toX;
        floor.y = floor.toY;
      }
      floor.x += (floor.toX - floor.x) * 0.16;
      floor.y += (floor.toY - floor.y) * 0.16;
      if (Math.abs(floor.toX - floor.x) + Math.abs(floor.toY - floor.y) > 0.5) moving = true;
      floor.node.style.setProperty('--sx', `${floor.x.toFixed(1)}px`);
      floor.node.style.setProperty('--sy', `${floor.y.toFixed(1)}px`);
    }
    if (moving) wake();
  }

  function wake() {
    if (!frame && !still.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }

  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const floor = floors.find((candidate) => candidate.node === entry.target);
      if (floor) floor.visible = entry.isIntersecting;
    }
    wake();
  });
  for (const floor of floors) {
    seen.observe(floor.node);
    const follow = (event: PointerEvent) => {
      const box = floor.node.getBoundingClientRect();
      floor.held = true;
      floor.toX = event.clientX - box.left;
      floor.toY = event.clientY - box.top;
      wake();
    };
    floor.node.addEventListener('pointermove', follow, { passive: true });
    floor.node.addEventListener('pointerdown', follow, { passive: true });
    const release = () => {
      floor.held = false;
      wake();
    };
    floor.node.addEventListener('pointerleave', release);
    floor.node.addEventListener('pointercancel', release);
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  still.addEventListener('change', () => {
    if (!still.matches) return wake();
    for (const floor of floors) {
      floor.node.style.removeProperty('--sx');
      floor.node.style.removeProperty('--sy');
      floor.x = NaN;
    }
  });
}
