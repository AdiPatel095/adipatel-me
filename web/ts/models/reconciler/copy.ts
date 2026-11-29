export type Controller = 'A' | 'B';

export const RECONCILER = {
  task: 'Add sessions, mark a worker hot, then stall the controller.',
  caption: 'Capacity simplified to 6 slots and 3 workers.',
  statements: [
    'You set the number. The controller works out the steps.',
    'A worker running hot gets no new sessions, even with free slots.',
    'A controller that stalled wakes with an old epoch, and the worker refuses it.',
  ],
  labels: {
    desiredSessions: 'Desired sessions',
    addSession: 'Add a session',
    removeSession: 'Remove a session',
    hot: 'Hot',
    epochLimit: 'Reset to keep going.',
    stall: (controller: Controller) => `Stall controller ${controller}`,
    wake: (controller: Controller) => `Wake controller ${controller}`,
    desired: 'Desired',
    sessions: 'sessions',
    controller: (controller: Controller) => `Controller ${controller}`,
    controllerActive: (epoch: number) => `active, epoch ${epoch}`,
    controllerStandby: 'standing by',
    controllerStalled: 'stalled',
    lock: (controller: Controller) => `Lock: ${controller}`,
    worker: (id: number) => `Worker ${id}`,
    workerRunning: (sessions: number) => `running, ${sessions} of 6`,
    workerHot: (sessions: number) => `hot, ${sessions} of 6`,
    workerStarting: 'starting',
    workerStopped: 'stopped',
    waiting: 'Waiting',
    refusal: 'Refused: old epoch',
  },
  log: {
    placed: (desired: number, running: number, placements: readonly { count: number; worker: number }[]) => {
      const parts = placements.map(({ count, worker }) => `${count} on worker ${worker}`);
      const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
      return `Want ${desired}, have ${running}. Placed ${joined}.`;
    },
    placedPastHot: (desired: number, running: number, hot: number, count: number, worker: number) =>
      `Want ${desired}, have ${running}. Worker ${hot} is hot. Placed ${count} on worker ${worker}.`,
    stopped: (desired: number, running: number, count: number, worker: number) =>
      `Want ${desired}, have ${running}. Stopped ${count} on worker ${worker}.`,
    worker2Started: (count: number) => `Worker 1 is full. Started worker 2 and placed ${count} on it.`,
    worker3Started: (count: number) => `Workers 1 and 2 are full. Started worker 3 and placed ${count} on it.`,
    workerEmptied: (worker: number) => ` Worker ${worker} is empty and stopped.`,
    waiting: (worker: number, count: number) =>
      `Worker ${worker} is hot and has free slots. ${count} waiting. No new worker started.`,
    cooledAndPlaced: (worker: number, count: number) => `Worker ${worker} cooled. Placed ${count} on worker ${worker}.`,
    markedHot: (worker: number) => `Worker ${worker} marked hot.`,
    cooled: (worker: number) => `Worker ${worker} cooled.`,
    stalled: (controller: Controller, other: Controller, epoch: number) =>
      `Controller ${controller} stalled. Its lock lapsed. ${other} took the lock. Epoch ${epoch}.`,
    woke: (controller: Controller, oldEpoch: number, epoch: number) =>
      `Controller ${controller} woke with an epoch ${oldEpoch} command. Worker 1 refused: epoch is ${epoch}.`,
    nothingToDo: (desired: number) => `Want ${desired}, have ${desired}. Nothing to do.`,
  },
} as const;
