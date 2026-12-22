// Shared client helpers and copy. Loaded with the boot module, and reused by the model views.

export const COPY_FEEDBACK = {
  label: 'Copy',
  copied: 'Copied',
  failure: "Couldn't copy. The text is selected: press Ctrl+C or ⌘C.",
  durationMs: 1600,
} as const;

export const ON_OFF = { on: 'On', off: 'Off' } as const;
export const RESET_LOG = 'Reset.';

export function shownStatement(statement: string) {
  return `Shown: ${statement}`;
}

// Announcements -------------------------------------------------------------------------------

export function announce(region: HTMLElement | null, text: string) {
  if (region) region.textContent = text;
}

export function shownAnnouncer(region: HTMLElement | null) {
  const pending: string[] = [];
  return (statement: string) => {
    pending.push(shownStatement(statement));
    if (pending.length === 1) {
      queueMicrotask(() => announce(region, pending.splice(0).join(' ')));
    }
  };
}

// Controls ------------------------------------------------------------------------------------

export function isControlDisabled(control: HTMLElement): boolean {
  return control.getAttribute('aria-disabled') === 'true';
}

export function setControlDisabled(control: HTMLElement, reasonId: string | null) {
  if (reasonId) {
    control.setAttribute('aria-disabled', 'true');
    control.setAttribute('aria-describedby', reasonId);
  } else if (isControlDisabled(control)) {
    control.removeAttribute('aria-disabled');
    control.removeAttribute('aria-describedby');
  }
}

// Model environment ---------------------------------------------------------------------------

export interface ModelEnvironment {
  reducedMotion: boolean;
  announceShown(text: string): void;
}

export interface ModelView {
  mount(figure: HTMLElement, env: ModelEnvironment): void;
}

// Model views requested with `?retry=n` resolve their loader through this map.
declare global {
  interface Window {
    portfolioModelRetries?: Map<string, (view: ModelView) => void>;
  }
}

export function motionPreference() {
  return matchMedia('(prefers-reduced-motion: reduce)');
}

export function onMotionStop(stop: () => void) {
  motionPreference().addEventListener('change', ({ matches }) => { if (matches) stop(); });
  document.addEventListener('motionchange', () => {
    if (document.documentElement.hasAttribute('data-paused')) stop();
  });
}

export function modelEnvironment(figure: HTMLElement): ModelEnvironment {
  const region = figure.parentElement?.querySelector<HTMLElement>('[data-model-announcement]') ?? null;
  const motion = motionPreference();
  return {
    get reducedMotion() { return motion.matches || document.documentElement.hasAttribute('data-paused'); },
    announceShown: shownAnnouncer(region),
  };
}

// Lamps and the model log ---------------------------------------------------------------------

type LampState = 'off' | 'on' | 'shown' | 'hold' | 'fault' | 'highlight';

export function setLamp(lamp: HTMLElement | null, state: LampState) {
  if (lamp && lamp.dataset.state !== state) lamp.dataset.state = state;
}

export function showModelLamp(figure: HTMLElement, number: 1 | 2 | 3, statement: string, env: ModelEnvironment) {
  const lamp = figure.parentElement?.querySelector<HTMLElement>(`[data-model-lamp="${number}"] .lamp`);
  if (!lamp || lamp.dataset.state === 'shown') return;
  setLamp(lamp, 'shown');
  env.announceShown(statement);
}

export function appendModelLog(log: HTMLElement, text: string) {
  const line = document.createElement('div');
  line.setAttribute('data-log-line', '');
  line.textContent = text;
  if (log.childElementCount === 3) log.firstElementChild?.remove();
  log.append(line);
}

// Clipboard -----------------------------------------------------------------------------------

type CopyState = 'idle' | 'copied' | 'failed';
type ClipboardWrite = (value: string) => Promise<void> | undefined;

export function createCopyAction(value: string, write: ClipboardWrite, show: (state: CopyState) => void) {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    attempt += 1;
    clearTimeout(timer);
    show('idle');
  }

  async function copy() {
    clear();
    const started = attempt;
    let state: CopyState = 'failed';
    try {
      const result = write(value);
      if (result) {
        await result;
        state = 'copied';
      }
    } catch {
      // A refused write falls through to text selection.
    }
    if (started !== attempt) return;
    show(state);
    if (state === 'copied') timer = setTimeout(clear, COPY_FEEDBACK.durationMs);
  }

  return { copy, clear };
}
