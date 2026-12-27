const between = (value: number, hi = 1) => Math.min(hi, Math.max(0, value));
export const capacities = [5, 10, 15, 20, 30, 60] as const;
export const runtimes = capacities[capacities.length - 1];

function describeCapacity(p: number) {
  const capacity = capacities[Math.round(p * (capacities.length - 1))],
    cells = Math.ceil(runtimes / capacity);
  return capacity + ' per cell · ' + cells + (cells === 1 ? ' cell' : ' cells');
}

// Small illustrative workloads, kept independent of the production outcomes.
export const samples = [
  ['20 possible matches', '12 after normalization', '7 after scoring', '4 sent for review'],
  ['Files waiting', 'Read the files', 'Validate rows', 'Commit the batch'],
  ['Draft rule', 'Test input', 'Preview flagged rows', 'Review before enabling'],
  ['Task received', 'Load the instructions', 'Run checks', 'Review the change'],
];
export interface Hand {
  selection: number;
  reveal: number;
  source: number;
  blend: number;
  x: number;
  y: number;
  strength: number;
  progress: number;
  pressX: number;
  pressY: number;
  age: number;
  held: boolean;
  interrupted: number;
  launch: [x: number, y: number][];
  blocks: [id: number, x: number, top: number, base: number][];
}

export function interact(root: HTMLElement, beats: HTMLElement[], redraw: () => void, still: () => boolean) {
  const art = root.dataset.art!;
  const deck = root.closest<HTMLElement>('[data-deck]');
  const choices = [...(deck?.querySelectorAll<HTMLAnchorElement>('[data-choice]') ?? [])];
  const sample = art === 'work';
  const selector = choices.length > 0 && !sample;
  const slider = root.parentElement!.querySelector<HTMLInputElement>('#scrub,.run input');
  const output = slider?.parentElement!.querySelector('output');
  const play = slider?.parentElement!.querySelector('button');
  const launch = [...root.querySelectorAll<HTMLButtonElement>('[data-launch]')];
  const stops = (launch.length || capacities.length) - 1;
  let playing = false;
  const hand: Hand = {
    reveal: 1,
    selection: Number(deck?.dataset.index ?? 0),
    source: 0,
    blend: 1,
    x: 0,
    y: 0,
    strength: 0,
    progress: 0,
    pressX: 0,
    pressY: 0,
    age: 100,
    held: false,
    interrupted: -1,
    launch: [],
    blocks: [],
  };
  let x = 0,
    y = 0,
    force = 0,
    value = 0;
  let drag: { id: number; x: number; fraction: number; width: number } | null = null;
  let anchors: number[] = [];
  const last = beats.length - 1;
  const sequence = art === 'workflow';
  if (selector) value = hand.progress = hand.source = hand.selection;
  let scrubbing = false;
  root.addEventListener('pick', () => {
    const next = Number(deck!.dataset.index);
    if (!scrubbing || next !== hand.selection) {
      hand.source = hand.selection;
      hand.blend = 0;
    }
    hand.selection = next;
    if (sample) seek(0);
    else {
      value = hand.selection;
      redraw();
    }
  });
  function playback(on: boolean) {
    playing = on;
    const label = on ? 'Pause' : value >= 1 ? 'Replay'
      : launch.length && still() ? 'Next' : sample ? 'Run sample' : 'Play';
    if (play && play.textContent !== label) play.textContent = label;
  }
  function toggleReplay() {
    if (still()) {
      if (launch.length) seek(value >= 1 ? 0 : value + 1 / stops);
      else seek(value < 0.5 ? 1 : 0);
      return;
    }
    if (value >= 1) seek(0);
    playback(!playing);
    redraw();
  }
  const action = (label: string, f: (event?: MouseEvent) => void) => {
    root.removeAttribute('aria-hidden');
    root.role = 'button';
    root.tabIndex = 0;
    root.setAttribute('aria-label', label);
    root.addEventListener('click', f);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        f();
      }
    });
  };
  function seek(fraction: number, instant = false, clock = false) {
    value = between(fraction);
    if (slider) {
      if (!sample && !instant && !clock) value = Math.round(value * stops) / stops;
      if (!clock || value >= 1) playback(false);
      slider.value = String(sample ? Math.round(value * 100) : Math.round(value * stops) * (100 / stops));
      const step = launch[Math.round(value * stops)];
      const text = sample ? samples[hand.selection][Math.floor(3 * value + 1e-5)]
        : step ? step.textContent + ' · ' + step.dataset.launch
        : describeCapacity(slider.valueAsNumber / 100);
      if (text !== output!.value) {
        for (const button of launch) button.setAttribute('aria-pressed', String(step === button));
        slider.setAttribute('aria-valuetext', text);
        output!.value = text;
      }
    } else if (sequence && anchors.length) {
      const pos = value * last,
        i = Math.min(last - 1, Math.floor(pos));
      const top = anchors[i] + (anchors[i + 1] - anchors[i]) * (pos - i);
      window.scrollTo({ top, behavior: instant || still() ? 'instant' : 'smooth' });
    }
    if (!clock) redraw();
  }

  if (slider) {
    slider.parentElement!.inert = false;
    if (!sample) slider.step = String(100 / stops);
    if (launch.length) {
      launch[0].parentElement!.inert = false;
      launch.forEach((button, i) => {
        button.setAttribute('aria-label', button.textContent + '. ' + button.dataset.launch);
        button.addEventListener('click', () => seek(i / stops));
      });
    }
    play!.addEventListener('click', toggleReplay);
    slider.addEventListener('pointerdown', () => playback(false));
    slider.addEventListener('input', () => seek(slider.valueAsNumber / 100));
    seek(0);
  }
  if (sequence) {
    root.removeAttribute('aria-hidden');
    root.role = 'slider';
    root.tabIndex = 0;
    root.setAttribute('aria-valuemin', '1');
    root.setAttribute('aria-valuemax', String(beats.length));
    root.setAttribute('aria-label', 'Treno chapters');
    root.addEventListener('keydown', (e) => {
      const index = Math.round(value * last);
      const next =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? last
            : e.key === 'ArrowRight' || e.key === 'ArrowUp'
              ? index + 1
              : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                ? index - 1
                : null;
      if (next !== null) {
        e.preventDefault();
        seek(next / last);
      }
    });
  }
  if (selector) {
    const next = () => choices[(hand.selection + 1) % choices.length].click();
    const label = art === 'voxels' ? 'Swipe for next build' : art === 'logic' ? 'Switch schools' : 'Next role';
    action(label, (e) => {
      if (!e?.detail) next();
    });
    if (art !== 'career') root.dataset.hint = label;
    root.classList.add('draggable');
    let grab: { x: number; origin: number } | undefined;
    const cancel = () => {
      if (grab && scrubbing) {
        hand.selection = grab.origin;
        hand.blend = 1 - hand.blend;
        hand.source = value;
        value = grab.origin;
        redraw();
      }
      scrubbing = false;
      grab = undefined;
    };
    root.addEventListener('pointerdown', (e) => {
      if (e.button || !e.isPrimary) return;
      grab = { x: e.clientX, origin: hand.selection };
      root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', (e) => {
      if (!grab || !e.isPrimary || art === 'career') return;
      const dx = grab.x - e.clientX;
      if (!scrubbing && Math.abs(dx) < 5) return;
      scrubbing = true;
      const target = (grab.origin + choices.length + Math.sign(dx)) % choices.length;
      hand.source = grab.origin;
      hand.selection = value = target;
      hand.blend = between(Math.abs(dx) / (root.clientWidth * 0.52));
      redraw();
    });
    root.addEventListener('pointerup', (e) => {
      if (!grab || !e.isPrimary) return;
      const dx = e.clientX - grab.x;
      if (scrubbing && Math.abs(dx) < root.clientWidth * 0.14) {
        cancel();
        return;
      }
      const r = root.getBoundingClientRect();
      if (art === 'career' && Math.abs(dx) < 8) {
        const step = (e.clientY - r.y) / r.height;
        choices[Math.min(2, Math.max(0, Math.floor(step * 3)))].click();
      } else if (dx > 18) choices[(grab.origin + choices.length - 1) % choices.length].click();
      else if (scrubbing) choices[hand.selection].click();
      else next();
      scrubbing = false;
      grab = undefined;
    });
    root.addEventListener('lostpointercapture', cancel);
    root.addEventListener('keydown', (e) => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        choices[
          (hand.selection + choices.length + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)) % choices.length
        ].click();
      }
    });
  }
  if (slider || sequence) {
    root.classList.add('draggable');
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button) return;
      drag = { id: e.pointerId, x: e.clientX, fraction: value, width: root.clientWidth };
      // Keep taps on the app buttons native until the gesture becomes a drag.
      const app = e.target instanceof Element ? e.target.closest('[data-launch]') : null;
      (app ?? root).setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointerup', (e) => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (e.target instanceof Element && e.target.closest('[data-launch]')) {
        drag = null;
        return;
      }
      if (Math.abs(dx) < 5) {
        if (slider) toggleReplay();
        else seek(((Math.round(value * last) + 1) % beats.length) / last);
      } else if (sequence) {
        seek(Math.round(between(value * last - Math.sign(dx) * 0.22, last)) / last);
      } else if (slider) seek(value);
      drag = null;
    });
    root.addEventListener('lostpointercapture', (e) => {
      if (e.target !== root) return;
      if (drag && slider) seek(value);
      drag = null;
    });
  }
  function status() {
    const stopped = hand.interrupted >= 0;
    const message = !stopped
      ? runtimes + ' running · Stop a runtime'
      : still()
        ? (runtimes - 1) + ' running · Restore runtime ' + (hand.interrupted + 1)
        : (runtimes - 1) + ' running · Restarting runtime ' + (hand.interrupted + 1);
    if (root.dataset.hint !== message) {
      root.dataset.hint = message;
      root.setAttribute('aria-label', message);
    }
  }
  if (art === 'placement') {
    // Test the visible tops and sides, front to back, using the last painted heights.
    function runtimeAt(event?: MouseEvent) {
      if (!event?.detail) return 30;
      const rect = (root.querySelector('canvas') ?? root).getBoundingClientRect();
      const unit = Math.max(1, Math.min(rect.width, rect.height)) / 600;
      const x = (event.clientX - rect.left - rect.width / 2) / unit;
      const y = (event.clientY - rect.top - rect.height / 2) / unit;
      let nearest = 30,
        distance = Infinity;
      for (let i = hand.blocks.length - 1; i >= 0; i--) {
        const [id, cx, top, base] = hand.blocks[i];
        const d = Math.abs(x - cx) / 33 + Math.max(top - y, y - base, 0) / 16.5;
        if (d <= 1) return id;
        if (d < distance) {
          nearest = id;
          distance = d;
        }
      }
      return nearest;
    }
    action('Stop a runtime', (event) => {
      if (hand.interrupted >= 0) hand.interrupted = -1;
      else {
        hand.interrupted = runtimeAt(event);
        hand.age = 0;
      }
      status();
      redraw();
    });
    status();
  }
  if (art === 'process') {
    const stages = [...root.parentElement!.querySelectorAll('li')];
    const caption = root.closest('figure')!.querySelector('figcaption')!;
    const steps = [
      'The brief sets out who the portfolio is for and what visitors should be able to do.',
      'The designer turns the brief into layouts, type choices and interactions.',
      'The director translates the design into criteria that can be checked.',
      'The lead groups the criteria into tasks and assigns the work.',
      'Implementers build the pages and test them against the written criteria.',
      caption.textContent!,
    ];
    caption.setAttribute('aria-live', 'polite');
    root.classList.add('draggable');
    const sampleStage = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      const index = Math.min(5, Math.floor(between((e.clientX - r.x) / r.width) * 6));
      if (value !== index) stages[index].querySelector('button')!.click();
    };
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button) return;
      root.setPointerCapture(e.pointerId);
      sampleStage(e);
    });
    root.addEventListener('pointermove', (e) => {
      if (root.hasPointerCapture(e.pointerId)) sampleStage(e);
    });
    caption.textContent = steps[0];
    stages.forEach((stage, i) => {
      const button = document.createElement('button');
      button.append(...stage.childNodes);
      stage.append(button);
      button.addEventListener('click', () => {
        value = i;
        caption.textContent = steps[i];
        stages.forEach((el, n) => el.firstElementChild!.setAttribute('aria-pressed', String(n === i)));
        redraw();
      });
      button.setAttribute('aria-pressed', String(i === 0));
    });
  }
  if (art === 'missing') {
    action('Back to the portfolio', () =>
      document.querySelector<HTMLAnchorElement>('.not-found__actions a')!.click(),
    );
  }
  if (art === 'contact') {
    const copy = document.querySelector<HTMLButtonElement>('[data-copy-button]')!;
    action('Copy email address', () => copy.click());
    root.dataset.hint = 'Copy email address';
    new MutationObserver(() => {
      value = copy.querySelector('[data-copy-label]')?.textContent === 'Copied' ? 1 : 0;
      redraw();
      root.dataset.hint =
        copy.querySelector('[data-copy-label]')?.textContent === 'Copied' ? 'Copied' : 'Copy email address';
    }).observe(copy, { childList: true, subtree: true });
  }
  const point = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    x = (2 * (e.clientX - r.left)) / r.width - 1;
    y = (2 * (e.clientY - r.top)) / r.height - 1;
    force = 1;
    if (hand.held) {
      hand.pressX = x;
      hand.pressY = y;
    }
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.isPrimary && e.button === 0) {
      hand.held = true;
      point(e);
      if (art !== 'placement') hand.age = 0;
      redraw();
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    point(e);
    if (drag?.id === e.pointerId && Math.abs(e.clientX - drag.x) >= 5) {
      if (!root.hasPointerCapture(e.pointerId)) root.setPointerCapture(e.pointerId);
      const distance = (e.clientX - drag.x) / drag.width;
      seek(drag.fraction + (slider ? 1.3 : -1.7 / last) * distance, true);
    }
    if (hand.held) redraw();
  });
  root.addEventListener('pointerup', () => {
    hand.held = false;
    if (still()) redraw();
  });
  const clear = () => {
    hand.held = false;
    force = 0;
  };
  root.addEventListener('pointerleave', clear);
  root.addEventListener('pointercancel', () => {
    clear();
    if (drag && slider) seek(value);
    drag = null;
  });
  return {
    hand,
    layout() {
      if (!launch.length) return;
      // Motion preference changes invalidate the layout, including when motion resumes.
      if (!playing) playback(false);
      const box = root.getBoundingClientRect();
      const unit = Math.max(1, Math.min(box.width, box.height)) / 600;
      hand.launch = launch.map((button) => {
        const r = button.getBoundingClientRect();
        return [(r.x + r.width / 2 - box.x - box.width / 2) / unit,
          (r.y + r.height / 2 - box.y - box.height / 2) / unit];
      });
    },
    chapter(index: number, position: number, stops: number[]) {
      if (!sequence) return;
      anchors = stops;
      if (!drag) value = position / last;
      if (root.getAttribute('aria-valuenow') !== String(index + 1)) {
        root.dataset.hint = 'Drag · ' + (index + 1) + ' / ' + beats.length;
        root.setAttribute('aria-valuenow', String(index + 1));
        root.setAttribute('aria-valuetext', beats[index].querySelector('h2,h3')!.textContent!);
      }
    },
    advance(dt: number) {
      if (playing) {
        if (still()) {
          playback(false);
          seek(value);
        } else if (!drag) {
          const rate = sample ? 0.29 : art === 'capacity' ? 0.22 : 0.065;
          seek(value + rate * dt, false, true);
        }
      }
      const p = dt ? 1 - Math.exp(-14 * dt) : 1;
      if (!scrubbing) hand.blend = dt ? Math.min(1, hand.blend + dt * 2.1) : 1;
      hand.x += (x - hand.x) * p;
      hand.y += (y - hand.y) * p;
      hand.strength += ((dt || hand.held ? force : 0) - hand.strength) * p;
      hand.progress += (value - hand.progress) * (dt && !drag && !playing && !sequence && !slider ? p : 1);
      if (selector) hand.progress = hand.source + (hand.selection - hand.source) * hand.blend;
      if (Math.abs(hand.progress - value) < 0.001) hand.progress = value;
      if (!hand.held) hand.age += dt;
      if (hand.interrupted >= 0) {
        if (hand.age >= 1.85) hand.interrupted = -1;
        status();
      }
      return hand;
    },
  };
}
