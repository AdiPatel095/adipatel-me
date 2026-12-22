import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { expect } from './expect.js';
import {
  activeController, applyStep, controllerDisplay, EPOCH_LIMIT, initial, MAX_DESIRED, reduce, SLOTS, START_MS,
  stepSpacing, WORKERS, type State,
} from '../ts/models/reconciler/rules.js';

const desired = (state: State, count: number) => reduce(state, { type: 'setDesired', desired: count });
const hot = (state: State, worker: typeof WORKERS[number], value: boolean) => reduce(state, { type: 'setHot', worker, hot: value });
const sessions = (state: State) => WORKERS.map((worker) => state.workers[worker].sessions);

function longPass() {
  let state = initial();
  for (let i = 0; i < 8; i++) state = desired(state, state.desired - 1).state;
  state = hot(state, 1, true).state;
  for (let i = 0; i < 18; i++) state = desired(state, state.desired + 1).state;
  return hot(state, 1, false);
}

describe('reconciler rules', () => {
  it('starts with eight sessions, Controller A active and holding the lock, and epoch 4', () => {
    const state = initial();
    expect(state).toMatchObject({
      desired: 8, waiting: 0, lock: 'A', epoch: 4, refused: null, pendingPass: null,
      workers: {
        1: { status: 'running', sessions: 6, hot: false },
        2: { status: 'running', sessions: 2, hot: false },
        3: { status: 'stopped', sessions: 0, hot: false },
      },
    });
    expect(activeController(state)).toBe('A');
    expect(controllerDisplay(state, 'B')).toEqual({ status: 'standby', text: 'standing by' });
  });

  it('W12 waits behind a hot Worker 2 and places the waiting session once it cools', () => {
    const marked = hot(initial(), 2, true);
    expect(marked.log).toEqual(['Worker 2 marked hot.']);
    expect(marked.lamps).toEqual([]);
    const waiting = desired(marked.state, 9);
    expect(sessions(waiting.state)).toEqual([6, 2, 0]);
    expect(waiting.state).toMatchObject({ desired: 9, waiting: 1, workers: { 3: { status: 'stopped' } } });
    expect(waiting.steps).toEqual([{ type: 'wait', worker: 2, count: 1 }]);
    expect(waiting.log).toEqual(['Worker 2 is hot and has free slots. 1 waiting. No new worker started.']);
    expect(waiting.lamps).toEqual([2]);
    const cooled = hot(waiting.state, 2, false);
    expect(sessions(cooled.state)).toEqual([6, 3, 0]);
    expect(cooled.state.waiting).toBe(0);
    expect(cooled.log).toEqual(['Worker 2 cooled. Placed 1 on worker 2.']);
    expect(cooled.lamps).toEqual([1]);
  });

  it('W13 swaps the controllers over two cycles, fences the stale command and resets', () => {
    let state = initial();
    for (const { from, to, epoch, stalledLine, wakeLine } of [
      { from: 'A', to: 'B', epoch: 5,
        stalledLine: 'Controller A stalled. Its lock lapsed. B took the lock. Epoch 5.',
        wakeLine: 'Controller A woke with an epoch 4 command. Worker 1 refused: epoch is 5.' },
      { from: 'B', to: 'A', epoch: 6,
        stalledLine: 'Controller B stalled. Its lock lapsed. A took the lock. Epoch 6.',
        wakeLine: 'Controller B woke with an epoch 5 command. Worker 1 refused: epoch is 6.' },
    ] as const) {
      const stalling = reduce(state, { type: 'stall' });
      expect(activeController(stalling.state)).toBeNull();
      expect(stalling.state.lock).toBe(from);
      expect(controllerDisplay(stalling.state, from).status).toBe('stalled');
      expect(reduce(stalling.state, { type: 'wake' }).state).toBe(stalling.state);
      const takeover = reduce(stalling.state, { type: 'takeover' });
      expect(takeover.log).toEqual([stalledLine]);
      expect(takeover.state).toMatchObject({ phase: 'stalled', epoch, lock: to });
      expect(activeController(takeover.state)).toBe(to);
      const wake = reduce(takeover.state, { type: 'wake' });
      expect(wake.log).toEqual([wakeLine]);
      expect(wake.lamps).toEqual([3]);
      expect(wake.state.refused).toBe(from);
      expect(controllerDisplay(wake.state, from).status).toBe('standby');
      expect(sessions(wake.state)).toEqual([6, 2, 0]);
      state = reduce(wake.state, { type: 'refusalExpired' }).state;
      expect(state.refused).toBeNull();
    }
    expect(reduce(state, { type: 'reset' })).toEqual({ state: initial(), log: ['Reset.'], lamps: [], steps: [] });
  });

  it('starts a pending pass at takeover with the latest desired count and Hot settings', () => {
    const stalled = reduce(initial(), { type: 'stall' }).state;
    const want = desired(stalled, 9);
    expect(want.steps).toEqual([]);
    const held = hot(want.state, 2, true);
    expect(held.steps).toEqual([]);
    expect(sessions(held.state)).toEqual([6, 2, 0]);
    const takeover = reduce(held.state, { type: 'takeover' });
    expect(takeover.state).toMatchObject({ lock: 'B', epoch: 5, desired: 9, waiting: 1, pendingPass: null });
    expect(takeover.log).toEqual([
      'Controller A stalled. Its lock lapsed. B took the lock. Epoch 5.',
      'Worker 2 is hot and has free slots. 1 waiting. No new worker started.',
      'Worker 2 marked hot.',
    ]);
    expect(hot(takeover.state, 2, false).log).toEqual(['Worker 2 cooled. Placed 1 on worker 2.']);
  });

  it('logs placement, removal, an empty Worker 2 stopping, and the Worker 2 restart', () => {
    expect(desired(initial(), 9).log).toEqual(['Want 9, have 8. Placed 1 on worker 2.']);
    const removed = desired(hot(initial(), 2, true).state, 7);
    expect(removed.log).toEqual(['Want 7, have 8. Stopped 1 on worker 2.']);
    const empty = desired(removed.state, 6);
    expect(empty.log).toEqual(['Want 6, have 7. Stopped 1 on worker 2. Worker 2 is empty and stopped.']);
    expect(empty.state.workers[2]).toEqual({ status: 'stopped', sessions: 0, hot: false });
    const restart = desired(empty.state, 7);
    expect(restart.log).toEqual(['Worker 1 is full. Started worker 2 and placed 1 on it.']);
    const [start] = restart.steps;
    expect(start).toEqual({ type: 'start', worker: 2 });
    expect(restart.steps[1]).toMatchObject({ type: 'place', worker: 2 });
    const starting = applyStep(empty.state, start);
    expect(starting.workers[2].status).toBe('starting');
    expect(reduce(starting, { type: 'workerStarted', worker: 2 }).state.workers[2].status).toBe('running');
    expect(restart.state.workers[2]).toEqual({ status: 'running', sessions: 1, hot: false });
    expect(hot(hot(initial(), 2, true).state, 2, false).log).toEqual(['Worker 2 cooled.']);
    expect(desired(initial(), 8).log).toEqual(['Want 8, have 8. Nothing to do.']);
  });

  it('joins placements on existing workers and describes a placement past a hot worker', () => {
    const running = desired(initial(), 18).state;
    const draft = { ...running, workers: { ...running.workers,
      2: { ...running.workers[2], sessions: 4 }, 3: { ...running.workers[3], sessions: 5 },
    } };
    expect(desired(draft, 18).log).toEqual(['Want 18, have 15. Placed 2 on worker 2 and 1 on worker 3.']);
    const hotDraft = { ...draft, workers: { ...draft.workers, 2: { ...draft.workers[2], hot: true } } };
    const bypass = desired(hotDraft, 18);
    expect(bypass.log).toEqual([
      'Want 18, have 15. Worker 2 is hot. Placed 1 on worker 3.',
      'Worker 2 is hot and has free slots. 2 waiting. No new worker started.',
    ]);
    expect(bypass.lamps).toEqual([1, 2]);
  });

  it('Q-L12 and Q-L13 keep a long pass within the budget and log each change in order', () => {
    const pass = longPass();
    expect(sessions(pass.state)).toEqual([6, 6, 6]);
    expect(pass.state.waiting).toBe(0);
    expect(pass.log).toEqual([
      'Worker 1 cooled. Placed 6 on worker 1.',
      'Worker 1 is full. Started worker 2 and placed 6 on it.',
      'Workers 1 and 2 are full. Started worker 3 and placed 6 on it.',
    ]);
    expect(stepSpacing(pass.steps)).toBeCloseTo((4500 - 2 * START_MS) / 19);
    expect(stepSpacing(desired(initial(), 10).steps)).toBe(300);
    expect(stepSpacing(desired(initial(), 9).steps)).toBe(0);
    expect(stepSpacing([])).toBe(0);
  });

  it('Q-L14 stops at epoch 999 after a final wake, with both controllers’ log lines within 76 characters', () => {
    let state = initial();
    while (state.epoch < EPOCH_LIMIT) {
      const stalled = reduce(state, { type: 'stall' }).state;
      const takeover = reduce(stalled, { type: 'takeover' });
      const wake = reduce(takeover.state, { type: 'wake' });
      assert.ok([...takeover.log, ...wake.log].every((line) => line.length <= 76));
      state = wake.state;
    }
    expect(state.epoch).toBe(999);
    expect(reduce(state, { type: 'stall' })).toEqual({ state, log: [], lamps: [], steps: [] });
    expect(reduce(state, { type: 'reset' }).state.epoch).toBe(4);
  });

  it('W11 maintains capacity, worker order and Hot state over random stepper and switch sequences', () => {
    let seed = 0x6fa0d4b3;
    function random(maximum: number) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 16) % maximum;
    }

    for (let sequence = 0; sequence < 300; sequence++) {
      let state = initial();
      for (let i = 0; i < 80; i++) {
        const action = random(5);
        const worker = WORKERS[random(WORKERS.length)];
        const outcome = action < 3
          ? desired(state, state.desired + (action ? 1 : -1))
          : hot(state, worker, !state.workers[worker].hot);
        assertPass(state, outcome);
        state = outcome.state;
      }
    }
  });

  it('keeps all reachable placement, stop and load lines within 76 characters and passes within 4.5 seconds', () => {
    const seen = new Set<string>();
    const queue = [initial()];
    for (const state of queue) {
      const key = JSON.stringify([state.desired, state.workers]);
      if (seen.has(key)) continue;
      seen.add(key);

      const outcomes = WORKERS.map((worker) => hot(state, worker, !state.workers[worker].hot));
      // Pending targets can jump between two arbitrary values during takeover.
      for (let count = 0; count <= MAX_DESIRED; count++) outcomes.push(desired(state, count));
      for (const outcome of outcomes) {
        assert.ok(outcome.log.every((line) => line.length <= 76));
        const starts = outcome.steps.filter(({ type }) => type === 'start').length;
        assert.ok(stepSpacing(outcome.steps) * Math.max(0, outcome.steps.length - 1) + starts * START_MS <= 4500);
        queue.push(outcome.state);
      }
    }
    expect(seen.size).toBeGreaterThan(100);
  });
});

function assertPass(before: State, { steps, state }: ReturnType<typeof reduce>) {
  let replay = {
    ...before,
    workers: { ...before.workers },
  };
  for (const worker of WORKERS) {
    // A Hot switch applies before its pass. A switched-off worker can accept sessions immediately.
    if (!steps.some((step) => step.type === 'stop' && step.worker === worker)) {
      replay.workers[worker] = { ...replay.workers[worker], hot: state.workers[worker].hot };
    }
  }
  for (const step of steps) {
    const open = WORKERS.filter((worker) => {
      const box = replay.workers[worker];
      return box.status === 'running' && box.sessions < SLOTS;
    });
    if (step.type === 'start') {
      assert.equal(open.length, 0);
      assert.equal(step.worker, WORKERS.find((worker) => replay.workers[worker].status === 'stopped'));
    }
    if (step.type === 'place') assert.equal(step.worker, open.find((worker) => !replay.workers[worker].hot));
    if (step.type === 'stop') assert.equal(step.worker, WORKERS.findLast((worker) => replay.workers[worker].sessions > 0));
    if (step.type === 'wait') {
      assert.ok(open.length && open.every((worker) => replay.workers[worker].hot));
      assert.equal(step.count, state.desired - sessions(replay).reduce((sum, count) => sum + count, 0));
    }
    replay = applyStep(replay, step);
    if (step.type === 'start') replay = reduce(replay, { type: 'workerStarted', worker: step.worker }).state;
  }
  assert.deepEqual(replay.workers, state.workers);
  const counts = sessions(state);
  assert.ok(counts.every((count) => count >= 0 && count <= SLOTS));
  assert.equal(state.waiting, Math.max(0, state.desired - counts.reduce((sum, count) => sum + count, 0)));
  assert.equal(state.workers[1].status, 'running');
  for (const worker of [2, 3] as const) {
    assert.equal(state.workers[worker].status, state.workers[worker].sessions ? 'running' : 'stopped');
    if (state.workers[worker].status === 'stopped') assert.equal(state.workers[worker].hot, false);
  }
}
