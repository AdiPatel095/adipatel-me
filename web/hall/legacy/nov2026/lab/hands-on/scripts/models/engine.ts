import { ON_OFF } from '../../../../content/models/shared.js';
import { ENGINE } from '../../../shared/models/engine/copy.js';
import {
  ATTACK_GAP, busy, CALLER_ORDER, CALLERS, gapLeft, initial, LANES, reduce, sendOrder,
  type Action, type Caller, type Event, type Op,
} from '../../../shared/models/engine/rules.js';
import {
  appendModelLog, canAnimate, carry, isControlDisabled, knock, markNextStep, motionPreference, setControlDisabled, setRocker,
  showStatement, type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const KEPT_TOKENS = 12;
const { labels, why } = ENGINE;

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

/** The chutes: pucks drop into two tubes, one at a time goes through the gate and back, and each ends as a token in the tray. */
export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => figure.querySelector<T>(selector)!;
  const keys = new Map(CALLER_ORDER.map((caller) => [caller, find<HTMLButtonElement>(`[data-engine-caller="${caller}"]`)] as const));
  const tubes = new Map(LANES.map((lane) => [lane, find(`[data-engine-queue="${lane}"]`)] as const));
  const attack = find('[data-engine-lane="attack"]');
  const attackHint = attack.querySelector<HTMLElement>('[data-engine-lane-hint]')!;
  const dial = find('[data-engine-gap]');
  const gate = find('[data-engine-gate]');
  const run = find('[data-engine-slot="live"]');
  const way = find('[data-engine-way]');
  const mind = find('[data-engine-stage]');
  const plan = find('[data-engine-plan]');
  const game = find('[data-engine-game]');
  const gameText = find('[data-engine-game-text]');
  const odometer = find('.odometer');
  const revision = find('[data-engine-revision]');
  const receipts = find('[data-engine-receipts]');
  const pile = find('[data-engine-tokens]');
  const refuse = find<HTMLButtonElement>('[data-engine-refuse]');
  const step = find<HTMLButtonElement>('[data-engine-step]');
  const reset = find<HTMLButtonElement>('[data-model-reset]');
  const tape = find('[data-model-log]');

  const pucks = new Map<number, HTMLElement>();
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);

  function puckFor(op: Op) {
    let puck = pucks.get(op.id);
    if (!puck) {
      puck = document.createElement('li');
      puck.className = 'puck';
      puck.dataset.kind = CALLERS[op.caller].automation ? 'automation' : 'direct';
      const priority = document.createElement('b');
      priority.textContent = String(op.priority);
      puck.append(labels.callerShort[op.caller], priority);
      puck.setAttribute('aria-label', labels.chip(op.caller, op.priority));
      pucks.set(op.id, puck);
    }
    return puck;
  }

  function place(animate: boolean, born?: Op) {
    const waiting = LANES.flatMap((lane) => state.queues[lane]);
    const alive = new Set([...waiting, ...(state.flight ? [state.flight.op] : [])].map((op) => op.id));
    const moving = [...pucks].filter(([id]) => alive.has(id)).map(([, puck]) => puck);
    if (born) moving.push(puckFor(born));
    carry(moving, () => {
      for (const [id, puck] of pucks) {
        if (alive.has(id)) continue;
        puck.remove();
        pucks.delete(id);
      }
      for (const lane of LANES) {
        const tube = tubes.get(lane)!;
        tube.replaceChildren(...sendOrder(state, lane).map(puckFor));
        tube.setAttribute('aria-label', labels.laneCount(lane, state.queues[lane].length));
      }
      gate.dataset.phase = state.flight?.phase ?? 'idle';
      way.dataset.phase = state.flight?.phase ?? 'idle';
      if (state.flight) {
        const puck = puckFor(state.flight.op);
        puck.toggleAttribute('data-refused', state.flight.phase === 'back' && state.flight.refused);
        if (puck.parentElement !== run) run.replaceChildren(puck);
      }
    }, animate, { ms: TICK_MS });
  }

  function render(animate: boolean, born?: Op) {
    place(animate, born);
    const left = gapLeft(state);
    attack.dataset.gap = left > 0 ? 'waiting' : 'open';
    attackHint.textContent = left > 0 ? labels.gapWaiting : labels.laneHint.attack;
    dial.style.setProperty('--gap', String(left / ATTACK_GAP));
    revision.textContent = String(state.revision);
    receipts.textContent = String(state.receipts);
    game.dataset.state = state.refuse ? 'refusing' : 'accepting';
    gameText.textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    if (refuse.getAttribute('aria-checked') !== String(state.refuse)) setRocker(refuse, state.refuse, ON_OFF);
    for (const [caller, key] of keys) {
      const locked = state.locked.includes(caller);
      key.toggleAttribute('data-locked', locked);
      key.querySelector<HTMLElement>('[data-engine-lock]')!.hidden = !locked;
      setControlDisabled(key, locked ? `${figure.id}-locked-${caller}` : null);
    }
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Rings the key that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = keys.get('builder');
    else if (next === '2') target = keys.get(state.queues.attack.length >= 1 && gapLeft(state) > 0 ? 'builder' : 'raider');
    else if (next === '3') target = state.refuse ? keys.get('raider') : refuse;
    for (const control of [...keys.values(), refuse]) control.toggleAttribute('data-cued', control === target && !isControlDisabled(control));
  }

  function drop(receipt: number, refused: boolean) {
    const token = document.createElement('li');
    token.className = 'token';
    token.toggleAttribute('data-refused', refused);
    token.textContent = String(receipt);
    carry([token], () => pile.append(token), canAnimate(env));
    while (pile.children.length > KEPT_TOKENS) pile.firstElementChild!.remove();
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
    appendModelLog(tape, text);
  }

  function apply(action: Action) {
    const outcome = reduce(state, action);
    state = outcome.state;
    const animate = action.type !== 'reset' && canAnimate(env);
    let born: Op | undefined;
    const settled = outcome.events.some((event) => event.type === 'committed' || event.type === 'refused');
    for (const event of outcome.events) {
      if (!(settled && event.type === 'sent' && event.reason === 'next') && !(settled && event.type === 'waiting')) say(sentence(event));
      if (event.type === 'queued' || event.type === 'sent') {
        if (event.type === 'queued') born = event.op;
        mind.dataset.engineStage = event.type === 'queued' ? '1' : '2';
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      } else if (event.type === 'committed' || event.type === 'refused') {
        mind.dataset.engineStage = '3';
        drop(event.receipt, event.type === 'refused');
        knock(odometer, env);
      }
    }
    if (action.type === 'reset') {
      mind.dataset.engineStage = '0';
      plan.textContent = labels.engineIdle;
      lastLine = '';
      for (const puck of pucks.values()) puck.remove();
      pucks.clear();
      pile.replaceChildren();
    }
    render(animate, born);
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
    render(false);
    schedule();
  });

  setControlDisabled(refuse, null);
  setControlDisabled(reset, null);
  markNextStep(figure);
  render(false);
}
