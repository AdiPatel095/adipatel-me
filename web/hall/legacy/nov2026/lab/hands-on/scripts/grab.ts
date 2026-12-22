/**
 * Picking things up. Anything marked `data-grab` can be dragged off its place; let go and a spring carries it
 * home, with whatever speed it was thrown at. A press that does not move is still a press.
 */
const STIFFNESS = 260;
const DAMPING = 17;
const SLOP = 7;

interface Held {
  node: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function setupGrab() {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const loose = new Map<HTMLElement, Held>();
  let frame = 0;
  let last = 0;

  function settle(time: number) {
    frame = 0;
    const step = Math.min(0.032, (time - (last || time - 16)) / 1000);
    last = time;
    for (const [node, body] of loose) {
      body.vx += (-STIFFNESS * body.x - DAMPING * body.vx) * step;
      body.vy += (-STIFFNESS * body.y - DAMPING * body.vy) * step;
      body.x += body.vx * step;
      body.y += body.vy * step;
      if (Math.abs(body.x) + Math.abs(body.y) < 0.4 && Math.abs(body.vx) + Math.abs(body.vy) < 6) {
        node.style.translate = '';
        node.style.rotate = '';
        loose.delete(node);
      } else {
        node.style.translate = `${body.x.toFixed(1)}px ${body.y.toFixed(1)}px`;
        node.style.rotate = `${(body.vx / 90).toFixed(2)}deg`;
      }
    }
    if (loose.size) frame = requestAnimationFrame(settle);
    else last = 0;
  }

  document.addEventListener('pointerdown', (event) => {
    const node = (event.target as Element).closest<HTMLElement>('[data-grab]');
    if (!node || event.button !== 0) return;
    if (node.hasAttribute('data-press')) node.setAttribute('data-down', '');
    const home = loose.get(node) ?? { node, x: 0, y: 0, vx: 0, vy: 0 };
    loose.delete(node);
    const start = { x: event.clientX - home.x, y: event.clientY - home.y };
    let dragging = false;
    let stamp = event.timeStamp;
    let previous = { x: event.clientX, y: event.clientY };

    const move = (moved: PointerEvent) => {
      const dx = moved.clientX - start.x;
      const dy = moved.clientY - start.y;
      if (!dragging) {
        // A mostly vertical move on a touch screen is a scroll, and is left alone.
        if (Math.hypot(dx - home.x, dy - home.y) < SLOP || still.matches) return;
        if (moved.pointerType === 'touch' && Math.abs(dy - home.y) > Math.abs(dx - home.x) * 1.4) return end();
        dragging = true;
        node.setPointerCapture(moved.pointerId);
        node.setAttribute('data-held', '');
        node.removeAttribute('data-down');
      }
      const dt = Math.max(1, moved.timeStamp - stamp) / 1000;
      home.vx = (moved.clientX - previous.x) / dt;
      home.vy = (moved.clientY - previous.y) / dt;
      stamp = moved.timeStamp;
      previous = { x: moved.clientX, y: moved.clientY };
      home.x = dx;
      home.y = dy;
      node.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
      node.style.rotate = `${Math.max(-8, Math.min(8, home.vx / 120)).toFixed(2)}deg`;
    };
    function end() {
      node!.removeAttribute('data-held');
      node!.removeAttribute('data-down');
      node!.removeEventListener('pointermove', move);
      node!.removeEventListener('pointerup', end);
      node!.removeEventListener('pointercancel', end);
      if (!dragging && home.x === 0 && home.y === 0) return;
      if (dragging) {
        // A drag is not a press: the click that follows it is swallowed.
        node!.addEventListener('click', (click) => {
          click.stopPropagation();
          click.preventDefault();
        }, { capture: true, once: true });
        window.setTimeout(() => node!.removeAttribute('data-dragged'), 0);
      }
      loose.set(node!, home);
      if (!frame) frame = requestAnimationFrame(settle);
    }
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  });
}
