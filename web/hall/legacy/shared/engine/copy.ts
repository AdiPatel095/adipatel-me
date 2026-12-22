/**
 * Words for the Citadel Ops engine model. This file is safe for the browser bundle: it imports nothing.
 * The statements and labels here describe Citadel Ops and are part of the copy the owner confirms.
 */
type Caller = 'builder' | 'raider' | 'portal' | 'agent';
type Lane = 'command' | 'attack';
type Intent = 'build' | 'attack';

const callers: Record<Caller, string> = {
  builder: 'Build automation',
  raider: 'Attack automation',
  portal: 'Portal',
  agent: 'API or agent',
};

const lanes: Record<Lane, string> = { command: 'command lane', attack: 'attack lane' };

export const ENGINE = {
  task: 'Send commands from different callers, then make the game refuse one.',
  caption: 'Simplified: one command in flight at a time, 4 per lane, and a shortened gap between attacks.',
  statements: [
    'Every caller submits the same kind of intent, and gets a receipt once the game’s reply is in state.',
    'Attacks leave the socket spaced apart. Other commands flow past while one waits.',
    'When the game refuses a command, only the automation that sent it is locked.',
  ],
  tries: [
    'Press any caller, and follow the command to the game and back.',
    'Press Attack automation three times, then Build automation.',
    'Switch on “Game refuses the next attack”, then press Attack automation.',
  ],
  labels: {
    callers: 'Callers',
    callersHint: 'Each press submits one intent.',
    caller: callers,
    callerShort: { builder: 'Build auto', raider: 'Attack auto', portal: 'Portal', agent: 'API / agent' } satisfies Record<Caller, string>,
    priority: (priority: number) => `priority ${priority}`,
    locked: 'Locked',
    lockedReason: (caller: Caller) => `${callers[caller]} is locked after a refusal. Reset to clear it.`,
    engine: 'Intent engine',
    engineSteps: ['Plan on a snapshot', 'Re-check before sending', 'One receipt'],
    enginePlan: (intent: Intent, caller: Caller, revision: number) => `${intent} for ${callers[caller]}, planned on revision ${revision}`,
    engineIdle: 'No plan yet',
    harness: 'Command harness',
    lane: { command: 'Command lane', attack: 'Attack lane' } satisfies Record<Lane, string>,
    laneHint: { command: 'No gap', attack: 'Spaced apart' } satisfies Record<Lane, string>,
    laneEmpty: 'Empty',
    laneCount: (lane: Lane, count: number) => `${lanes[lane]}: ${count} waiting`,
    gapOpen: 'Ready',
    gapWaiting: 'In its gap',
    socket: 'One WebSocket',
    out: 'To the game',
    back: 'Reply',
    socketIdle: 'Idle',
    game: 'Game',
    gameAccepting: 'Accepting',
    gameRefusing: 'Will refuse an attack',
    state: 'State',
    ingest: 'Decode, reduce, commit',
    revision: 'Revision',
    receipts: 'Receipts',
    refuse: 'Game refuses the next attack',
    next: 'Next step',
    chip: (caller: Caller, priority: number) => `${callers[caller]}, priority ${priority}`,
  },
  why: {
    idle: 'Nothing is waiting. Press a caller.',
    queued: (caller: Caller, intent: Intent, lane: Lane) =>
      `${callers[caller]} asked for ${intent}. The engine planned it and queued it on the ${lanes[lane]}.`,
    full: (caller: Caller, lane: Lane) =>
      `The ${lanes[lane]} is full, so the request from ${callers[caller]} was refused instead of queued.`,
    sent: (caller: Caller, intent: Intent) => `${callers[caller]}: ${intent} is on the socket.`,
    sentPastGap: (caller: Caller, intent: Intent) =>
      `The attack lane is inside its gap, so ${intent} from ${callers[caller]} went past the waiting attack.`,
    sentByPriority: (caller: Caller, intent: Intent, passed: Caller) =>
      `${callers[caller]} outranks ${callers[passed]}, so its ${intent} went first.`,
    waiting: 'The next attack goes when the gap ends. Nothing else is waiting.',
    committed: (caller: Caller, intent: Intent, revision: number, receipt: number) =>
      `The game accepted ${intent}. The reply became revision ${revision}, then ${callers[caller]} got receipt ${receipt}.`,
    refusedLocked: (caller: Caller, dropped: number) =>
      `The game refused the attack. ${callers[caller]} is locked${dropped ? ` and its ${dropped} queued ${dropped === 1 ? 'command is' : 'commands are'} dropped` : ''}. Other callers keep running.`,
    refused: (caller: Caller) => `The game refused the attack. ${callers[caller]} got a failed receipt, and nothing is retried.`,
    refuseArmed: 'The game will refuse the next attack it is sent.',
    refuseCleared: 'The game will accept the next attack again.',
  },
} as const;
