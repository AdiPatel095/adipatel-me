/**
 * The Citadel Ops engine, reduced to what one game socket has to keep in line: four callers, one intent
 * engine, two paced lanes and one command in flight. Pure rules, driven by ticks.
 */
export type Caller = 'builder' | 'raider' | 'portal' | 'agent';
export type Lane = 'command' | 'attack';
export type Intent = 'build' | 'attack';

export const CALLERS = {
  builder: { intent: 'build', lane: 'command', priority: 10, automation: true },
  raider: { intent: 'attack', lane: 'attack', priority: 50, automation: true },
  portal: { intent: 'build', lane: 'command', priority: 100, automation: false },
  agent: { intent: 'attack', lane: 'attack', priority: 100, automation: false },
} as const satisfies Record<Caller, { intent: Intent; lane: Lane; priority: number; automation: boolean }>;

export const CALLER_ORDER = ['builder', 'raider', 'portal', 'agent'] as const satisfies readonly Caller[];
export const LANES = ['command', 'attack'] as const satisfies readonly Lane[];

/** Ticks between two attack launches leaving the socket. */
export const ATTACK_GAP = 7;
/** Commands one lane holds before it refuses more. */
export const LANE_LIMIT = 4;
export const TOP_PRIORITY = 100;

export interface Op {
  id: number;
  caller: Caller;
  intent: Intent;
  lane: Lane;
  priority: number;
  /** The tick it was queued on, for ageing. */
  queuedAt: number;
  /** The state revision its plan was made against. */
  plannedOn: number;
}

export interface Flight {
  op: Op;
  /** `out`: on its way to the game. `back`: the reply is on its way in. */
  phase: 'out' | 'back';
  refused: boolean;
}

export interface State {
  tick: number;
  nextId: number;
  queues: Record<Lane, readonly Op[]>;
  flight: Flight | null;
  /** The first tick the attack lane may send on again. */
  attackReadyAt: number;
  revision: number;
  receipts: number;
  /** The game refuses the next attack it is sent. */
  refuse: boolean;
  locked: readonly Caller[];
}

export type Action =
  | { type: 'submit'; caller: Caller }
  | { type: 'tick' }
  | { type: 'setRefuse'; refuse: boolean }
  | { type: 'reset' };

export type Event =
  | { type: 'queued'; op: Op }
  | { type: 'full'; caller: Caller; lane: Lane }
  | { type: 'sent'; op: Op; reason: 'next' | 'gap' | 'priority'; passed?: Op }
  | { type: 'waiting'; ticks: number }
  | { type: 'committed'; op: Op; revision: number; receipt: number }
  | { type: 'refused'; op: Op; receipt: number; locked: boolean; dropped: number }
  | { type: 'refuseArmed' }
  | { type: 'refuseCleared' };

export interface Outcome {
  state: State;
  events: readonly Event[];
  /** "What it shows" statements this action demonstrated. */
  lamps: readonly (1 | 2 | 3)[];
}

export const START_REVISION = 128;

export function initial(): State {
  return {
    tick: 0,
    nextId: 1,
    queues: { command: [], attack: [] },
    flight: null,
    attackReadyAt: 0,
    revision: START_REVISION,
    receipts: 0,
    refuse: false,
    locked: [],
  };
}

/** Waiting work gains a point a tick, up to the ceiling, so low-priority work is never starved. */
export function agedPriority(op: Op, tick: number): number {
  return Math.min(TOP_PRIORITY, op.priority + Math.max(0, tick - op.queuedAt));
}

/** Ticks the attack lane still has to wait. */
export function gapLeft(state: State): number {
  return Math.max(0, state.attackReadyAt - state.tick);
}

/** True while a timer has anything to do. */
export function busy(state: State): boolean {
  return state.flight !== null || state.queues.command.length > 0 || state.queues.attack.length > 0 || gapLeft(state) > 0;
}

function ahead(a: Op, b: Op, tick: number): boolean {
  const difference = agedPriority(a, tick) - agedPriority(b, tick);
  return difference > 0 || (difference === 0 && a.id < b.id);
}

/** The command the socket takes next: the best of everything a lane may send right now. */
export function nextUp(state: State): Op | undefined {
  const eligible = [...state.queues.command, ...(gapLeft(state) === 0 ? state.queues.attack : [])];
  return eligible.reduce<Op | undefined>((best, op) => (!best || ahead(op, best, state.tick) ? op : best), undefined);
}

/** A lane's commands in the order they would leave it. */
export function sendOrder(state: State, lane: Lane): readonly Op[] {
  return [...state.queues[lane]].sort((a, b) => (ahead(a, b, state.tick) ? -1 : 1));
}

function submit(state: State, caller: Caller): Outcome {
  if (state.locked.includes(caller)) return { state, events: [], lamps: [] };
  const { intent, lane, priority } = CALLERS[caller];
  if (state.queues[lane].length >= LANE_LIMIT) return { state, events: [{ type: 'full', caller, lane }], lamps: [] };
  const op: Op = { id: state.nextId, caller, intent, lane, priority, queuedAt: state.tick, plannedOn: state.revision };
  return {
    state: { ...state, nextId: state.nextId + 1, queues: { ...state.queues, [lane]: [...state.queues[lane], op] } },
    events: [{ type: 'queued', op }],
    lamps: [],
  };
}

function settle(state: State, flight: Flight, events: Event[], lamps: (1 | 2 | 3)[]): State {
  const { op } = flight;
  const receipt = state.receipts + 1;
  if (!flight.refused) {
    const revision = state.revision + 1;
    events.push({ type: 'committed', op, revision, receipt });
    lamps.push(1);
    return { ...state, flight: null, revision, receipts: receipt };
  }
  // A refusal locks the automation that sent it, and nothing else. What it still had queued is not sent.
  const locked = CALLERS[op.caller].automation;
  const keep = (queue: readonly Op[]) => (locked ? queue.filter((queued) => queued.caller !== op.caller) : queue);
  const queues = { command: keep(state.queues.command), attack: keep(state.queues.attack) };
  const dropped = state.queues.command.length + state.queues.attack.length - queues.command.length - queues.attack.length;
  events.push({ type: 'refused', op, receipt, locked, dropped });
  if (locked) lamps.push(3);
  return { ...state, flight: null, queues, receipts: receipt, locked: locked ? [...state.locked, op.caller] : state.locked };
}

function dispatch(state: State, events: Event[], lamps: (1 | 2 | 3)[]): State {
  const op = nextUp(state);
  if (!op) {
    if (state.queues.attack.length > 0) events.push({ type: 'waiting', ticks: gapLeft(state) });
    return state;
  }
  const others = [...state.queues.command, ...state.queues.attack].filter((queued) => queued.id !== op.id);
  const heldAttack = gapLeft(state) > 0 ? state.queues.attack[0] : undefined;
  const outranked = others.find((queued) => queued.id < op.id && (queued.lane === op.lane || gapLeft(state) === 0));
  if (heldAttack) {
    events.push({ type: 'sent', op, reason: 'gap', passed: heldAttack });
    lamps.push(2);
  } else if (outranked) {
    events.push({ type: 'sent', op, reason: 'priority', passed: outranked });
  } else {
    events.push({ type: 'sent', op, reason: 'next' });
  }
  const refused = op.lane === 'attack' && state.refuse;
  return {
    ...state,
    queues: { ...state.queues, [op.lane]: state.queues[op.lane].filter((queued) => queued.id !== op.id) },
    flight: { op, phase: 'out', refused },
    attackReadyAt: op.lane === 'attack' ? state.tick + ATTACK_GAP : state.attackReadyAt,
    refuse: refused ? false : state.refuse,
  };
}

function tick(previous: State): Outcome {
  if (!busy(previous)) return { state: previous, events: [], lamps: [] };
  const events: Event[] = [];
  const lamps: (1 | 2 | 3)[] = [];
  let state: State = { ...previous, tick: previous.tick + 1 };
  if (state.flight?.phase === 'out') {
    // The command reached the game; its reply is on the way back. Nothing else is sent meanwhile.
    return { state: { ...state, flight: { ...state.flight, phase: 'back' } }, events, lamps };
  }
  if (state.flight) state = settle(state, state.flight, events, lamps);
  state = dispatch(state, events, lamps);
  return { state, events, lamps };
}

export function reduce(state: State, action: Action): Outcome {
  switch (action.type) {
    case 'submit':
      return submit(state, action.caller);
    case 'tick':
      return tick(state);
    case 'setRefuse':
      if (state.refuse === action.refuse) return { state, events: [], lamps: [] };
      return {
        state: { ...state, refuse: action.refuse },
        events: [{ type: action.refuse ? 'refuseArmed' : 'refuseCleared' }],
        lamps: [],
      };
    case 'reset':
      return { state: initial(), events: [], lamps: [] };
  }
}
