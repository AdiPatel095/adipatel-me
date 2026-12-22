import { ON_OFF } from '../../../../content/models/shared.js';
import { ENGINE } from '../../../shared/models/engine/copy.js';
import {
  busy, CALLER_ORDER, gapLeft, initial, LANES, reduce, sendOrder,
  type Action, type Caller, type Event, type Op,
} from '../../../shared/models/engine/rules.js';
import { ENGINE_SITE } from '../../geometry.js';
import { machine, makeVol, setVol } from '../solid.js';
import {
  appendModelLog, canAnimate, isControlDisabled, markNextStep, motionPreference, read, setControlDisabled, setTick,
  showStatement, type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const { labels, why } = ENGINE;
const { beds, out, receipts } = ENGINE_SITE;

function sentence(event: Event): string {
  switch (event.type) {
    case 'queued': return why.queued(event.op.caller, event.op.intent, event.op.lane);
    case 'full': return why.full(event.caller, event.lane);
    case 'sent':
      if (event.reason === 'gap') return why.sentPastGap(event.op.caller, event.op.intent);
      if (event.reason === 'priority' && event.passed) return why.sentByPriority(event.op.caller, event.op.intent, event.passed.caller);
      return why.sent(event.op.caller, event.op.intent);
    case 'waiting': return why.waiting;
    case 'committed': return why.committed(event.op.caller, event.op.intent, event.revision, event.receipt);
    case 'refused': return event.locked ? why.refusedLocked(event.op.caller, event.dropped) : why.refused(event.op.caller);
    case 'refuseArmed': return why.refuseArmed;
    case 'refuseCleared': return why.refuseCleared;
  }
}

/** The engine on the board: commands are blocks queued on two beds, one at a time crosses the bridge to the game, and the receipts pile up. */
export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => figure.querySelector<T>(selector)!;
  const sheet = find('[data-engine]');
  const words = { nothing: sheet.dataset.nothing!, idle: sheet.dataset.idle! };
  const keys = new Map(CALLER_ORDER.map((caller) => [caller, find<HTMLButtonElement>(`[data-engine-caller="${caller}"]`)] as const));
  const refuse = find<HTMLButtonElement>('[data-engine-refuse]');
  const step = find<HTMLButtonElement>('[data-engine-step]');
  const reset = find<HTMLButtonElement>('[data-model-reset]');
  const log = find('[data-model-log]');
  const site = machine('engine');
  const yard = site?.querySelector<HTMLElement>('[data-ops]');
  const callerBlocks = new Map(CALLER_ORDER.map((caller) => [caller, site?.querySelector<HTMLElement>(`[data-caller="${caller}"]`)] as const));
  const bedPads = new Map(LANES.map((lane) => [lane, site?.querySelector<HTMLElement>(`[data-bed="${lane}"]`)] as const));
  const tower = site?.querySelector<HTMLElement>('[data-game]');
  const pile = site?.querySelector<HTMLElement>('[data-receipts]');

  const blocks = new Map<number, HTMLElement>();
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';
  let plan: string = labels.engineIdle;

  const stepping = () => !canAnimate(env);
  const named = (op: Op) => `${labels.callerShort[op.caller]}: ${op.intent}`;

  function renderBoard() {
    if (!yard) return;
    const waiting = LANES.flatMap((lane) => state.queues[lane]);
    const alive = new Set([...waiting, ...(state.flight ? [state.flight.op] : [])].map((op) => op.id));
    for (const [id, block] of blocks) {
      if (alive.has(id)) continue;
      block.remove();
      blocks.delete(id);
    }
    const blockFor = (op: Op, at: { x: number; y: number }) => {
      let block = blocks.get(op.id);
      if (!block) {
        // A new command starts at its caller's block and travels to its bed.
        const from = ENGINE_SITE.callers;
        block = makeVol(yard, { x: from.x + CALLER_ORDER.indexOf(op.caller) * from.pitch + 1, y: from.y + 0.5, w: 2.5, d: 2, h: 1.4 }, 'card');
        blocks.set(op.id, block);
        void block.offsetWidth;
      }
      setVol(block, at);
      return block;
    };
    // The command that leaves next is the one nearest the bridge.
    for (const lane of LANES) {
      sendOrder(state, lane).forEach((op, index) => {
        blockFor(op, { x: beds[lane].x + 1.25, y: beds.y + beds.d - 2.5 - index * beds.pitch }).dataset.kind = 'card';
      });
      const pad = bedPads.get(lane);
      if (pad) pad.dataset.kind = lane === 'attack' && gapLeft(state) > 0 ? 'live' : 'pad';
    }
    if (state.flight) {
      const { op, phase, refused } = state.flight;
      const block = blockFor(op, phase === 'out' ? { x: out.x, y: out.y } : { x: receipts.x + 0.5, y: receipts.y - 3 });
      block.dataset.kind = phase === 'back' && refused ? 'wrong' : 'live';
    }
    for (const [caller, block] of callerBlocks) {
      if (block) setVol(block, { h: state.locked.includes(caller) ? 0.5 : 2 }, state.locked.includes(caller) ? 'wrong' : 'card');
    }
    if (tower) tower.dataset.kind = state.refuse ? 'wrong' : 'foam';
    if (pile) setVol(pile, { h: Math.min(9, 0.2 + state.receipts * receipts.step) });
  }

  function render() {
    renderBoard();
    const left = gapLeft(state);
    read(figure, 'revision', String(state.revision));
    read(figure, 'receipts', String(state.receipts));
    read(figure, 'plan', plan, plan === labels.engineIdle ? 'quiet' : undefined);
    for (const lane of LANES) {
      const queue = sendOrder(state, lane);
      read(figure, `lane-${lane}`, queue.length ? queue.map(named).join(', ') : words.nothing, queue.length ? undefined : 'quiet');
    }
    read(figure, 'gap', left > 0 ? `${labels.gapWaiting}: ${left}` : labels.gapOpen, left > 0 ? 'live' : 'quiet');
    read(figure, 'socket', state.flight ? `${state.flight.phase === 'out' ? labels.out : labels.back}: ${named(state.flight.op)}` : words.idle,
      state.flight ? (state.flight.phase === 'back' && state.flight.refused ? 'wrong' : 'live') : 'quiet');
    read(figure, 'game', state.refuse ? labels.gameRefusing : labels.gameAccepting, state.refuse ? 'wrong' : undefined);
    if (refuse.getAttribute('aria-checked') !== String(state.refuse)) setTick(refuse, state.refuse, ON_OFF);
    for (const [caller, key] of keys) {
      const locked = state.locked.includes(caller);
      key.toggleAttribute('data-locked', locked);
      key.querySelector<HTMLElement>('[data-engine-lock]')!.hidden = !locked;
      setControlDisabled(key, locked ? `${figure.id}-locked-${caller}` : null);
    }
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Marks the control that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = keys.get('builder');
    else if (next === '2') target = keys.get(state.queues.attack.length >= 1 && gapLeft(state) > 0 ? 'builder' : 'raider');
    else if (next === '3') target = state.refuse ? keys.get('raider') : refuse;
    for (const control of [...keys.values(), refuse]) control.toggleAttribute('data-cued', control === target && !isControlDisabled(control));
  }

  function schedule() {
    window.clearTimeout(timer);
    timer = undefined;
    if (stepping() || !busy(state)) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      apply({ type: 'tick' });
    }, TICK_MS);
  }

  function say(text: string) {
    if (text === lastLine) return;
    lastLine = text;
    appendModelLog(log, text);
  }

  function apply(action: Action) {
    const outcome = reduce(state, action);
    state = outcome.state;
    const settled = outcome.events.some((event) => event.type === 'committed' || event.type === 'refused');
    for (const event of outcome.events) {
      if (!(settled && event.type === 'sent' && event.reason === 'next') && !(settled && event.type === 'waiting')) say(sentence(event));
      if (event.type === 'queued' || event.type === 'sent') {
        plan = `${labels.engineSteps[event.type === 'queued' ? 0 : 1]}: ${labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn)}`;
      } else if (event.type === 'committed' || event.type === 'refused') {
        plan = labels.engineSteps[2];
      }
    }
    if (action.type === 'reset') {
      plan = labels.engineIdle;
      lastLine = '';
      for (const block of blocks.values()) block.remove();
      blocks.clear();
    }
    render();
    for (const lamp of outcome.lamps) showStatement(figure, lamp, ENGINE.statements[lamp - 1], env);
    cue();
    if (timer === undefined) schedule();
  }

  for (const [caller, key] of keys) {
    key.addEventListener('click', () => {
      if (!isControlDisabled(key)) apply({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.addEventListener('click', () => {
    if (!isControlDisabled(refuse)) apply({ type: 'setRefuse', refuse: !state.refuse });
  });
  step.addEventListener('click', () => apply({ type: 'tick' }));
  reset.addEventListener('click', () => {
    if (isControlDisabled(reset)) return;
    window.clearTimeout(timer);
    timer = undefined;
    apply({ type: 'reset' });
    reset.focus({ preventScroll: true });
  });
  motionPreference().addEventListener('change', () => {
    render();
    schedule();
  });

  setControlDisabled(refuse, null);
  setControlDisabled(reset, null);
  markNextStep(figure);
  render();
}
