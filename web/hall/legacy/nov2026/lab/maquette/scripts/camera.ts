/**
 * The camera. The page is read by scrolling the sheets, and each sheet names a station: a point on the board to
 * look at, and from where. The camera flies to the station of the sheet at the middle of the window. Dragging the
 * model turns it; the turn is let go when the page moves on to another station.
 */
import { STATIONS, type Station } from '../geometry.js';

const TURN = { min: 4, max: 78 };
const TILT = { min: 8, max: 74 };

export function setupCamera() {
  const window_ = document.querySelector<HTMLElement>('[data-window]');
  const world = window_?.querySelector<HTMLElement>('[data-world]');
  if (!window_ || !world) return { look: () => undefined };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const marks = [...document.querySelectorAll<HTMLElement>('[data-station]')].filter((node) => node !== window_);
  let name = window_.dataset.station ?? 'top';
  let nudge = { turn: 0, tilt: 0 };

  function place(base: Station) {
    // In an upright window the board is turned further round and brought closer, so its long side runs up the window.
    const upright = window_!.clientHeight > window_!.clientWidth * 1.15;
    const station = upright && base.zoom < 2 && base.tilt > 30
      ? { ...base, turn: base.turn + 30, zoom: base.zoom * 1.5 }
      : upright ? { ...base, zoom: base.zoom * 0.95 } : base;
    const turn = Math.min(TURN.max, Math.max(0, station.turn + nudge.turn));
    const tilt = Math.min(TILT.max, Math.max(0, station.tilt + nudge.tilt));
    world!.style.setProperty('--cx', String(station.cx));
    world!.style.setProperty('--cy', String(station.cy));
    world!.style.setProperty('--zoom', String(station.zoom));
    world!.style.setProperty('--tilt', `${tilt}deg`);
    world!.style.setProperty('--turn', `${turn}deg`);
    window_!.style.setProperty('--turn', `${turn}deg`);
    // Close in, the small labels are worth reading; from far off they only clutter.
    window_!.toggleAttribute('data-near', station.zoom >= 2.4);
  }

  function look(next: string) {
    if (!STATIONS[next] || next === name) return;
    name = next;
    nudge = { turn: 0, tilt: 0 };
    window_!.dataset.station = next;
    place(STATIONS[next]);
  }

  function follow() {
    const line = innerWidth >= 1000 ? innerHeight * 0.5 : Math.min(innerHeight * 0.72, window_!.offsetHeight + (innerHeight - window_!.offsetHeight) * 0.45);
    let current: string | undefined;
    for (const mark of marks) {
      const box = mark.getBoundingClientRect();
      if (box.top <= line && box.bottom > 0) current = mark.dataset.station;
    }
    if (current) look(current);
  }

  if (marks.length) {
    let queued = false;
    addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        follow();
      });
    }, { passive: true });
    addEventListener('resize', follow);
  }
  place(STATIONS[name] ?? STATIONS.top);
  follow();

  // Turning the model by hand.
  window_.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target as Element).closest('a, button') || still.matches) return;
    const from = { x: event.clientX, y: event.clientY, turn: nudge.turn, tilt: nudge.tilt };
    let turning = false;
    const move = (moved: PointerEvent) => {
      const dx = moved.clientX - from.x;
      const dy = moved.clientY - from.y;
      if (!turning) {
        if (Math.hypot(dx, dy) < 6) return;
        // A mostly vertical drag on a touch screen is a scroll.
        if (moved.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) return end();
        turning = true;
        window_.setPointerCapture(moved.pointerId);
        world.setAttribute('data-held', '');
      }
      const station = STATIONS[name] ?? STATIONS.top;
      nudge.turn = Math.min(TURN.max - station.turn, Math.max(TURN.min - station.turn, from.turn - dx * 0.25));
      nudge.tilt = moved.pointerType === 'touch' ? from.tilt : Math.min(TILT.max - station.tilt, Math.max(TILT.min - station.tilt, from.tilt - dy * 0.2));
      place(station);
    };
    function end() {
      world!.removeAttribute('data-held');
      window_!.removeEventListener('pointermove', move);
      window_!.removeEventListener('pointerup', end);
      window_!.removeEventListener('pointercancel', end);
    }
    window_.addEventListener('pointermove', move);
    window_.addEventListener('pointerup', end);
    window_.addEventListener('pointercancel', end);
  });

  return { look };
}
