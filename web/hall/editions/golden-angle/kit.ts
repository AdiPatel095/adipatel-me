// Small helpers the page and the models share. No look is decided here.

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)');

export const prefersStill = (): boolean => reduced().matches;
export function onStillChange(listener: () => void) { reduced().addEventListener('change', listener); }

export function must<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

export const all = <T extends Element>(root: ParentNode, selector: string): T[] => [...root.querySelectorAll<T>(selector)];

/** The ground colour an element stands on. */
export const groundOf = (element: Element): string => element.closest<HTMLElement>('[data-ground]')?.dataset.ground ?? 'rose';

export const grouped = (value: number): string => value.toLocaleString('en-US');

/** Calls back whenever the element enters or leaves the screen, or the tab is hidden or shown. */
export function watchVisible(element: Element, listener: (visible: boolean) => void) {
  let onScreen = false;
  const report = () => listener(onScreen && document.visibilityState === 'visible');
  new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    report();
  }, { rootMargin: '120px' }).observe(element);
  document.addEventListener('visibilitychange', report);
}

/** Calls back once, the first time enough of the element is on screen, or that near to it. */
export function whenSeen(element: Element, share: number, callback: () => void, near = '0px') {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    callback();
  }, { threshold: share, rootMargin: near });
  observer.observe(element);
}

/** A control that stays focusable while it is unavailable. */
export function setDisabled(control: HTMLElement, disabled: boolean) {
  if (disabled) control.setAttribute('aria-disabled', 'true');
  else control.removeAttribute('aria-disabled');
}
export const isDisabled = (control: HTMLElement): boolean => control.getAttribute('aria-disabled') === 'true';

export const COPY_FEEDBACK = {
  copied: 'Copied',
  failure: "Couldn't copy. The text is selected: press Ctrl+C or ⌘C.",
  durationMs: 1600,
} as const;

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies a value and reports what happened. A refused write falls through to selecting the text. */
export function createCopyAction(value: string, write: (value: string) => Promise<void> | undefined, show: (state: CopyState) => void) {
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
      // Refused: the visitor gets the selected text instead.
    }
    if (started !== attempt) return;
    show(state);
    if (state === 'copied') timer = setTimeout(clear, COPY_FEEDBACK.durationMs);
  }
  return { copy, clear };
}
