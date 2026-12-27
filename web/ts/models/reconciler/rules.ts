import { RECONCILER } from './copy.js';
import { RESET_LOG } from '../../kit.js';
import type { Outcome } from '../types.js';

export const CONTROLLERS = ['A', 'B'] as const;
export const WORKERS = [1, 2, 3] as const;
// The gauges have six segments. A placement or removal changes one segment.
export const CAPACITY = 60;
export const BATCH = CAPACITY / 6;
export const MAX_DESIRED = WORKERS.length * CAPACITY;
export const EPOCH_LIMIT = 999;
export const START_MS = 600;
export const TAKEOVER_MS = 800;
export const REFUSAL_MS = 4000;

type Controller = typeof CONTROLLERS[number];
type WorkerId = typeof WORKERS[number];
type Worker = { status: 'running' | 'starting' | 'stopped'; sessions: number; hot: boolean };
type HotChange = { worker: WorkerId; hot: boolean };

export interface State {
  desired: number;
  workers: Record<WorkerId, Worker>;
  waiting: number;
  phase: 'steady' | 'stalling' | 'stalled';
  lock: Controller;
  epoch: number;
  refused: Controller | null;
  pendingPass: readonly HotChange[] | null;
}

export type Action =
  | { type: 'setDesired'; desired: number }
  | ({ type: 'setHot' } & HotChange)
  | { type: 'workerStarted'; worker: WorkerId }
  | { type: 'stall' | 'takeover' | 'wake' | 'refusalExpired' | 'reset' };

export type Step =
  | { type: 'start'; worker: WorkerId }
  | { type: 'stop'; worker: WorkerId }
  | { type: 'place'; worker: WorkerId; skippedHot?: WorkerId }
  | { type: 'wait'; worker: WorkerId; count: number };

interface Pass extends Outcome<State> {
  steps: Step[];
}

const { labels, log: copy } = RECONCILER;

export function initial(): State {
  return {
    desired: 80,
    workers: {
      1: { status: 'running', sessions: CAPACITY, hot: false },
      2: { status: 'running', sessions: 20, hot: false },
      3: { status: 'stopped', sessions: 0, hot: false },
    },
    waiting: 0,
    phase: 'steady',
    lock: 'A',
    epoch: 4,
    refused: null,
    pendingPass: null,
  };
}

export function stepSpacing(steps: readonly Step[]) {
  const starts = steps.filter(({ type }) => type === 'start').length;
  return steps.length < 2 ? 0 : Math.min(300, (4500 - START_MS * starts) / (steps.length - 1));
}

function other(controller: Controller): Controller {
  return controller === 'A' ? 'B' : 'A';
}

export function activeController(state: State) {
  return state.phase === 'stalling' ? null : state.lock;
}

export function stalledController(state: State) {
  if (state.phase === 'steady') return null;
  return state.phase === 'stalling' ? state.lock : other(state.lock);
}

export function controllerDisplay(state: State, controller: Controller) {
  if (controller === stalledController(state)) return { status: 'stalled', text: labels.controllerStalled };
  if (controller === activeController(state)) return { status: 'active', text: labels.controllerActive(state.epoch) };
  return { status: 'standby', text: labels.controllerStandby };
}

export function workerDisplay({ status, sessions, hot }: Worker) {
  if (status === 'stopped') return { status, text: labels.workerStopped };
  if (status === 'starting') return { status, text: labels.workerStarting };
  if (hot) return { status: 'hot', text: labels.workerHot(sessions, CAPACITY) };
  return { status, text: labels.workerRunning(sessions, CAPACITY) };
}

function updateWorker(state: State, worker: WorkerId, updates: Partial<Worker>): State {
  return { ...state, workers: { ...state.workers, [worker]: { ...state.workers[worker], ...updates } } };
}

export function applyStep(state: State, step: Step): State {
  const { type, worker } = step;
  if (type === 'wait') return { ...state, waiting: step.count };
  if (type === 'start') return updateWorker(state, worker, { status: 'starting' });

  const sessions = state.workers[worker].sessions + (type === 'place' ? BATCH : -BATCH);
  return sessions === 0 && worker !== 1
    ? updateWorker(state, worker, { sessions, status: 'stopped', hot: false })
    : updateWorker(state, worker, { sessions });
}

export function runningSessions(state: State) {
  return WORKERS.reduce((total, worker) => total + state.workers[worker].sessions, 0);
}

function finishStart(state: State, worker: WorkerId) {
  return state.workers[worker].status === 'starting' ? updateWorker(state, worker, { status: 'running' }) : state;
}

function planPass(state: State) {
  const steps: Step[] = [];
  let next = state;
  let running = runningSessions(state);
  function step(change: Step) {
    steps.push(change);
    next = applyStep(next, change);
  }

  const descending = [...WORKERS].reverse();
  while (running > state.desired) {
    const worker = descending.find((id) => next.workers[id].sessions > 0)!;
    step({ type: 'stop', worker });
    running -= BATCH;
  }

  while (running < state.desired) {
    const free = WORKERS.filter((id) => next.workers[id].status === 'running' && next.workers[id].sessions < CAPACITY);
    const open = free.find((id) => !next.workers[id].hot);
    const hot = free.find((id) => next.workers[id].hot);
    if (open) {
      step({ type: 'place', worker: open, skippedHot: hot && hot < open ? hot : undefined });
    } else if (hot) {
      step({ type: 'wait', worker: hot, count: state.desired - running });
      break;
    } else {
      const worker = WORKERS.find((id) => next.workers[id].status === 'stopped')!;
      step({ type: 'start', worker });
      next = finishStart(next, worker);
      step({ type: 'place', worker });
    }
    running += BATCH;
  }

  return { state: { ...next, waiting: Math.max(0, state.desired - running) }, steps };
}

function passLog(before: State, after: State, steps: Step[], hotChanges: readonly HotChange[]) {
  const placed = new Map<WorkerId, number>();
  const stopped = new Map<WorkerId, number>();
  const started = new Set<WorkerId>();
  const bypassed = new Map<WorkerId, WorkerId>();
  let wait: Extract<Step, { type: 'wait' }> | undefined;
  for (const step of steps) {
    const { worker } = step;
    switch (step.type) {
      case 'place':
        placed.set(worker, (placed.get(worker) ?? 0) + BATCH);
        if (step.skippedHot) bypassed.set(worker, step.skippedHot);
        break;
      case 'stop': stopped.set(worker, (stopped.get(worker) ?? 0) + BATCH); break;
      case 'start': started.add(worker); break;
      case 'wait': wait = step; break;
    }
  }

  const { desired } = after;
  const running = runningSessions(before);
  const normal: { worker: WorkerId; count: number }[] = [];
  const cooled: string[] = [];
  const pastHot: string[] = [];
  const loggedCooling = new Set<HotChange>();
  for (const [worker, count] of placed) {
    if (started.has(worker)) continue;
    const cooling = hotChanges.findLast((change) => change.worker === worker && !change.hot);
    const hot = bypassed.get(worker);
    if (cooling && desired > running) {
      cooled.push(copy.cooledAndPlaced(worker, count));
      loggedCooling.add(cooling);
    } else if (hot) {
      pastHot.push(copy.placedPastHot(desired, running, hot, count, worker));
    } else {
      normal.push({ worker, count });
    }
  }

  const log = normal.length ? [copy.placed(desired, running, normal)] : [];
  log.push(...cooled, ...pastHot);
  for (const [worker, count] of stopped) {
    const suffix = after.workers[worker].status === 'stopped' ? copy.workerEmptied(worker) : '';
    log.push(copy.stopped(desired, running, count, worker) + suffix);
  }
  for (const worker of started) {
    const count = placed.get(worker)!;
    log.push(worker === 2 ? copy.worker2Started(count) : copy.worker3Started(count));
  }
  if (wait) log.push(copy.waiting(wait.worker, wait.count));
  for (const change of hotChanges) {
    if (!loggedCooling.has(change)) log.push(change.hot ? copy.markedHot(change.worker) : copy.cooled(change.worker));
  }
  if (!log.length) log.push(copy.nothingToDo(desired));

  const lamps: Pass['lamps'] = [];
  if (placed.size || stopped.size) lamps.push(1);
  if (bypassed.size || wait) lamps.push(2);
  return { log, lamps };
}

function reconcile(state: State, hotChanges: readonly HotChange[] = []): Pass {
  if (state.phase === 'stalling') {
    return transition({ ...state, pendingPass: [...(state.pendingPass ?? []), ...hotChanges] });
  }
  const planned = planPass(state);
  return { ...planned, ...passLog(state, planned.state, planned.steps, hotChanges) };
}

function transition(state: State, log: string[] = [], lamps: Pass['lamps'] = []): Pass {
  return { state, log, lamps, steps: [] };
}

export function reduce(state: State, action: Action): Pass {
  switch (action.type) {
    case 'setDesired': {
      const { desired } = action;
      if (desired % BATCH !== 0 || desired < 0 || desired > MAX_DESIRED) return transition(state);
      return reconcile({ ...state, desired });
    }
    case 'setHot': {
      const { worker, hot } = action;
      const current = state.workers[worker];
      if (current.status !== 'running' || current.hot === hot) return transition(state);
      return reconcile(updateWorker(state, worker, { hot }), [{ worker, hot }]);
    }
    case 'stall':
      return state.phase === 'steady' && state.epoch < EPOCH_LIMIT
        ? transition({ ...state, phase: 'stalling' }) : transition(state);
    case 'takeover': {
      if (state.phase !== 'stalling') return transition(state);
      const lock = other(state.lock);
      const epoch = state.epoch + 1;
      const next = { ...state, phase: 'stalled', lock, epoch, pendingPass: null } as const;
      const line = copy.stalled(state.lock, lock, epoch);
      if (!state.pendingPass) return transition(next, [line]);
      const pass = reconcile(next, state.pendingPass);
      return { ...pass, log: [line, ...pass.log] };
    }
    case 'wake': {
      if (state.phase !== 'stalled') return transition(state);
      const refused = other(state.lock);
      return transition({ ...state, phase: 'steady', refused }, [copy.woke(refused, state.epoch - 1, state.epoch)], [3]);
    }
    case 'workerStarted': return transition(finishStart(state, action.worker));
    case 'refusalExpired': return transition(state.refused ? { ...state, refused: null } : state);
    case 'reset': return transition(initial(), [RESET_LOG]);
  }
}
