import {
  appendModelLog, isControlDisabled, motionPreference, setControlDisabled, setLamp, showModelLamp,
  type ModelEnvironment,
} from '../../kit.js';
import { energize, flip, ROW_TRAVEL_MS, rowTravelDelay, stopTravel } from '../motion.js';
import { setSwitchChecked, stopSwitchMotion } from '../switch.js';
import { SYNC, type SyncDevice, type SyncEventType } from './copy.js';
import { applyEvent, DEVICES, EVENT_CAP, initial, reduce, type Action, type Event, type State } from './rules.js';

const routeTime = 160; // All responsive route lengths are within M2's minimum duration.
const foldRowTime = 120;
const badgeTime = 2000;

function logWindow(figure: HTMLElement, column: SyncDevice | 'server') {
  const element = figure.querySelector<HTMLElement>(`[data-sync-column="${column}"]`)!;
  const body = element.querySelector<HTMLElement>('[data-window-body]')!;
  const rows = new Map([...body.querySelectorAll<HTMLElement>('[data-sync-row]')].map((row) => [Number(row.dataset.syncRow), row]));
  return { element, body, rows, count: element.querySelector<HTMLElement>('[data-window-count]')!, template: body.firstElementChild! };
}

type LogWindow = ReturnType<typeof logWindow>;

function addRow(view: LogWindow, event: Event & { sequence?: number }) {
  const row = view.template.cloneNode(true) as HTMLElement;
  row.dataset.syncRow = String(event.time);
  row.dataset.origin = event.device;
  row.querySelector('[data-sync-time]')!.textContent = SYNC.labels.time(event.time);
  row.querySelector('[data-sync-type]')!.textContent = event.type;
  row.querySelector('[data-sync-origin]')!.textContent = SYNC.labels.devices[event.device];
  if (event.sequence !== undefined) row.querySelector('[data-sync-sequence]')!.textContent = String(event.sequence);
  view.rows.set(event.time, row);
  view.body.append(row);
  return row;
}

function renderWindow(view: LogWindow, events: readonly Event[], syncedTimes: Set<number>, sorted: boolean) {
  const current = new Set(events.map(({ time }) => time));
  for (const [time, row] of view.rows) {
    if (current.has(time)) continue;
    row.remove();
    view.rows.delete(time);
  }

  const arrivals: HTMLElement[] = [];
  const rows = events.map((event) => {
    let row = view.rows.get(event.time);
    if (!row) {
      row = addRow(view, event);
      arrivals.push(row.firstElementChild as HTMLElement);
    }
    setLamp(row.querySelector('.lamp'), syncedTimes.has(event.time) ? 'on' : 'off');
    return row;
  });
  if (sorted && rows.some((row, index) => row !== view.body.children[index])) view.body.append(...rows);
  view.count.textContent = String(rows.length);
  return arrivals;
}

export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const reset = figure.querySelector<HTMLButtonElement>('[data-model-reset]')!;
  const log = figure.querySelector<HTMLElement>('[data-model-log]')!;
  const fullReason = figure.querySelector<HTMLElement>('[data-sync-full-reason]')!.id;
  const server = logWindow(figure, 'server');
  const devices = DEVICES.map((device) => {
    const view = logWindow(figure, device);
    const route = figure.querySelector<HTMLElement>(`[data-sync-route="${device}"]`)!;
    return {
      device, view, route,
      path: route.querySelector<SVGPathElement>('[data-sync-path]')!,
      switch: view.element.querySelector<HTMLButtonElement>('[data-sync-online]')!,
      badge: view.element.querySelector<HTMLElement>('[data-sync-badge]')!,
      buttons: [...view.element.querySelectorAll<HTMLButtonElement>('[data-sync-event]')],
      streaks: [...figure.querySelectorAll<HTMLElement>(`[data-readout="${device}"] [data-readout-value]`)],
      badgeTimer: undefined as number | undefined,
      highlighted: undefined as HTMLElement | undefined,
    };
  });
  const windows = [server, ...devices.map(({ view }) => view)];
  let state = initial();
  let phaseTimer: number | undefined;
  let inFlight = false;
  const canAnimate = () => !env.reducedMotion && typeof figure.animate === 'function';

  function showStreak(device: typeof devices[number], streak: number) {
    for (const readout of device.streaks) readout.textContent = String(streak);
  }

  function renderControls(previous?: State, resetting = false, animate = false) {
    for (const device of devices) {
      const { online } = state.devices[device.device];
      if (resetting || previous?.devices[device.device].online !== online) {
        setSwitchChecked(device.switch, online, animate);
      }
      device.route.toggleAttribute('data-offline', !online);
      setControlDisabled(device.switch, null);
      for (const button of device.buttons) setControlDisabled(button, state.clock >= EVENT_CAP ? fullReason : null);
    }
    setControlDisabled(reset, null);
  }

  function renderLogs(sorted: boolean) {
    const syncedTimes = new Set(state.server.map(({ time }) => time));
    return [
      ...renderWindow(server, state.server, syncedTimes, sorted),
      ...devices.flatMap(({ device, view }) => renderWindow(view, state.devices[device].log, syncedTimes, sorted)),
    ];
  }

  function renderFinal() {
    renderLogs(true);
    for (const device of devices) showStreak(device, state.devices[device.device].streak);
  }

  function clearBadges(resetAll: boolean) {
    for (const device of devices) {
      if (!resetAll && device.badgeTimer !== undefined) continue;
      window.clearTimeout(device.badgeTimer);
      device.badgeTimer = undefined;
      device.badge.hidden = true;
    }
  }

  function showReplays(timed: boolean) {
    for (const device of devices) {
      if (!state.replayed.includes(device.device)) continue;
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
      for (const { rows } of windows) stopTravel([...rows.values()].flatMap((row) => [row, row.firstElementChild!]));
    }
    for (const device of devices) {
      device.highlighted?.removeAttribute('data-sync-fold');
      device.highlighted = undefined;
      energize(device.path, false, false);
    }
    inFlight = false;
  }

  function finishSequence(timed: boolean) {
    stopSequence();
    renderFinal();
    showReplays(timed);
  }

  function animateSync(outcome: ReturnType<typeof reduce>) {
    inFlight = true;
    const folds = devices.map(({ device }) => outcome.syncs[device]?.foldRows ?? []);
    const foldLength = Math.max(...folds.map((rows) => rows.length));

    function sweep(index: number) {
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
      for (const row of arrivals) row.setAttribute('data-sync-arriving', '');
      flip(arrivals, () => arrivals.forEach((row) => row.removeAttribute('data-sync-arriving')), true);

      if (state.replayed.length) {
        phaseTimer = window.setTimeout(() => {
          // The inserted row contents may still be sliding. Reorder their outer rows together.
          const rows = devices.flatMap(({ device, view }) => state.replayed.includes(device) ? [...view.rows.values()] : []);
          flip(rows, () => renderLogs(true), true, false);
          phaseTimer = window.setTimeout(() => sweep(0), ROW_TRAVEL_MS);
        }, ROW_TRAVEL_MS);
      } else {
        phaseTimer = window.setTimeout(() => sweep(0), ROW_TRAVEL_MS + rowTravelDelay(Math.max(0, arrivals.length - 1)));
      }
    }, routeTime);
  }

  function apply(action: Action) {
    const previous = state;
    const outcome = reduce(previous, action);
    if (outcome.state === previous) return;

    const resetting = action.type === 'reset';
    const animate = !resetting && canAnimate();
    if (inFlight && !resetting) finishSequence(animate);
    else stopSequence();
    clearBadges(resetting);
    state = outcome.state;
    renderControls(previous, resetting, animate);

    const activeRoutes = devices.filter(({ device }) => {
      const exchange = outcome.syncs[device];
      return exchange && (exchange.pushed || exchange.pulled);
    });
    for (const { path } of activeRoutes) energize(path, true, animate);

    if (animate && activeRoutes.length) {
      if (action.type === 'event') {
        const device = devices.find(({ device }) => device === action.device)!;
        const event = state.devices[action.device].log.at(-1)!;
        const row = addRow(device.view, event);
        setLamp(row.querySelector('.lamp'), 'off');
        device.view.count.textContent = String(device.view.rows.size);
        showStreak(device, applyEvent(previous.devices[action.device].streak, action.event));
      }
      animateSync(outcome);
    } else {
      renderFinal();
      showReplays(false);
    }

    for (const line of outcome.log) appendModelLog(log, line);
    for (const lamp of outcome.lamps) showModelLamp(figure, lamp, SYNC.statements[lamp - 1], env);
  }

  for (const device of devices) {
    device.switch.addEventListener('click', () => {
      if (!isControlDisabled(device.switch)) {
        apply({ type: 'setOnline', device: device.device, online: !state.devices[device.device].online });
      }
    });
    for (const button of device.buttons) button.addEventListener('click', () => {
      if (!isControlDisabled(button)) {
        apply({ type: 'event', device: device.device, event: button.dataset.syncEvent as SyncEventType });
      }
    });
  }
  reset.addEventListener('click', () => {
    if (isControlDisabled(reset)) return;
    apply({ type: 'reset' });
    reset.focus({ preventScroll: true });
  });
  motionPreference().addEventListener('change', ({ matches }) => {
    if (!matches) return;
    for (const device of devices) {
      stopSwitchMotion(device.switch);
      window.clearTimeout(device.badgeTimer);
      device.badgeTimer = undefined;
    }
    if (inFlight) finishSequence(false);
  });
  renderControls();
}

// A retry requests this module with `?retry=n`; hand the view back to the loader that asked.
const moduleUrl = new URL(import.meta.url);
if (moduleUrl.searchParams.has('retry')) window.portfolioModelRetries?.get(moduleUrl.href)?.({ mount });
