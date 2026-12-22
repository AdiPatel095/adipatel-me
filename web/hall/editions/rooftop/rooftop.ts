// The scene is a local image, including when scripting is off. The second palette is only
// requested when a visitor switches to night. No preference is written to storage.
export function setupRooftop() {
  const hero = document.querySelector<HTMLElement>('.hero');
  if (!hero) return;
  const header = document.querySelector('header');
  const shade = () => header?.classList.toggle('scrolled', window.scrollY > 12);
  window.addEventListener('scroll', shade, { passive: true });
  shade();

  const clock = hero.querySelector<HTMLElement>('[data-clock]');
  if (clock) {
    const time = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
    });
    const tick = () => { clock.textContent = time.format(new Date()); };
    tick();
    window.setInterval(tick, 10000);
  }

  const night = hero.querySelector<HTMLButtonElement>('[data-night]');
  night?.addEventListener('click', () => {
    const on = night.getAttribute('aria-pressed') !== 'true';
    night.setAttribute('aria-pressed', String(on));
    const scene = on ? 'moonlight' : 'rooftop';
    hero.querySelector('img')!.src = `./${scene}.webp`;
  });

  const sound = hero.querySelector<HTMLButtonElement>('[data-sound]');
  if (sound && typeof AudioContext !== 'undefined') {
    let context: AudioContext | undefined;
    sound.addEventListener('click', () => {
      const on = sound.getAttribute('aria-pressed') !== 'true';
      sound.setAttribute('aria-pressed', String(on));
      if (on) context ??= new AudioContext();
    });
    document.addEventListener('click', (event) => {
      if (!context || sound.getAttribute('aria-pressed') !== 'true') return;
      if (!(event.target instanceof Element && event.target.closest('button, a, summary'))) return;
      if (context.state === 'suspended') void context.resume();
      const note = context.createOscillator();
      const volume = context.createGain();
      const now = context.currentTime;
      note.type = 'triangle';
      note.frequency.value = 523.25;
      note.frequency.setValueAtTime(784, now + .06);
      volume.gain.setValueAtTime(.08, now);
      volume.gain.exponentialRampToValueAtTime(.0001, now + .22);
      note.connect(volume).connect(context.destination);
      note.start();
      note.stop(now + .22);
    });
  } else if (sound) {
    sound.hidden = true;
  }
}

export function setupStories() {
  setupReader('story');
  setupReader('build');
}

function setupReader(kind: 'story' | 'build') {
  const choices = [...document.querySelectorAll<HTMLButtonElement>(`[data-${kind}]`)];
  const symbols = document.querySelectorAll<HTMLElement>('[data-symbol]');
  if (!choices.length) return;
  const ids = choices.map(choice => choice.dataset[kind]!);
  const stories = ids.map(id => document.getElementById(id)!.closest('article')!);
  let current = 0;
  function show(index: number) {
    current = (index + choices.length) % choices.length;
    if (kind === 'story') {
      for (const symbol of symbols) symbol.hidden = symbol.dataset.symbol !== ids[current];
    }
    choices.forEach((choice, i) => {
      choice.setAttribute('aria-pressed', String(i === current));
      stories[i].hidden = i !== current;
    });
  }

  function select(index: number) {
    show(index);
    history.replaceState(history.state, '', '#' + ids[current]);
  }
  choices.forEach((choice, i) => {
    choice.addEventListener('click', () => select(i));
    choice.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      select(i + (event.key === 'ArrowLeft' ? -1 : 1));
      choices[current].focus();
    });
  });
  if (kind === 'story') {
    document.querySelector('[data-next]')?.addEventListener('click', () => select(current + 1));
  }

  const followLink = () => {
    const index = ids.indexOf(location.hash.slice(1));
    if (index >= 0) show(index);
  };
  show(0);
  followLink();
  window.addEventListener('hashchange', followLink);
}
