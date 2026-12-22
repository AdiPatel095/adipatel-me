// Travelling down the stackup. A layer that is finished pins itself at the bottom of the screen; the
// next one arrives beneath it and the finished one lifts toward the viewer and is gone.
import { clamp, prefersReducedMotion } from '../shared/dom.js';

const smooth = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function setupDepth(): void {
  const layers = [...document.querySelectorAll<HTMLElement>('.st-top, .st-layer')];
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-layer-link]')];
  const root = document.documentElement;
  const coarse = matchMedia('(pointer: coarse)').matches;
  let active = false;
  let queued = false;
  // Where each layer starts in the document when nothing is pinned.
  let natural: number[] = [];

  const bar = () => document.querySelector<HTMLElement>('.st-bar')?.offsetHeight ?? 56;
  const pageTop = (node: HTMLElement) => {
    let y = 0;
    for (let at: HTMLElement | null = node; at; at = at.offsetParent as HTMLElement | null) y += at.offsetTop;
    return y;
  };

  function measure() {
    const view = innerHeight;
    const top = bar();
    // Read with the layers back in plain flow: a pinned (or offset) layer reports where it is held, not where it starts.
    for (const layer of layers) layer.style.position = 'static';
    natural = layers.map(pageTop);
    for (const layer of layers) layer.style.position = '';
    layers.forEach((layer, index) => {
      const pin = Math.min(top, view - layer.offsetHeight);
      layer.style.setProperty('--n', String(index));
      layer.style.setProperty('--pin', `${pin}px`);
      layer.dataset.origin = String(view / 2 - pin);
    });
  }

  function clear() {
    for (const layer of layers) {
      layer.style.transform = '';
      layer.style.opacity = '';
      layer.style.filter = '';
      layer.style.pointerEvents = '';
      layer.style.removeProperty('--veil');
      layer.removeAttribute('data-arriving');
    }
  }

  function frame() {
    queued = false;
    const view = innerHeight;
    const top = bar();
    // How far each layer has come up the screen: 0 as its top edge enters, 1 when it reaches the bar.
    const arrived = layers.map((layer, index) => (index === 0 ? 1 : clamp((view - (layer.offsetTop - scrollY)) / (view - top), 0, 1)));
    let current = 1;
    layers.forEach((layer, index) => {
      const lift = index + 1 < layers.length ? arrived[index + 1] : 0;
      const arrive = arrived[index];
      if (arrive > 0.5) current = Number(layer.dataset.layer ?? current);
      if (!active) return;
      if (lift > 0) {
        const eased = lift * lift;
        layer.style.transformOrigin = `50% ${layer.dataset.origin}px`;
        layer.style.transform = `scale(${1 + 0.8 * eased})`;
        // Without the blur (a touch screen) two sharp layers of words would sit on each other, so the lifted one goes sooner.
        layer.style.opacity = String(1 - (coarse ? smooth(0.04, 0.5, lift) : smooth(0.2, 0.92, lift)));
        layer.style.filter = coarse ? '' : `blur(${(eased * 7).toFixed(2)}px)`;
        // Lifted layers stay in the tab order and in the accessibility tree: focus brings one back (below).
        layer.style.pointerEvents = 'none';
      } else {
        layer.style.transformOrigin = '50% 0';
        layer.style.transform = arrive < 1 ? `scale(${0.95 + 0.05 * arrive})` : '';
        layer.style.opacity = '';
        layer.style.filter = '';
        layer.style.pointerEvents = '';
      }
      layer.toggleAttribute('data-arriving', arrive < 1);
      layer.style.setProperty('--veil', arrive < 1 ? ((1 - arrive) * 0.34).toFixed(3) : '0');
    });
    for (const link of links) {
      if (Number(link.dataset.layerLink) === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  };

  // Keyboard focus can land in a layer that is still beneath the one above it, or in one already lifted
  // away. Bring that layer to the front, with the focused control on screen.
  function reveal(target: EventTarget | null) {
    if (!active || !(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
    const index = layers.findIndex((layer) => layer.contains(target));
    const layer = layers[index];
    if (!layer || natural[index] === undefined) return;
    const view = innerHeight;
    const top = bar();
    let within = 0;
    for (let at: HTMLElement | null = target; at && at !== layer; at = at.offsetParent as HTMLElement | null) within += at.offsetTop;
    // The stretch of scroll in which this layer is whole: from its top edge at the bar to its bottom edge at the foot of the screen.
    const start = natural[index] - top;
    const end = Math.max(start, natural[index] + layer.offsetHeight - view);
    const middle = natural[index] + within + target.offsetHeight / 2 - (top + view) / 2;
    const wanted = Math.round(clamp(middle, start, end));
    const box = target.getBoundingClientRect();
    const whole = scrollY >= start - 1 && scrollY <= end + 1;
    const seen = box.top >= top && box.bottom <= view;
    if (whole && seen) return;
    scrollTo({ top: wanted, behavior: 'instant' });
    frame();
  }

  function apply() {
    active = !prefersReducedMotion() && layers.length > 1;
    root.classList.toggle('st-depth', active);
    if (active) measure();
    else clear();
    schedule();
  }

  const observer = new ResizeObserver(() => {
    if (active) measure();
    schedule();
  });
  for (const layer of layers) observer.observe(layer);
  addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('focusin', (event) => reveal(event.target));
  addEventListener('resize', apply);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', apply);
  apply();
}
