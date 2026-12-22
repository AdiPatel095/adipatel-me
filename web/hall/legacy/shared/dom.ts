// Small non-visual helpers the lab's designs share. Nothing here sets a look.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = (): boolean => reduced.matches;

export function onMotionChange(listener: () => void): void {
  reduced.addEventListener('change', listener);
}

/** Marks the page as scripted, so stylesheets can tell a working page from a resting one. */
export function markScripted(): void {
  const root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');
}

/** A control that stays focusable while it is unavailable, and says why. */
export function setDisabled(control: HTMLElement, reasonId: string | null): void {
  if (reasonId) {
    control.setAttribute('aria-disabled', 'true');
    control.setAttribute('aria-describedby', reasonId);
  } else {
    control.removeAttribute('aria-disabled');
    control.removeAttribute('aria-describedby');
  }
}

export const isDisabled = (control: HTMLElement): boolean => control.getAttribute('aria-disabled') === 'true';

/** Calls back whenever the element enters or leaves the screen, or the tab is hidden or shown. */
export function watchVisible(element: Element, listener: (visible: boolean) => void): () => void {
  let onScreen = false;
  const report = () => listener(onScreen && document.visibilityState === 'visible');
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    report();
  }, { rootMargin: '120px' });
  observer.observe(element);
  document.addEventListener('visibilitychange', report);
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', report);
  };
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, attributes: Record<string, string> = {}, text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  return node;
}

export function must<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The site's clipboard wording. */
export const COPY_WORDS = {
  copied: 'Copied',
  failure: "Couldn't copy. The text is selected: press Ctrl+C or ⌘C.",
} as const;

/**
 * Wires every `[data-copy-button]`: it copies its `data-copy-value`, says so in the `[data-copy-status]`
 * beside it, and carries `data-copied` for 1.6 s so a design can show it its own way.
 */
export function setupCopy(root: ParentNode = document): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-copy-button]')) {
    const status = button.parentElement?.querySelector<HTMLElement>('[data-copy-status]') ?? null;
    const label = button.textContent ?? '';
    let timer = 0;
    button.hidden = false;
    button.addEventListener('click', async () => {
      const value = button.dataset.copyValue ?? '';
      let copied = false;
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        const target = button.parentElement?.querySelector('[data-copy-text]');
        if (target) getSelection()?.selectAllChildren(target);
      }
      window.clearTimeout(timer);
      button.toggleAttribute('data-copied', copied);
      button.textContent = copied ? COPY_WORDS.copied : label;
      if (status) status.textContent = copied ? (status.dataset.copyDone ?? COPY_WORDS.copied) : COPY_WORDS.failure;
      timer = window.setTimeout(() => {
        button.removeAttribute('data-copied');
        button.textContent = label;
        if (status) status.textContent = '';
      }, copied ? 1600 : 6000);
    });
  }
}
