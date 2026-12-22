// The stage: a monitor that shows one shot at a time, and a deck with the transport and the whole
// film as a strip of clips. The page's scroll is the playhead. A shot taller than the monitor pans
// with the scroll; when it ends the next shot arrives by a cut.
import { clamp, prefersReducedMotion } from '../shared/dom.js';

const SPEED = 48; // px a second when the film plays itself: about seven seconds on a shot that fits the monitor.
const TAIL = 96; // px a shot that pans is held at its foot before the cut.

export function setupStage(): void {
  const shots = [...document.querySelectorAll<HTMLElement>('[data-shot]')];
  const deck = document.querySelector<HTMLElement>('[data-deck]');
  const bar = document.querySelector<HTMLElement>('.rc-top');
  if (!deck || !bar || shots.length < 2) return;
  const root = document.documentElement;
  const strip = deck.querySelector<HTMLElement>('[data-strip]')!;
  const playhead = deck.querySelector<HTMLElement>('[data-playhead]')!;
  const transport = deck.querySelector<HTMLElement>('[data-transport]')!;
  const play = deck.querySelector<HTMLButtonElement>('[data-play]')!;
  const timecode = deck.querySelector<HTMLElement>('[data-timecode]')!;
  const now = deck.querySelector<HTMLElement>('[data-now]')!;
  const clips = new Map([...deck.querySelectorAll<HTMLElement>('[data-clip]')].map((clip) => [clip.dataset.clip ?? '', clip]));
  const chapters = [...document.querySelectorAll<HTMLAnchorElement>('[data-chapter-link]')];
  const words = { play: play.textContent ?? '', pause: play.dataset.pause ?? '' };

  let active = false;
  let starts: number[] = [];
  let pans: number[] = [];
  let monitor = 0;
  let total = 1;
  let current = -1;
  let playing = false;
  let last = 0;
  let queued = false;

  // On a narrow screen the 3D scene, when it runs, is a band under the bar (its stylesheet says so
  // with --band). The monitor is what is left under it.
  const scene = document.querySelector<HTMLElement>('[data-world]');
  const bandHeight = () => (scene && getComputedStyle(scene).getPropertyValue('--band').trim() === '1' ? scene.offsetHeight : 0);

  function layout() {
    const top = bar!.offsetHeight + bandHeight();
    monitor = innerHeight - top - deck!.offsetHeight;
    active = monitor >= 300;
    root.classList.toggle('rc-stage', active);
    transport.hidden = !active;
    strip.toggleAttribute('data-live', active);
    if (!active) {
      for (const shot of shots) shot.removeAttribute('data-current');
      current = -1;
      return;
    }
    root.style.setProperty('--m', `${monitor}px`);
    // A shot is on the monitor for a little over half a screen of scroll: one deliberate scroll, not one
    // notch of the wheel. A shot taller than the monitor spends that scroll panning, then holds briefly.
    const beat = Math.round(clamp(monitor * 0.55, 200, 440));
    starts = [];
    pans = [];
    let at = 0;
    shots.forEach((shot, index) => {
      const height = shot.offsetHeight;
      const pan = Math.max(0, height - monitor);
      const hold = Math.max(TAIL, beat - pan);
      shot.style.setProperty('--pin', `${top + monitor - height}px`);
      shots[index + 1]?.style.setProperty('--hold', `${hold}px`);
      starts.push(at);
      pans.push(pan);
      at += pan + hold;
    });
    total = Math.max(1, starts[starts.length - 1] + pans[pans.length - 1]);
    shots.forEach((shot, index) => {
      const end = index + 1 < starts.length ? starts[index + 1] : total + 40;
      clips.get(shot.id)?.style.setProperty('flex-grow', String(Math.max(40, end - starts[index])));
    });
    play.hidden = prefersReducedMotion();
  }

  function frame() {
    queued = false;
    if (!active) return;
    const y = scrollY;
    let index = 0;
    for (let i = 0; i < starts.length; i++) if (starts[i] <= y + 1) index = i;
    if (index !== current) {
      current = index;
      // The cut: one shot is on the monitor, and no other.
      shots.forEach((shot, i) => shot.toggleAttribute('data-current', i === index));
      const shot = shots[index];
      now.textContent = shot.dataset.name ?? '';
      for (const [id, clip] of clips) {
        if (id === shot.id) clip.setAttribute('aria-current', 'true');
        else clip.removeAttribute('aria-current');
      }
      // Where the strip is wider than the deck (a phone), it follows the monitor.
      const live = clips.get(shot.id);
      if (live && strip.scrollWidth > strip.clientWidth + 1) {
        strip.scrollTo({ left: live.offsetLeft - (strip.clientWidth - live.offsetWidth) / 2, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
      }
      for (const link of chapters) {
        if (link.dataset.chapterLink === shot.dataset.chapter) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
    // The playhead sits on the clip the monitor shows, as far along it as the shot has run.
    const clip = clips.get(shots[index].id);
    if (clip) {
      const end = index + 1 < starts.length ? starts[index + 1] : total;
      const along = clamp((y - starts[index]) / Math.max(1, end - starts[index]), 0, 1);
      playhead.style.left = `${clip.offsetLeft + along * clip.offsetWidth}px`;
    }
    const seconds = y / SPEED;
    const pad = (value: number) => String(Math.floor(value)).padStart(2, '0');
    timecode.textContent = `${pad(seconds / 3600)}:${pad((seconds / 60) % 60)}:${pad(seconds % 60)}:${pad((seconds % 1) * 24)}`;
  }

  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  };

  function setPlaying(value: boolean) {
    playing = value && active && !prefersReducedMotion();
    // The key's label says what a press does; the lit key shows that the film is running.
    play.toggleAttribute('data-on', playing);
    play.textContent = playing ? words.pause : words.play;
    if (playing) {
      last = performance.now();
      requestAnimationFrame(roll);
    }
  }

  function roll(time: number) {
    if (!playing) return;
    const dt = Math.min(0.05, (time - last) / 1000);
    last = time;
    if (document.visibilityState === 'visible') scrollBy(0, SPEED * dt);
    if (scrollY >= total - 1) return setPlaying(false);
    requestAnimationFrame(roll);
  }

  const go = (index: number) => scrollTo({ top: starts[clamp(index, 0, starts.length - 1)], behavior: 'instant' });

  play.addEventListener('click', () => setPlaying(!playing));
  deck.querySelector('[data-previous]')?.addEventListener('click', () => {
    setPlaying(false);
    step(-1);
  });
  deck.querySelector('[data-next]')?.addEventListener('click', () => {
    setPlaying(false);
    step(1);
  });
  // Paging keys move through the film as they move through a page: a screen at a time inside a shot
  // that pans, and otherwise to the next cut. Left and right step shot by shot.
  const typing = (target: EventTarget | null) => target instanceof HTMLElement
    && target.closest('input, textarea, select, [contenteditable], [role="slider"]') !== null;
  // Controls that take Space for themselves, and controls that take the arrow keys (toolbars move focus with them).
  const takesSpace = (target: EventTarget | null) => target instanceof HTMLElement
    && target.closest('button, summary, [role="button"], [role="switch"], [role="tab"]') !== null;
  const takesArrows = (target: EventTarget | null) => target instanceof HTMLElement
    && target.closest('button, a[href], summary, [role="button"], [role="switch"], [role="tab"]') !== null;
  // After a cut made from the keyboard, focus left behind in the shot that went would bring it back on
  // the next Tab. Move it to the shot now on the monitor.
  const follow = () => {
    frame();
    const shot = shots[current];
    const active = document.activeElement;
    if (!shot || !(active instanceof HTMLElement) || shot.contains(active)) return;
    if (shots.some((other) => other.contains(active))) shot.focus({ preventScroll: true });
  };
  const page = (direction: 1 | -1) => {
    const y = scrollY;
    const foot = starts[current] + pans[current];
    if (direction > 0 && y < foot - 24) scrollTo({ top: Math.min(foot, y + monitor * 0.85), behavior: 'instant' });
    else if (direction > 0) step(1);
    else if (y > starts[current] + 24) scrollTo({ top: Math.max(starts[current], y - monitor * 0.85), behavior: 'instant' });
    else step(-1);
  };
  // One shot on or back; the last shot has nowhere further to go.
  const step = (direction: 1 | -1) => {
    if (direction > 0 && current + 1 < starts.length) go(current + 1);
    else if (direction < 0) go(scrollY > starts[current] + 4 ? current : current - 1);
  };
  addEventListener('keydown', (event) => {
    if (!active || current < 0 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
    const space = event.key === ' ' && !takesSpace(event.target);
    const arrows = !takesArrows(event.target);
    let direction: 1 | -1 | 0 = 0;
    let whole = false;
    if (event.key === 'PageDown' || (space && !event.shiftKey)) direction = 1;
    else if (event.key === 'PageUp' || (space && event.shiftKey)) direction = -1;
    else if (event.key === 'ArrowRight' && arrows) { direction = 1; whole = true; }
    else if (event.key === 'ArrowLeft' && arrows) { direction = -1; whole = true; }
    if (direction === 0) return;
    event.preventDefault();
    setPlaying(false);
    if (whole) step(direction);
    else page(direction);
    follow();
  });

  for (const stop of ['wheel', 'touchstart', 'keydown'] as const) {
    addEventListener(stop, (event) => {
      if (playing && !(event.target instanceof Node && play.contains(event.target))) setPlaying(false);
    }, { passive: true });
  }

  // A clip is a link to its shot. The cut happens here, so the shot is on the monitor at once.
  for (const [id, clip] of clips) {
    clip.querySelector('a')?.addEventListener('click', (event) => {
      const index = shots.findIndex((shot) => shot.id === id);
      if (!active || index < 0) return;
      event.preventDefault();
      setPlaying(false);
      go(index);
      history.replaceState(null, '', `#${id}`);
      shots[index].querySelector<HTMLElement>('h1, h2, h3, [tabindex]')?.focus({ preventScroll: true });
    });
  }

  // Focus that lands in a shot the monitor is not showing brings that shot up.
  document.addEventListener('focusin', (event) => {
    if (!active || !(event.target instanceof HTMLElement)) return;
    const index = shots.findIndex((shot) => shot.contains(event.target as Node));
    if (index < 0 || index === current) return;
    const shot = shots[index];
    const within = event.target.getBoundingClientRect().top - shot.getBoundingClientRect().top;
    const room = shot.offsetHeight - (innerHeight - bar.offsetHeight - deck.offsetHeight);
    scrollTo({ top: starts[index] + clamp(within - 120, 0, Math.max(0, room)), behavior: 'instant' });
  });

  const relayout = () => {
    const keep = current >= 0 ? scrollY - starts[current] : 0;
    const index = current;
    layout();
    if (active && index >= 0) scrollTo({ top: starts[index] + Math.max(0, keep), behavior: 'instant' });
    // Work out the shot again at once: a key or a press that lands before the next frame must find one.
    current = -1;
    frame();
  };
  const observer = new ResizeObserver(() => {
    layout();
    current = -1;
    frame();
  });
  for (const shot of shots) observer.observe(shot);
  addEventListener('resize', relayout);
  addEventListener('scroll', schedule, { passive: true });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    setPlaying(false);
    layout();
  });

  layout();
  // An address with an anchor opens on that shot.
  const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  if (active && target) {
    const index = shots.findIndex((shot) => shot === target || shot.contains(target));
    if (index >= 0) go(index);
  }
  addEventListener('hashchange', () => {
    const element = document.getElementById(location.hash.slice(1));
    const index = element ? shots.findIndex((shot) => shot === element || shot.contains(element)) : -1;
    if (active && index >= 0) go(index);
  });
  frame();
}
