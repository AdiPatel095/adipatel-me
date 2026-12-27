import { RESET_LOG } from '../../kit.js';
import type { Outcome } from '../types.js';

type Lane = 'Draft' | 'Review';
export interface Task {
  lane: Lane;
  version: number;
  proposal: { to: Lane; version: number } | null;
}

export const actions = ['propose', 'edit', 'approve', 'reject', 'reset'] as const;
export type Action = typeof actions[number];
export const initial = (): Task => ({ lane: 'Draft', version: 1, proposal: null });

export function enabled(task: Task, action: Action): boolean {
  if (action === 'approve' || action === 'reject') return task.proposal !== null;
  return action !== 'propose' || task.proposal === null;
}

// A proposal names both the exact move and the revision it was based on.
// No unsolicited edit can silently change the request being approved.
export function reduce(task: Task, action: Action): Outcome<Task> {
  if (action === 'reset') return { state: initial(), log: [RESET_LOG], lamps: [] };
  const { version, proposal, lane } = task;
  if (action === 'edit') {
    return {
      state: { ...task, version: version + 1 },
      log: [proposal ? 'A teammate edited the brief. Try approving the old move.' : 'A teammate edited the brief.'],
      lamps: [],
    };
  }
  if (action === 'propose' && !proposal) {
    const to = lane === 'Draft' ? 'Review' : 'Draft';
    return {
      state: { ...task, proposal: { to, version } },
      log: ['The task stays put until you approve the move.'],
      lamps: [1],
    };
  }
  if (!proposal || action === 'propose') return { state: task, log: [], lamps: [] };
  const unchanged = { ...task, proposal: null };
  if (action === 'reject') return { state: unchanged, log: ['Rejected. The task stays in ' + lane + '.'], lamps: [] };
  if (proposal.version !== version) {
    return { state: unchanged, log: ['Blocked. The task changed. Propose a new move and approve it.'], lamps: [2] };
  }
  return {
    state: { lane: proposal.to, version: version + 1, proposal: null },
    log: ['Approved. Moved to ' + proposal.to + ' and recorded your decision.'],
    lamps: [3],
  };
}
