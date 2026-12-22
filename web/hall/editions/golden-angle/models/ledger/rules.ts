/**
 * LEA, reduced to its two flows. A chat in the app is one thread on the server, and a request in it can change
 * the data or the app itself. Research runs on a schedule: agents bring evidence, the server works out a value.
 * Pure rules, driven by ticks.
 */
export const COMPANIES = ['a', 'b', 'c', 'd'] as const;
export type Company = typeof COMPANIES[number];

/** Tiles a chat request can add to the model's app, in the order they are added. */
export const FEATURES = ['savings', 'trip', 'year'] as const;
export type Feature = typeof FEATURES[number];

/** Research agents that work at once. */
export const WORKERS = 2;
/** Chat requests the server holds before it refuses more. */
export const CHAT_LIMIT = 3;
export const START_REVISION = 412;
export const START_BUILD = 14;

export type Kind = 'data' | 'app';
/** A request waits its turn, goes into the thread, then takes its kind's path. */
export type Phase = 'queued' | 'thread' | 'tool' | 'check' | 'edit' | 'tests' | 'build';
export const PATHS = {
  data: ['thread', 'tool', 'check'],
  app: ['thread', 'edit', 'tests', 'build'],
} as const satisfies Record<Kind, readonly Phase[]>;

export interface Job {
  id: number;
  kind: Kind;
  phase: Phase;
  /** The thread turn it became, once it has started. */
  turn: number;
  feature?: Feature;
}

export interface Message {
  id: number;
  kind: Kind;
  feature?: Feature;
  status: 'running' | 'done';
  /** It finished while the app was closed, and the app has not been opened since. */
  unseen: boolean;
}

/** What a research agent finds on a given day. */
export type Finding = 'changed' | 'weighed' | 'quiet' | 'unsourced';
/** What the server calls the review. */
export type Verdict = 'revised' | 'held' | 'nothing' | 'needs';
export const VERDICT_OF = { changed: 'revised', weighed: 'held', quiet: 'nothing', unsourced: 'needs' } as const satisfies Record<Finding, Verdict>;

/** Three cases in dollars a share and their chances in percent: bear, base, bull. */
export interface Cases {
  values: readonly [number, number, number];
  chances: readonly [number, number, number];
}

/** Each company has two sets of inputs. New evidence that changes the forecast moves it to the other one. */
export const INPUTS = {
  a: [{ values: [90, 120, 160], chances: [25, 50, 25] }, { values: [95, 130, 170], chances: [25, 50, 25] }],
  b: [{ values: [40, 60, 95], chances: [30, 50, 20] }, { values: [35, 55, 90], chances: [35, 50, 15] }],
  c: [{ values: [200, 260, 340], chances: [20, 55, 25] }, { values: [200, 275, 350], chances: [20, 55, 25] }],
  d: [{ values: [15, 24, 40], chances: [25, 50, 25] }, { values: [15, 26, 42], chances: [25, 50, 25] }],
} as const satisfies Record<Company, readonly [Cases, Cases]>;

/** What each agent finds, run by run. The list repeats. */
export const DAYS = [
  { a: 'changed', b: 'quiet', c: 'weighed', d: 'unsourced' },
  { a: 'quiet', b: 'changed', c: 'quiet', d: 'weighed' },
  { a: 'weighed', b: 'quiet', c: 'changed', d: 'quiet' },
] as const satisfies readonly Record<Company, Finding>[];

/** Ticks each company's research takes, so only one report reaches the server at a time. */
const RESEARCH_TICKS: Record<Company, number> = { a: 2, b: 3, c: 2, d: 2 };

export interface Review {
  company: Company;
  phase: 'waiting' | 'researching' | 'check' | 'done';
  left: number;
}

export interface Holding {
  /** Which of the company's two sets of inputs is in force. */
  variant: 0 | 1;
  verdict: Verdict | null;
}

export interface State {
  tick: number;
  nextId: number;
  appOpen: boolean;
  /** Unfinished chat requests, oldest first. Only the first is ever past `queued`. */
  jobs: readonly Job[];
  /** The conversation as the server keeps it. */
  history: readonly Message[];
  /** Turns the one thread has taken. */
  turns: number;
  revision: number;
  build: number;
  features: readonly Feature[];
  /** Research runs started. */
  runs: number;
  running: boolean;
  reviews: readonly Review[];
  holdings: Record<Company, Holding>;
}

export type Action =
  | { type: 'ask'; kind: Kind }
  | { type: 'setApp'; open: boolean }
  | { type: 'runResearch' }
  | { type: 'tick' }
  | { type: 'reset' };

export type Event =
  | { type: 'asked'; job: Job; ahead: number }
  | { type: 'chatFull' }
  | { type: 'appComplete' }
  | { type: 'turn'; job: Job }
  | { type: 'step'; job: Job }
  | { type: 'applied'; job: Job; revision: number; seen: boolean }
  | { type: 'shipped'; job: Job; build: number; feature: Feature; seen: boolean }
  | { type: 'appClosed'; unfinished: number }
  | { type: 'appOpened'; messages: number; landed: number }
  | { type: 'runStarted'; run: number }
  | { type: 'reported'; company: Company; finding: Finding }
  | { type: 'reviewed'; company: Company; verdict: Verdict; was: number; now: number }
  | { type: 'runFinished'; run: number };

export interface Outcome {
  state: State;
  events: readonly Event[];
  /** "What it shows" statements this action demonstrated. */
  lamps: readonly (1 | 2 | 3)[];
}

function waitingReviews(): Review[] {
  return COMPANIES.map((company) => ({ company, phase: 'waiting', left: 0 }));
}

export function initial(): State {
  return {
    tick: 0,
    nextId: 1,
    appOpen: true,
    jobs: [],
    history: [],
    turns: 0,
    revision: START_REVISION,
    build: START_BUILD,
    features: [],
    runs: 0,
    running: false,
    reviews: waitingReviews(),
    holdings: { a: { variant: 0, verdict: null }, b: { variant: 0, verdict: null }, c: { variant: 0, verdict: null }, d: { variant: 0, verdict: null } },
  };
}

/** The server's arithmetic: each case's value times its chance. */
export function weighted({ values, chances }: Cases): number {
  return Math.round(values.reduce((sum, value, index) => sum + value * chances[index], 0)) / 100;
}

export function inputsOf(state: State, company: Company): Cases {
  return INPUTS[company][state.holdings[company].variant];
}

export function valueOf(state: State, company: Company): number {
  return weighted(inputsOf(state, company));
}

/** What the agents find on the run in progress, or on the next one. */
export function findings(state: State): Record<Company, Finding> {
  return DAYS[(Math.max(state.runs, 1) - 1) % DAYS.length];
}

/** The inputs a report proposes: the other set when the evidence changed the forecast. */
export function proposed(state: State, company: Company): Cases {
  const { variant } = state.holdings[company];
  return INPUTS[company][findings(state)[company] === 'changed' ? (variant === 0 ? 1 : 0) : variant];
}

/** True while a timer has anything to do. */
export function busy(state: State): boolean {
  return state.jobs.length > 0 || state.running;
}

const none: Outcome['lamps'] = [];

function ask(state: State, kind: Kind): Outcome {
  if (!state.appOpen) return { state, events: [], lamps: none };
  if (state.jobs.length >= CHAT_LIMIT) return { state, events: [{ type: 'chatFull' }], lamps: none };
  const taken = new Set([...state.features, ...state.jobs.map((job) => job.feature)]);
  const feature = kind === 'app' ? FEATURES.find((candidate) => !taken.has(candidate)) : undefined;
  if (kind === 'app' && !feature) return { state, events: [{ type: 'appComplete' }], lamps: none };
  const job: Job = { id: state.nextId, kind, phase: 'queued', turn: 0, ...(feature ? { feature } : {}) };
  return {
    state: {
      ...state,
      nextId: state.nextId + 1,
      jobs: [...state.jobs, job],
      history: [...state.history, { id: job.id, kind, ...(feature ? { feature } : {}), status: 'running', unseen: false }],
    },
    events: [{ type: 'asked', job, ahead: state.jobs.length }],
    lamps: none,
  };
}

function setApp(state: State, open: boolean): Outcome {
  if (state.appOpen === open) return { state, events: [], lamps: none };
  if (!open) return { state: { ...state, appOpen: false }, events: [{ type: 'appClosed', unfinished: state.jobs.length }], lamps: none };
  // Opening the app loads the conversation from the server, with whatever finished while it was closed.
  const landed = state.history.filter((message) => message.unseen).length;
  return {
    state: { ...state, appOpen: true, history: state.history.map((message) => ({ ...message, unseen: false })) },
    events: [{ type: 'appOpened', messages: state.history.length, landed }],
    lamps: state.history.length > 0 ? [1] : none,
  };
}

function startWorkers(reviews: readonly Review[]): Review[] {
  let free = WORKERS - reviews.filter((review) => review.phase === 'researching').length;
  return reviews.map((review) => {
    if (review.phase !== 'waiting' || free <= 0) return review;
    free -= 1;
    return { ...review, phase: 'researching', left: RESEARCH_TICKS[review.company] };
  });
}

function runResearch(state: State): Outcome {
  if (state.running) return { state, events: [], lamps: none };
  const runs = state.runs + 1;
  return {
    state: { ...state, runs, running: true, reviews: startWorkers(waitingReviews()) },
    events: [{ type: 'runStarted', run: runs }],
    lamps: none,
  };
}

function finish(state: State, job: Job, events: Event[], lamps: (1 | 2 | 3)[]): State {
  const seen = state.appOpen;
  const history = state.history.map((message): Message => (message.id === job.id ? { ...message, status: 'done', unseen: !seen } : message));
  const jobs = state.jobs.slice(1);
  if (job.kind === 'app' && job.feature) {
    const build = state.build + 1;
    events.push({ type: 'shipped', job, build, feature: job.feature, seen });
    lamps.push(2);
    return { ...state, jobs, history, build, features: [...state.features, job.feature] };
  }
  const revision = state.revision + 1;
  events.push({ type: 'applied', job, revision, seen });
  return { ...state, jobs, history, revision };
}

function chatTick(previous: State, events: Event[], lamps: (1 | 2 | 3)[]): State {
  let state = previous;
  const [head] = state.jobs;
  if (head && head.phase !== 'queued') {
    const path: readonly Phase[] = PATHS[head.kind];
    const next = path[path.indexOf(head.phase) + 1];
    if (next) {
      const moved: Job = { ...head, phase: next };
      events.push({ type: 'step', job: moved });
      return { ...state, jobs: [moved, ...state.jobs.slice(1)] };
    }
    state = finish(state, head, events, lamps);
  }
  // One request at a time: the next one starts only when nothing is ahead of it.
  const [next] = state.jobs;
  if (next?.phase === 'queued') {
    const turn: Job = { ...next, phase: 'thread', turn: state.turns + 1 };
    events.push({ type: 'turn', job: turn });
    state = { ...state, turns: turn.turn, jobs: [turn, ...state.jobs.slice(1)] };
  }
  return state;
}

function researchTick(previous: State, events: Event[], lamps: (1 | 2 | 3)[]): State {
  if (!previous.running) return previous;
  const found = findings(previous);
  const holdings = { ...previous.holdings };
  const reviews = startWorkers(previous.reviews.map((review): Review => {
    const { company } = review;
    if (review.phase === 'check') {
      const finding = found[company];
      const was = valueOf(previous, company);
      const variant = finding === 'changed' ? (holdings[company].variant === 0 ? 1 : 0) : holdings[company].variant;
      holdings[company] = { variant, verdict: VERDICT_OF[finding] };
      events.push({ type: 'reviewed', company, verdict: VERDICT_OF[finding], was, now: weighted(INPUTS[company][variant]) });
      return { ...review, phase: 'done' };
    }
    if (review.phase !== 'researching') return review;
    if (review.left > 1) return { ...review, left: review.left - 1 };
    events.push({ type: 'reported', company, finding: found[company] });
    return { ...review, phase: 'check', left: 0 };
  }));
  const running = reviews.some((review) => review.phase !== 'done');
  if (!running) {
    events.push({ type: 'runFinished', run: previous.runs });
    lamps.push(3);
  }
  return { ...previous, reviews, holdings, running };
}

function tick(previous: State): Outcome {
  if (!busy(previous)) return { state: previous, events: [], lamps: none };
  const events: Event[] = [];
  const lamps: (1 | 2 | 3)[] = [];
  let state: State = { ...previous, tick: previous.tick + 1 };
  state = chatTick(state, events, lamps);
  state = researchTick(state, events, lamps);
  return { state, events, lamps };
}

export function reduce(state: State, action: Action): Outcome {
  switch (action.type) {
    case 'ask':
      return ask(state, action.kind);
    case 'setApp':
      return setApp(state, action.open);
    case 'runResearch':
      return runResearch(state);
    case 'tick':
      return tick(state);
    case 'reset':
      return { state: initial(), events: [], lamps: none };
  }
}
