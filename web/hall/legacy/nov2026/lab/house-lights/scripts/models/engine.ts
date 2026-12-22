import { ON_OFF } from '../../../../content/models/shared.js';
import { ENGINE } from '../../../shared/models/engine/copy.js';
import {
  busy, CALLER_ORDER, gapLeft, initial, LANES, reduce, sendOrder,
  type Action, type Caller, type Event, type Op,
} from '../../../shared/models/engine/rules.js';
import {
  appendModelLog, canAnimate, flare, isControlDisabled, markNextStep, motionPreference, setControlDisabled, setToggle,
  showStatement, type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const KEPT_RECEIPTS = 4;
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

/** The cue stack: presses stand by in two stacks, one cue at a time goes live, and each ends in a filed receipt. */
export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const sheet = figure.querySelector<HTMLElement>('[data-engine]')!;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => sheet.querySelector<T>(selector)!;
  const words = JSON.parse(sheet.dataset.words!) as { cue: string; accepted: string; refused: string };
  const pads = new Map(CALLER_ORDER.map((caller) => [caller, find<HTMLButtonElement>(`[data-engine-caller="${caller}"]`)] as const));
  const stacks = new Map(LANES.map((lane) => [lane, find(`[data-engine-queue="${lane}"]`)] as const));
  const attack = find('[data-engine-lane="attack"]');
  const attackHint = attack.querySelector<HTMLElement>('[data-engine-lane-hint]')!;
  const clock = find('[data-engine-gap]');
  const beam = find('[data-engine-beam]');
  const live = find('[data-engine-slot="live"]');
  const engine = find('[data-engine-stage]');
  const plan = find('[data-engine-plan]');
  const game = find('[data-engine-game]');
  const gameText = find('[data-engine-game-text]');
  const stateBand = find('.cues__state');
  const revision = find('[data-engine-revision]');
  const receipts = find('[data-engine-receipts]');
  const filed = find('[data-engine-receipt-list]');
  const refuse = figure.querySelector<HTMLButtonElement>('[data-engine-refuse]')!;
  const step = figure.querySelector<HTMLButtonElement>('[data-engine-step]')!;
  const reset = figure.querySelector<HTMLButtonElement>('[data-model-reset]')!;
  const log = figure.querySelector<HTMLElement>('[data-model-log]')!;

  const rows = new Map<number, HTMLElement>();
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);
  const cell = (className: string, text: string) => {
    const node = document.createElement('span');
    node.className = className;
    node.textContent = text;
    return node;
  };

  function rowFor(op: Op) {
    let row = rows.get(op.id);
    if (!row) {
      row = document.createElement('li');
      row.className = 'cue';
      row.dataset.caller = op.caller;
      row.append(cell('cue__no', `${words.cue} ${op.id}`), cell('cue__who', `${labels.callerShort[op.caller]}: ${op.intent}`), cell('cue__pri', String(op.priority)));
      row.setAttribute('aria-label', labels.chip(op.caller, op.priority));
      rows.set(op.id, row);
    }
    return row;
  }

  function render() {
    const standing = LANES.flatMap((lane) => state.queues[lane]);
    const alive = new Set([...standing, ...(state.flight ? [state.flight.op] : [])].map((op) => op.id));
    for (const [id, row] of rows) {
      if (alive.has(id)) continue;
      row.remove();
      rows.delete(id);
    }
    for (const lane of LANES) {
      const stack = stacks.get(lane)!;
      const order = sendOrder(state, lane).map(rowFor);
      // Only touch the list when the order changed, so a cue standing by does not fade in again.
      if (order.length !== stack.children.length || order.some((row, index) => stack.children[index] !== row)) stack.replaceChildren(...order);
      stack.setAttribute('aria-label', labels.laneCount(lane, state.queues[lane].length));
    }
    if (state.flight) {
      const row = rowFor(state.flight.op);
      row.toggleAttribute('data-refused', state.flight.phase === 'back' && state.flight.refused);
      if (row.parentElement !== live) live.replaceChildren(row);
    }
    beam.dataset.phase = state.flight?.phase ?? 'idle';

    const left = gapLeft(state);
    attack.dataset.gap = left > 0 ? 'waiting' : 'open';
    attackHint.textContent = left > 0 ? labels.gapWaiting : labels.laneHint.attack;
    clock.textContent = String(left);
    revision.textContent = String(state.revision);
    receipts.textContent = String(state.receipts);
    game.dataset.state = state.refuse ? 'refusing' : 'accepting';
    gameText.textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    if (refuse.getAttribute('aria-checked') !== String(state.refuse)) setToggle(refuse, state.refuse, ON_OFF);
    for (const [caller, pad] of pads) {
      const locked = state.locked.includes(caller);
      pad.toggleAttribute('data-locked', locked);
      pad.querySelector<HTMLElement>('[data-engine-lock]')!.hidden = !locked;
      setControlDisabled(pad, locked ? `${figure.id}-locked-${caller}` : null);
    }
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Lights the control that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = pads.get('builder');
    else if (next === '2') target = pads.get(state.queues.attack.length >= 1 && gapLeft(state) > 0 ? 'builder' : 'raider');
    else if (next === '3') target = state.refuse ? pads.get('raider') : refuse;
    for (const control of [...pads.values(), refuse]) control.toggleAttribute('data-cued', control === target && !isControlDisabled(control));
  }

  function file(op: Op, receipt: number, refused: boolean) {
    const item = document.createElement('li');
    item.toggleAttribute('data-refused', refused);
    const result = document.createElement('b');
    result.textContent = refused ? words.refused : words.accepted;
    item.append(`${receipt} · ${labels.callerShort[op.caller]} · ${op.intent}`, result);
    filed.prepend(item);
    while (filed.children.length > KEPT_RECEIPTS) filed.lastElementChild!.remove();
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
    // A reply and the next send can land on one tick. The reply is the news; a plain send is not.
    const settled = outcome.events.some((event) => event.type === 'committed' || event.type === 'refused');
    for (const event of outcome.events) {
      if (!(settled && event.type === 'sent' && event.reason === 'next') && !(settled && event.type === 'waiting')) say(sentence(event));
      if (event.type === 'queued' || event.type === 'sent') {
        engine.dataset.engineStage = event.type === 'queued' ? '1' : '2';
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      } else if (event.type === 'committed' || event.type === 'refused') {
        engine.dataset.engineStage = '3';
        file(event.op, event.receipt, event.type === 'refused');
        flare(stateBand, event.type === 'refused' ? 'var(--warn)' : 'var(--lit)', env);
      }
    }
    if (action.type === 'reset') {
      engine.dataset.engineStage = '0';
      plan.textContent = labels.engineIdle;
      lastLine = '';
      for (const row of rows.values()) row.remove();
      rows.clear();
      filed.replaceChildren();
    }
    render();
    for (const lamp of outcome.lamps) showStatement(figure, lamp, ENGINE.statements[lamp - 1], env);
    cue();
    if (timer === undefined) schedule();
  }

  for (const [caller, pad] of pads) {
    pad.addEventListener('click', () => {
      if (!isControlDisabled(pad)) apply({ type: 'submit', caller: caller as Caller });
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
