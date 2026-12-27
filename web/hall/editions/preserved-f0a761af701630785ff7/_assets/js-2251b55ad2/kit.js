export const COPY_FEEDBACK = {
    label: 'Copy',
    copied: 'Copied',
    failure: "Couldn't copy. The text is selected: press Ctrl+C or ⌘C.",
    durationMs: 1600,
};
export const ON_OFF = { on: 'On', off: 'Off' };
export const RESET_LOG = 'Reset.';
export function shownStatement(statement) {
    return `Shown: ${statement}`;
}
export function announce(region, text) {
    if (region)
        region.textContent = text;
}
export function shownAnnouncer(region) {
    const pending = [];
    return (statement) => {
        pending.push(shownStatement(statement));
        if (pending.length === 1) {
            queueMicrotask(() => announce(region, pending.splice(0).join(' ')));
        }
    };
}
export function isControlDisabled(control) {
    return control.getAttribute('aria-disabled') === 'true';
}
export function setControlDisabled(control, reasonId) {
    if (reasonId) {
        control.setAttribute('aria-disabled', 'true');
        control.setAttribute('aria-describedby', reasonId);
    }
    else if (isControlDisabled(control)) {
        control.removeAttribute('aria-disabled');
        control.removeAttribute('aria-describedby');
    }
}
export function motionPreference() {
    return matchMedia('(prefers-reduced-motion: reduce)');
}
export function onMotionStop(stop) {
    motionPreference().addEventListener('change', ({ matches }) => { if (matches)
        stop(); });
    document.addEventListener('motionchange', () => {
        if (document.documentElement.hasAttribute('data-paused'))
            stop();
    });
}
export function modelEnvironment(figure) {
    const region = figure.parentElement?.querySelector('[data-model-announcement]') ?? null;
    const motion = motionPreference();
    return {
        get reducedMotion() { return motion.matches || document.documentElement.hasAttribute('data-paused'); },
        announceShown: shownAnnouncer(region),
    };
}
export function setLamp(lamp, state) {
    if (lamp && lamp.dataset.state !== state)
        lamp.dataset.state = state;
}
export function showModelLamp(figure, number, statement, env) {
    const lamp = figure.parentElement?.querySelector(`[data-model-lamp="${number}"] .lamp`);
    if (!lamp || lamp.dataset.state === 'shown')
        return;
    setLamp(lamp, 'shown');
    env.announceShown(statement);
}
export function appendModelLog(log, text) {
    const line = document.createElement('div');
    line.setAttribute('data-log-line', '');
    line.textContent = text;
    if (log.childElementCount === 3)
        log.firstElementChild?.remove();
    log.append(line);
}
export function createCopyAction(value, write, show) {
    let attempt = 0;
    let timer;
    function clear() {
        attempt += 1;
        clearTimeout(timer);
        show('idle');
    }
    async function copy() {
        clear();
        const started = attempt;
        let state = 'failed';
        try {
            const result = write(value);
            if (result) {
                await result;
                state = 'copied';
            }
        }
        catch {
        }
        if (started !== attempt)
            return;
        show(state);
        if (state === 'copied')
            timer = setTimeout(clear, COPY_FEEDBACK.durationMs);
    }
    return { copy, clear };
}
