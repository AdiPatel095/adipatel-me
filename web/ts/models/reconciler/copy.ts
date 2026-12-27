export type Controller = 'A' | 'B';

export const RECONCILER = {
  task: 'Double the load to wake the third cell.',
  caption: 'Each segment represents 10 runtimes. A full cell holds 60.',
  statements: [
    'Request more runtimes and the controller finds room for them.',
    'A hot cell keeps its runtimes but takes no new ones.',
    'Stall a controller, then wake it. The cell rejects its outdated instructions.',
  ],
  labels: {
    desiredSessions: 'Runtimes',
    addSession: 'Add 10 runtimes',
    removeSession: 'Remove 10 runtimes',
    hot: 'Hot',
    epochLimit: 'Reset to keep going.',
    stall: (controller: Controller) => `Stall controller ${controller}`,
    wake: (controller: Controller) => `Wake controller ${controller}`,
    surge: 'Simulate surge',
    endSurge: 'End surge',
    controller: (controller: Controller) => `Controller ${controller}`,
    controllerActive: (epoch: number) => `active, epoch ${epoch}`,
    controllerStandby: 'standing by',
    controllerStalled: 'stalled',
    lock: (controller: Controller) => `Lock: ${controller}`,
    worker: (id: number) => `Cell ${id}`,
    workerRunning: (sessions: number, capacity: number) => `${sessions} of ${capacity}`,
    workerHot: (sessions: number, capacity: number) => `Hot · ${sessions} of ${capacity}`,
    workerStarting: 'starting',
    workerStopped: 'stopped',
    waiting: 'Waiting',
    refusal: 'Refused: old epoch',
  },
  log: {
    placed: (desired: number, running: number, placements: readonly { count: number; worker: number }[]) => {
      const parts = placements.map(({ count, worker }) => `${count} on cell ${worker}`);
      const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
      return `Want ${desired}, have ${running}. Placed ${joined}.`;
    },
    placedPastHot: (desired: number, running: number, hot: number, count: number, worker: number) =>
      `Want ${desired}, have ${running}. Cell ${hot} is hot. Placed ${count} on cell ${worker}.`,
    stopped: (desired: number, running: number, count: number, worker: number) =>
      `Want ${desired}, have ${running}. Stopped ${count} on cell ${worker}.`,
    worker2Started: (count: number) => `Cell 1 is full. Started cell 2 and placed ${count} on it.`,
    worker3Started: (count: number) => `Cells 1 and 2 are full. Started cell 3 and placed ${count} on it.`,
    workerEmptied: (worker: number) => ` Cell ${worker} is empty and stopped.`,
    waiting: (worker: number, count: number) =>
      `Cell ${worker} is hot and has free slots. ${count} waiting. No new cell started.`,
    cooledAndPlaced: (worker: number, count: number) => `Cell ${worker} cooled. Placed ${count} on cell ${worker}.`,
    markedHot: (worker: number) => `Cell ${worker} marked hot.`,
    cooled: (worker: number) => `Cell ${worker} cooled.`,
    stalled: (controller: Controller, other: Controller, epoch: number) =>
      `Controller ${controller} stalled. Its lock lapsed. ${other} took the lock. Epoch ${epoch}.`,
    woke: (controller: Controller, oldEpoch: number, epoch: number) =>
      `Controller ${controller} woke with an epoch ${oldEpoch} command. Cell 1 refused: epoch is ${epoch}.`,
    nothingToDo: (desired: number) => `Want ${desired}, have ${desired}. Nothing to do.`,
  },
} as const;
