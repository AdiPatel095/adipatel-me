/** A slab marked `data-tilt` leans a few degrees toward the pointer, and comes level again when it leaves. */
export function setupTilt() {
  if (!matchMedia('(hover: hover)').matches) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  for (const slab of document.querySelectorAll<HTMLElement>('[data-tilt]')) {
    let frame = 0;
    let to = { x: 0, y: 0 };
    const at = { x: 0, y: 0 };
    const lean = () => {
      frame = 0;
      at.x += (to.x - at.x) * 0.14;
      at.y += (to.y - at.y) * 0.14;
      slab.style.transform = `perspective(1400px) rotateX(${(-at.y * 2.4).toFixed(2)}deg) rotateY(${(at.x * 3).toFixed(2)}deg)`;
      if (Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.004) frame = requestAnimationFrame(lean);
      else if (!to.x && !to.y) slab.style.transform = '';
    };
    const wake = () => {
      if (!frame && !still.matches) frame = requestAnimationFrame(lean);
    };
    slab.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const box = slab.getBoundingClientRect();
      to = { x: (event.clientX - box.left) / box.width - 0.5, y: (event.clientY - box.top) / box.height - 0.5 };
      wake();
    }, { passive: true });
    slab.addEventListener('pointerleave', () => {
      to = { x: 0, y: 0 };
      wake();
    });
  }
}
