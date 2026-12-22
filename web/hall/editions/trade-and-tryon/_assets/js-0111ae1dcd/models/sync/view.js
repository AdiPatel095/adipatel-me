import { appendModelLog, isControlDisabled, motionPreference, setControlDisabled, setLamp, showModelLamp, } from '../../kit.js';
import { energize, flip, ROW_TRAVEL_MS, rowTravelDelay, stopTravel } from '../motion.js';
import { setSwitchChecked, stopSwitchMotion } from '../switch.js';
import { SYNC } from './copy.js';
import { applyEvent, DEVICES, EVENT_CAP, initial, reduce } from './rules.js';
const routeTime = 160;
const foldRowTime = 120;
const badgeTime = 2000;
function logWindow(figure, column) {
    const element = figure.querySelector(`[data-sync-column="${column}"]`);
    const body = element.querySelector('[data-window-body]');
    const rows = new Map([...body.querySelectorAll('[data-sync-row]')].map((row) => [Number(row.dataset.syncRow), row]));
    return { element, body, rows, count: element.querySelector('[data-window-count]'), template: body.firstElementChild };
}
function addRow(view, event) {
    const row = view.template.cloneNode(true);
    row.dataset.syncRow = String(event.time);
    row.dataset.origin = event.device;
    row.dataset.type = event.type;
    row.removeAttribute('data-streak');
    row.querySelector('[data-sync-time]').textContent = SYNC.labels.time(event.time);
    row.querySelector('[data-sync-type]').textContent = event.type;
    row.querySelector('[data-sync-origin]').textContent = SYNC.labels.devices[event.device];
    if (event.sequence !== undefined)
        row.querySelector('[data-sync-sequence]').textContent = String(event.sequence);
    view.rows.set(event.time, row);
    view.body.append(row);
    return row;
}
function renderWindow(view, events, syncedTimes, sorted) {
    const current = new Set(events.map(({ time }) => time));
    for (const [time, row] of view.rows) {
        if (current.has(time))
            continue;
        row.remove();
        view.rows.delete(time);
    }
    const arrivals = [];
    const rows = events.map((event) => {
        let row = view.rows.get(event.time);
        if (!row) {
            row = addRow(view, event);
            arrivals.push(row.firstElementChild);
        }
        setLamp(row.querySelector('.lamp'), syncedTimes.has(event.time) ? 'on' : 'off');
        return row;
    });
    if (sorted && rows.some((row, index) => row !== view.body.children[index]))
        view.body.append(...rows);
    view.count.textContent = String(rows.length);
    return arrivals;
}
function markStreak(view, events) {
    const lastMiss = events.findLastIndex(({ type }) => type === 'miss');
    events.forEach(({ time }, index) => view.rows.get(time)?.toggleAttribute('data-streak', index > lastMiss));
}
export function mount(figure, env) {
    const reset = figure.querySelector('[data-model-reset]');
    const log = figure.querySelector('[data-model-log]');
    const fullReason = figure.querySelector('[data-sync-full-reason]').id;
    const server = logWindow(figure, 'server');
    const devices = DEVICES.map((device) => {
        const view = logWindow(figure, device);
        const route = figure.querySelector(`[data-sync-route="${device}"]`);
        return {
            device, view, route,
            path: route.querySelector('[data-sync-path]'),
            switch: view.element.querySelector('[data-sync-online]'),
            badge: view.element.querySelector('[data-sync-badge]'),
            buttons: [...view.element.querySelectorAll('[data-sync-event]')],
            streaks: [...figure.querySelectorAll(`[data-readout="${device}"] [data-readout-value]`)],
            badgeTimer: undefined,
            highlighted: undefined,
        };
    });
    const windows = [server, ...devices.map(({ view }) => view)];
    let state = initial();
    let phaseTimer;
    let inFlight = false;
    const canAnimate = () => !env.reducedMotion && typeof figure.animate === 'function';
    function showStreak(device, streak) {
        for (const readout of device.streaks)
            readout.textContent = String(streak);
    }
    function renderControls(previous, resetting = false, animate = false) {
        for (const device of devices) {
            const { online } = state.devices[device.device];
            if (resetting || previous?.devices[device.device].online !== online) {
                setSwitchChecked(device.switch, online, animate);
            }
            device.route.toggleAttribute('data-offline', !online);
            setControlDisabled(device.switch, null);
            for (const button of device.buttons)
                setControlDisabled(button, state.clock >= EVENT_CAP ? fullReason : null);
        }
        setControlDisabled(reset, null);
    }
    function renderLogs(sorted) {
        const syncedTimes = new Set(state.server.map(({ time }) => time));
        return [
            ...renderWindow(server, state.server, syncedTimes, sorted),
            ...devices.flatMap(({ device, view }) => renderWindow(view, state.devices[device].log, syncedTimes, sorted)),
        ];
    }
    function renderFinal() {
        renderLogs(true);
        for (const device of devices) {
            const { log, streak } = state.devices[device.device];
            showStreak(device, streak);
            markStreak(device.view, log);
        }
    }
    function clearBadges(resetAll) {
        for (const device of devices) {
            if (!resetAll && device.badgeTimer !== undefined)
                continue;
            window.clearTimeout(device.badgeTimer);
            device.badgeTimer = undefined;
            device.badge.hidden = true;
        }
    }
    function showReplays(timed) {
        for (const device of devices) {
            if (!state.replayed.includes(device.device))
                continue;
            window.clearTimeout(device.badgeTimer);
            device.badge.hidden = false;
            device.badgeTimer = timed ? window.setTimeout(() => {
                device.badge.hidden = true;
                device.badgeTimer = undefined;
            }, badgeTime) : undefined;
        }
    }
    function stopSequence() {
        window.clearTimeout(phaseTimer);
        if (inFlight) {
            for (const { rows } of windows)
                stopTravel([...rows.values()].flatMap((row) => [row, row.firstElementChild]));
        }
        for (const device of devices) {
            device.highlighted?.removeAttribute('data-sync-fold');
            device.highlighted = undefined;
            energize(device.path, false, false);
        }
        inFlight = false;
    }
    function finishSequence(timed) {
        stopSequence();
        renderFinal();
        showReplays(timed);
    }
    function animateSync(outcome) {
        inFlight = true;
        const folds = devices.map(({ device }) => outcome.syncs[device]?.foldRows ?? []);
        const foldLength = Math.max(...folds.map((rows) => rows.length));
        function sweep(index) {
            if (index === foldLength) {
                finishSequence(true);
                return;
            }
            devices.forEach((device, deviceIndex) => {
                device.highlighted?.removeAttribute('data-sync-fold');
                const folded = folds[deviceIndex][index];
                device.highlighted = folded ? device.view.rows.get(folded.time) : undefined;
                if (folded) {
                    device.highlighted?.setAttribute('data-sync-fold', '');
                    showStreak(device, folded.streak);
                }
            });
            phaseTimer = window.setTimeout(() => sweep(index + 1), foldRowTime);
        }
        phaseTimer = window.setTimeout(() => {
            const arrivals = renderLogs(false);
            for (const row of arrivals)
                row.setAttribute('data-sync-arriving', '');
            flip(arrivals, () => arrivals.forEach((row) => row.removeAttribute('data-sync-arriving')), true);
            if (state.replayed.length) {
                phaseTimer = window.setTimeout(() => {
                    const rows = devices.flatMap(({ device, view }) => state.replayed.includes(device) ? [...view.rows.values()] : []);
                    flip(rows, () => renderLogs(true), true, false);
                    phaseTimer = window.setTimeout(() => sweep(0), ROW_TRAVEL_MS);
                }, ROW_TRAVEL_MS);
            }
            else {
                phaseTimer = window.setTimeout(() => sweep(0), ROW_TRAVEL_MS + rowTravelDelay(Math.max(0, arrivals.length - 1)));
            }
        }, routeTime);
    }
    function apply(action) {
        const previous = state;
        const outcome = reduce(previous, action);
        if (outcome.state === previous)
            return;
        const resetting = action.type === 'reset';
        const animate = !resetting && canAnimate();
        if (inFlight && !resetting)
            finishSequence(animate);
        else
            stopSequence();
        clearBadges(resetting);
        state = outcome.state;
        renderControls(previous, resetting, animate);
        const activeRoutes = devices.filter(({ device }) => {
            const exchange = outcome.syncs[device];
            return exchange && (exchange.pushed || exchange.pulled);
        });
        for (const { path } of activeRoutes)
            energize(path, true, animate);
        if (animate && activeRoutes.length) {
            if (action.type === 'event') {
                const device = devices.find(({ device }) => device === action.device);
                const event = state.devices[action.device].log.at(-1);
                const row = addRow(device.view, event);
                setLamp(row.querySelector('.lamp'), 'off');
                device.view.count.textContent = String(device.view.rows.size);
                showStreak(device, applyEvent(previous.devices[action.device].streak, action.event));
                markStreak(device.view, [...previous.devices[action.device].log, event]);
            }
            animateSync(outcome);
        }
        else {
            renderFinal();
            showReplays(false);
        }
        for (const line of outcome.log)
            appendModelLog(log, line);
        for (const lamp of outcome.lamps)
            showModelLamp(figure, lamp, SYNC.statements[lamp - 1], env);
    }
    for (const device of devices) {
        device.switch.addEventListener('click', () => {
            if (!isControlDisabled(device.switch)) {
                apply({ type: 'setOnline', device: device.device, online: !state.devices[device.device].online });
            }
        });
        for (const button of device.buttons)
            button.addEventListener('click', () => {
                if (!isControlDisabled(button)) {
                    apply({ type: 'event', device: device.device, event: button.dataset.syncEvent });
                }
            });
    }
    reset.addEventListener('click', () => {
        if (isControlDisabled(reset))
            return;
        apply({ type: 'reset' });
        reset.focus({ preventScroll: true });
    });
    motionPreference().addEventListener('change', ({ matches }) => {
        if (!matches)
            return;
        for (const device of devices) {
            stopSwitchMotion(device.switch);
            window.clearTimeout(device.badgeTimer);
            device.badgeTimer = undefined;
        }
        if (inFlight)
            finishSequence(false);
    });
    renderControls();
}
const moduleUrl = new URL(import.meta.url);
if (moduleUrl.searchParams.has('retry'))
    window.portfolioModelRetries?.get(moduleUrl.href)?.({ mount });
