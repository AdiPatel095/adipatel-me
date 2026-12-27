import { appendModelLog, isControlDisabled, onMotionStop, setControlDisabled, showModelLamp, } from '../../kit.js';
import { setSwitchChecked, stopSwitchMotion } from '../switch.js';
import { RECONCILER } from './copy.js';
import { activeController, applyStep, CONTROLLERS, controllerDisplay, EPOCH_LIMIT, initial, MAX_DESIRED, reduce, REFUSAL_MS, runningSessions, stalledController, START_MS, stepSpacing, TAKEOVER_MS, workerDisplay, WORKERS, } from './rules.js';
const { labels, statements } = RECONCILER;
const normalTarget = initial().desired;
const surgeTarget = normalTarget * 2;
function pulse(path, reverse = false) {
    const length = path.getTotalLength();
    path.getAnimations().forEach((animation) => animation.cancel());
    path.animate([
        { strokeDashoffset: '30', strokeDasharray: '30 ' + length, stroke: 'white', opacity: 0 },
        { opacity: 1, offset: .18 },
        { opacity: 1, offset: .82 },
        { strokeDashoffset: String(-length), strokeDasharray: '30 ' + length, stroke: 'white', opacity: 0 },
    ], { duration: 280, direction: reverse ? 'reverse' : 'normal', easing: 'ease-out' });
}
export function mount(figure, env) {
    const add = figure.querySelector('[data-recon-add]');
    const remove = figure.querySelector('[data-recon-remove]');
    const stall = figure.querySelector('[data-recon-stall]');
    const stallLabel = stall.querySelector('[data-recon-stall-label]');
    const reset = figure.querySelector('[data-model-reset]');
    const count = figure.querySelector('[data-recon-count]');
    const task = figure.querySelector('.lead');
    const surge = figure.querySelector('[data-recon-surge]');
    const running = figure.querySelector('[data-recon-running]');
    const diagram = figure.querySelector('[data-recon-diagram]');
    const lock = diagram.querySelector('[data-recon-lock]');
    const waiting = diagram.querySelector('.recon__waiting');
    const waitingCount = waiting.querySelector('[data-readout-value]');
    const refusal = diagram.querySelector('[data-recon-refusal]');
    const log = figure.querySelector('[data-model-log]');
    const fleet = diagram.querySelector('.fleet');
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
        const rack = fleet.querySelector(`[data-rack="${number}"]`);
        const slots = [...rack.querySelectorAll('[data-recon-slot]')];
        return {
            number, tile, slots, rack, label: tile.querySelector('[data-tile-state]'),
            hot: group.querySelector('[data-recon-hot]'),
            drop: fleet.querySelector(`[data-recon-drop="${number}"]`),
        };
    });
    let state = initial();
    let displayed = state;
    let pendingLog = [];
    let stepTimer;
    let takeoverTimer;
    let refusalTimer;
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
            const takingOver = name === active && !feed.hasAttribute('data-energized');
            feed.toggleAttribute('data-energized', name === active);
            if (takingOver && animate)
                pulse(feed);
        }
    }
    function renderWorker(worker, animateSwitch = false) {
        const current = displayed.workers[worker.number];
        const { status, text } = workerDisplay(current);
        worker.tile.dataset.state = worker.rack.dataset.state = status;
        worker.drop.toggleAttribute('data-energized', status === 'running');
        worker.label.textContent = text;
        if (worker.hot.getAttribute('aria-checked') !== String(current.hot)) {
            setSwitchChecked(worker.hot, current.hot, animateSwitch);
        }
        setControlDisabled(worker.hot, current.status === 'running' ? null : reason(current.status));
        worker.slots.forEach((slot, index) => slot.toggleAttribute('data-occupied', index < current.sessions));
    }
    function renderProgress() {
        const active = runningSessions(displayed);
        const remaining = state.desired - active;
        const queued = Math.min(displayed.waiting, Math.max(0, remaining));
        running.textContent = String(active);
        const starting = WORKERS.find((id) => displayed.workers[id].status === 'starting');
        const hot = WORKERS.find((id) => displayed.workers[id].hot);
        if (state.phase === 'stalling')
            task.textContent = 'Waiting for the backup controller.';
        else if (starting)
            task.textContent = `Starting worker ${starting} to take the extra sessions.`;
        else if (remaining > state.waiting)
            task.textContent = 'Placing new sessions on the workers…';
        else if (remaining < 0)
            task.textContent = 'Releasing extra sessions…';
        else if (state.refused)
            task.textContent = 'The worker rejected the old command.';
        else if (state.phase === 'stalled')
            task.textContent = `Controller ${state.lock} took over. Wake ${stalledController(state)} to test it.`;
        else if (queued)
            task.textContent = 'Cool a worker to let waiting sessions start.';
        else if (hot)
            task.textContent = `Worker ${hot} is hot. Try adding a session.`;
        else if (state.desired >= surgeTarget)
            task.textContent = 'End the surge to release the extra capacity.';
        else if (state.desired !== normalTarget)
            task.textContent = 'Tap a running worker to simulate high load.';
        else
            task.textContent = RECONCILER.task;
        waiting.hidden = queued === 0;
        waitingCount.textContent = String(queued);
    }
    function renderRefusal() {
        refusal.hidden = state.refused === null;
        if (state.refused)
            diagram.dataset.refused = state.refused;
        else
            delete diagram.dataset.refused;
    }
    function render(animate) {
        count.textContent = String(state.desired);
        surge.querySelector('span').textContent = state.desired >= surgeTarget ? labels.endSurge : labels.surge;
        setControlDisabled(remove, state.desired === 0 ? count.id : null);
        setControlDisabled(add, state.desired === MAX_DESIRED ? count.id : null);
        renderControllers(animate);
        workers.forEach((worker) => renderWorker(worker, animate));
        renderProgress();
        renderRefusal();
    }
    function clearPass() {
        window.clearTimeout(stepTimer);
        for (const animation of fleet.getAnimations?.({ subtree: true }) ?? []) {
            if (animation.effect?.getTiming().iterations !== Infinity)
                animation.cancel();
        }
    }
    function finishLog() {
        for (const line of pendingLog)
            appendModelLog(log, line);
        pendingLog = [];
    }
    function expireRefusal() {
        window.clearTimeout(refusalTimer);
        refusalTimer = undefined;
        state = reduce(state, { type: 'refusalExpired' }).state;
        renderRefusal();
        renderProgress();
    }
    function animateSlot(step) {
        const worker = workers[step.worker - 1];
        const placing = step.type === 'place';
        const index = displayed.workers[step.worker].sessions - (placing ? 1 : 0);
        renderWorker(worker);
        pulse(worker.drop, !placing);
        worker.slots[index].querySelector('.session').animate([{ opacity: placing ? 0 : 1 }, { opacity: placing ? 1 : 0 }], { duration: 160, delay: placing ? 120 : 0, fill: 'backwards' });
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
                renderWorker(worker);
                renderProgress();
                pulse(worker.drop);
                schedule(START_MS, () => {
                    displayed = reduce(displayed, { type: 'workerStarted', worker: step.worker }).state;
                    advance(index + 1);
                });
                return;
            }
            if (step.type === 'place' || step.type === 'stop')
                animateSlot(step);
            if (index + 1 === steps.length) {
                displayed = state;
                finishLog();
            }
            else
                schedule(gap, () => advance(index + 1));
            renderProgress();
        }
        advance(0);
    }
    function dispatch(action) {
        const animate = action.type !== 'reset' && canAnimate();
        if (state.refused)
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
        pendingLog = outcome.log;
        displayed = state;
        if (animate && outcome.steps.length) {
            const start = { ...previous.workers };
            if (action.type === 'setHot')
                start[action.worker] = { ...start[action.worker], hot: action.hot };
            displayed = { ...state, workers: start, waiting: previous.waiting };
        }
        render(animate);
        if (animate && outcome.steps.length) {
            const controller = controllers.find(({ name }) => name === activeController(state));
            if (controller)
                pulse(controller.feed);
            if (outcome.steps.length > 1) {
                appendModelLog(log, `Changing from ${runningSessions(previous)} to ${state.desired} sessions.`);
            }
            play(outcome.steps);
        }
        else
            finishLog();
        if (action.type === 'wake' && animate)
            refusalTimer = window.setTimeout(expireRefusal, REFUSAL_MS);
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
    surge.addEventListener('click', () => {
        if (isControlDisabled(surge))
            return;
        dispatch({ type: 'setDesired', desired: state.desired >= surgeTarget ? normalTarget : surgeTarget });
    });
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
    onMotionStop(() => {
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
            finishLog();
        }
    });
    setControlDisabled(surge, null);
    setControlDisabled(reset, null);
    render(false);
}
const moduleUrl = new URL(import.meta.url);
if (moduleUrl.searchParams.has('retry'))
    window.portfolioModelRetries?.get(moduleUrl.href)?.({ mount });
