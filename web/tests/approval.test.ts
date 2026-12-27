import { describe, it } from 'node:test';
import { expect } from './expect.js';
import { enabled, initial, reduce, type Action } from '../ts/models/approval/rules.js';

const run = (...steps: Action[]) => steps.reduce((state, action) => reduce(state, action).state, initial());

describe('Treno task approvals', () => {
  it('requires a pending proposal and does not mutate the initial task', () => {
    const task = initial();
    expect(enabled(task, 'approve')).toBe(false);
    expect(enabled(task, 'reject')).toBe(false);
    expect(reduce(task, 'approve').state).toBe(task);
    expect(reduce(task, 'reject').state).toBe(task);
    expect(reduce(task, 'propose').state.proposal).toEqual({ to: 'Review', version: 1 });
    expect(task).toEqual(initial());
  });
  it('retains the exact proposal instead of refreshing it after an edit', () => {
    const stale = run('propose', 'edit', 'edit');
    expect(enabled(stale, 'propose')).toBe(false);
    expect(reduce(stale, 'propose').state).toBe(stale);
    expect(stale.proposal?.version).toBe(1);
    const result = reduce(stale, 'approve');
    expect(result.state).toEqual({ lane: 'Draft', version: 3, proposal: null });
    expect(result.lamps).toEqual([2]);
  });
  it('can approve once for each version in both directions', () => {
    const moved = run('propose', 'approve', 'approve');
    expect(moved).toEqual({ version: 2, lane: 'Review', proposal: null });
    expect(reduce(reduce(moved, 'propose').state, 'approve').state)
      .toEqual({ version: 3, lane: 'Draft', proposal: null });
  });
  it('leaves an edited task unchanged when a move is rejected', () => {
    expect(run('propose', 'edit', 'reject')).toEqual(run('edit'));
  });
  it('permits a fresh proposal after a blocked one', () => {
    expect(run('propose', 'edit', 'approve', 'propose', 'approve'))
      .toEqual({ version: 3, lane: 'Review', proposal: null });
  });
  it('resets a pending proposal and returns to the starting version', () => {
    expect(run('propose', 'approve', 'propose', 'reset')).toEqual(initial());
  });
});
