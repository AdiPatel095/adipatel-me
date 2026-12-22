import { appendModelLog, isControlDisabled, motionPreference, setControlDisabled, showModelLamp, } from '../../kit.js';
import { energize, flip, ROW_TRAVEL_MS, stopTravel } from '../motion.js';
import { setSwitchChecked, stopSwitchMotion } from '../switch.js';
import { RECONCILER } from './copy.js';
import { activeController, applyStep, CONTROLLERS, controllerDisplay, EPOCH_LIMIT, initial, MAX_DESIRED, reduce, REFUSAL_MS, stalledController, START_MS, stepSpacing, TAKEOVER_MS, workerDisplay, WORKERS, } from './rules.js';
const { labels, statements } = RECONCILER;
const slotFadeMs = 140;
export function mount(figure, env) {
    const add = figure.querySelector('[data-recon-add]');
    const remove = figure.querySelector('[data-recon-remove]');
    const stall = figure.querySelector('[data-recon-stall]');
    const stallLabel = stall.querySelector('[data-recon-stall-label]');
    const reset = figure.querySelector('[data-model-reset]');
    const count = figure.querySelector('[data-recon-count]');
    const desired = figure.querySelector('[data-readout="desired"] [data-readout-value]');
    const diagram = figure.querySelector('[data-recon-diagram]');
    const lock = diagram.querySelector('[data-recon-lock]');
    const waiting = diagram.querySelector('.recon__waiting');
    const waitingCount = waiting.querySelector('[data-readout-value]');
    const queue = waiting.querySelector('.recon__queue');
    const refusal = diagram.querySelector('[data-recon-refusal]');
    const log = figure.querySelector('[data-model-log]');
    const controllers = CONTROLLERS.map((name) => {
        const tile = diagram.querySelector(`[data-recon-controller="${name}"] .model-tile`);
        return {
            name, tile, label: tile.querySelector('[data-tile-state]'),
            feed: diagram.querySelector(`[data-recon-feed="${name}"]`),
        };
    });
    const workers = WORKERS.map((number) => {
        const group = diagram.querySelector(`[data-recon-worker="${number}"]`);
        const tile = group.querySelector('.model-tile');
        const slots = [...group.querySelectorAll('[data-recon-slot]')];
        return {
            number, tile, slots, label: tile.querySelector('[data-tile-state]'),
            hot: group.querySelector('[data-recon-hot]'),
            drop: group.querySelector('[data-recon-drop]'),
        };
    });
    const fills = workers.flatMap(({ slots }) => slots.map((slot) => slot.firstElementChild));
    let state = initial();
    let displayed = state;
    let stepTimer;
    let takeoverTimer;
    let refusalTimer;
    let dropTimer;
    let activeDrop;
    const canAnimate = () => !env.reducedMotion && typeof figure.animate === 'function';
    const reason = (id) => `${figure.id}-${id}`;
    function renderControllers(animate) {
        const active = activeController(state);
        const waking = state.phase === 'stalled';
        diagram.dataset.active = active ?? '';
        lock.textContent = labels.lock(state.lock);
        stall.toggleAttribute('data-wake', waking);
        stallLabel.textContent = waking ? labels.wake(stalledController(state)) : labels.stall(state.lock);
        const unavailable = state.phase === 'stalling' ? reason('stalling')
            : !waking && state.epoch === EPOCH_LIMIT ? reason('epoch-limit') : null;
        setControlDisabled(stall, unavailable);
        for (const { name, tile, label, feed } of controllers) {
            const { status, text } = controllerDisplay(state, name);
            tile.dataset.state = status;
            label.textContent = text;
            energize(feed, name === active, animate);
        }
    }
    function renderWorker(worker, animateSwitch = false) {
        const current = displayed.workers[worker.number];
        const { status, text } = workerDisplay(current);
        worker.tile.dataset.state = status;
        worker.label.textContent = text;
        if (worker.hot.getAttribute('aria-checked') !== String(current.hot)) {
            setSwitchChecked(worker.hot, current.hot, animateSwitch);
        }
        setControlDisabled(worker.hot, current.status === 'running' ? null : reason(current.status));
        worker.slots.forEach((slot, index) => slot.toggleAttribute('data-occupied', index < current.sessions));
    }
    function renderWaiting() {
        waiting.hidden = displayed.waiting === 0;
        waitingCount.textContent = String(displayed.waiting);
        queue.replaceChildren(...Array.from({ length: displayed.waiting }, () => document.createElement('i')));
    }
    function renderRefusal() {
        refusal.hidden = state.refused === null;
        if (state.refused)
            diagram.dataset.refused = state.refused;
        else
            delete diagram.dataset.refused;
    }
    function render(animate) {
        count.textContent = desired.textContent = String(state.desired);
        setControlDisabled(remove, state.desired === 0 ? count.id : null);
        setControlDisabled(add, state.desired === MAX_DESIRED ? count.id : null);
        renderControllers(animate);
        workers.forEach((worker) => renderWorker(worker, animate));
        renderWaiting();
        renderRefusal();
    }
    function clearDrop() {
        window.clearTimeout(dropTimer);
        if (activeDrop)
            energize(activeDrop, false, false);
        activeDrop = undefined;
    }
    function clearPass() {
        window.clearTimeout(stepTimer);
        clearDrop();
        stopTravel(fills);
        for (const fill of fills)
            fill.getAnimations?.().forEach((animation) => animation.cancel());
    }
    function expireRefusal() {
        window.clearTimeout(refusalTimer);
        refusalTimer = undefined;
        state = reduce(state, { type: 'refusalExpired' }).state;
        renderRefusal();
    }
    function animateSlot(step) {
        const worker = workers[step.worker - 1];
        const placing = step.type === 'place';
        const index = displayed.workers[step.worker].sessions - (placing ? 1 : 0);
        const fill = worker.slots[index].firstElementChild;
        clearDrop();
        activeDrop = worker.drop;
        const delay = energize(worker.drop, true, true);
        dropTimer = window.setTimeout(clearDrop, delay + (placing ? ROW_TRAVEL_MS : slotFadeMs));
        if (placing)
            fill.setAttribute('data-arriving', '');
        flip([fill], () => {
            fill.removeAttribute('data-arriving');
            renderWorker(worker, true);
        }, placing, false, delay);
        fill.animate([{ opacity: placing ? 0 : 1 }, { opacity: placing ? 1 : 0 }], {
            duration: slotFadeMs, delay, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        });
    }
    function play(steps) {
        const gap = stepSpacing(steps);
        let at = performance.now();
        function schedule(delay, callback) {
            at += delay;
            stepTimer = window.setTimeout(callback, Math.max(0, Math.ceil(at - performance.now())));
        }
        function advance(index) {
            const step = steps[index];
            displayed = applyStep(displayed, step);
            if (step.type === 'start') {
                const worker = workers[step.worker - 1];
                clearDrop();
                renderWorker(worker);
                schedule(START_MS, () => {
                    displayed = reduce(displayed, { type: 'workerStarted', worker: step.worker }).state;
                    advance(index + 1);
                });
                return;
            }
            if (step.type === 'place' || step.type === 'stop')
                animateSlot(step);
            else
                renderWaiting();
            if (index + 1 === steps.length) {
                displayed = state;
                renderWaiting();
            }
            else {
                schedule(gap, () => advance(index + 1));
            }
        }
        advance(0);
    }
    function dispatch(action) {
        const animate = action.type !== 'reset' && canAnimate();
        if (action.type !== 'takeover' && refusalTimer === undefined && state.refused)
            expireRefusal();
        const previous = state;
        let outcome = reduce(previous, action);
        if (outcome.state === previous)
            return;
        clearPass();
        if (action.type === 'reset' || action.type === 'takeover')
            window.clearTimeout(takeoverTimer);
        if (action.type === 'reset' || action.type === 'wake') {
            window.clearTimeout(refusalTimer);
            refusalTimer = undefined;
        }
        if (action.type === 'reset')
            workers.forEach(({ hot }) => stopSwitchMotion(hot));
        if (action.type === 'stall') {
            if (animate)
                takeoverTimer = window.setTimeout(() => dispatch({ type: 'takeover' }), TAKEOVER_MS);
            else
                outcome = reduce(outcome.state, { type: 'takeover' });
        }
        state = outcome.state;
        displayed = state;
        if (animate && outcome.steps.length) {
            const start = { ...previous.workers };
            if (action.type === 'setHot')
                start[action.worker] = { ...start[action.worker], hot: action.hot };
            displayed = { ...state, workers: start, waiting: previous.waiting };
        }
        render(animate);
        if (animate && outcome.steps.length) {
            play(outcome.steps);
        }
        else {
            const changed = outcome.steps.findLast(({ type }) => type === 'place' || type === 'stop');
            if (changed) {
                activeDrop = workers[changed.worker - 1].drop;
                energize(activeDrop, true, false);
            }
        }
        if (action.type === 'wake' && animate)
            refusalTimer = window.setTimeout(expireRefusal, REFUSAL_MS);
        for (const line of outcome.log)
            appendModelLog(log, line);
        for (const lamp of outcome.lamps)
            showModelLamp(figure, lamp, statements[lamp - 1], env);
    }
    for (const [button, change] of [[remove, -1], [add, 1]]) {
        button.addEventListener('click', () => {
            if (!isControlDisabled(button))
                dispatch({ type: 'setDesired', desired: state.desired + change });
        });
    }
    for (const { hot, number } of workers) {
        hot.addEventListener('click', () => {
            if (!isControlDisabled(hot))
                dispatch({ type: 'setHot', worker: number, hot: !state.workers[number].hot });
        });
    }
    stall.addEventListener('click', () => {
        if (!isControlDisabled(stall))
            dispatch({ type: state.phase === 'stalled' ? 'wake' : 'stall' });
    });
    reset.addEventListener('click', () => {
        if (isControlDisabled(reset))
            return;
        dispatch({ type: 'reset' });
        reset.focus({ preventScroll: true });
    });
    motionPreference().addEventListener('change', ({ matches }) => {
        if (!matches)
            return;
        window.clearTimeout(refusalTimer);
        refusalTimer = undefined;
        workers.forEach(({ hot }) => stopSwitchMotion(hot));
        if (state.phase === 'stalling') {
            dispatch({ type: 'takeover' });
        }
        else {
            clearPass();
            displayed = state;
            render(false);
        }
    });
    setControlDisabled(reset, null);
    render(false);
}
const moduleUrl = new URL(import.meta.url);
if (moduleUrl.searchParams.has('retry'))
    window.portfolioModelRetries?.get(moduleUrl.href)?.({ mount });
