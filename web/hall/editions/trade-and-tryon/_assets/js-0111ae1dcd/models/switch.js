import { ON_OFF } from '../kit.js';
const motion = new WeakMap();
export function stopSwitchMotion(control) {
    motion.get(control)?.cancel();
    motion.delete(control);
}
export function setSwitchChecked(control, checked, animate) {
    const switching = control.getAttribute('aria-checked') !== String(checked);
    const thumb = control.querySelector('[data-switch-thumb]');
    const start = animate && switching ? getComputedStyle(thumb).transform : undefined;
    stopSwitchMotion(control);
    if (!switching)
        return;
    control.setAttribute('aria-checked', String(checked));
    control.querySelector('[data-switch-value]').textContent = checked ? ON_OFF.on : ON_OFF.off;
    if (start !== undefined) {
        motion.set(control, thumb.animate([{ transform: start }, { transform: checked ? 'translateX(24px)' : 'none' }], { duration: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }));
    }
}
