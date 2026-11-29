import { ON_OFF } from '../kit.js';

const motion = new WeakMap<HTMLElement, Animation>();

export function stopSwitchMotion(control: HTMLElement) {
  motion.get(control)?.cancel();
  motion.delete(control);
}

export function setSwitchChecked(control: HTMLElement, checked: boolean, animate: boolean) {
  const switching = control.getAttribute('aria-checked') !== String(checked);
  const thumb = control.querySelector<HTMLElement>('[data-switch-thumb]')!;
  const start = animate && switching ? getComputedStyle(thumb).transform : undefined;
  stopSwitchMotion(control);
  if (!switching) return;

  control.setAttribute('aria-checked', String(checked));
  control.querySelector<HTMLElement>('[data-switch-value]')!.textContent = checked ? ON_OFF.on : ON_OFF.off;
  if (start !== undefined) {
    motion.set(control, thumb.animate(
      [{ transform: start }, { transform: checked ? 'translateX(24px)' : 'none' }],
      { duration: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    ));
  }
}
