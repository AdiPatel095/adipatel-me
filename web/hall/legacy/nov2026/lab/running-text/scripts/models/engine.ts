import { ENGINE } from '../../../shared/models/engine/copy.js';
import {
  busy, CALLER_ORDER, CALLERS, gapLeft, initial, LANES, reduce, sendOrder,
  type Action, type Caller, type Event, type Op,
} from '../../../shared/models/engine/rules.js';
import {
  appendModelLog, canAnimate, flash, flip, isControlDisabled, markNextStep, motionPreference, setControlDisabled,
  setSwitch, showStatement, type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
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

export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const diagram = figure.querySelector<HTMLElement>('[data-engine]')!;
  const callers = new Map(CALLER_ORDER.map((caller) =>
    [caller, diagram.querySelector<HTMLButtonElement>(`[data-engine-caller="${caller}"]`)!] as const));
  const queues = new Map(LANES.map((lane) => [lane, diagram.querySelector<HTMLElement>(`[data-engine-queue="${lane}"]`)!] as const));
  const attackLane = diagram.querySelector<HTMLElement>('[data-engine-lane="attack"]')!;
  const attackHint = attackLane.querySelector<HTMLElement>('[data-engine-lane-hint]')!;
  const gap = diagram.querySelector<HTMLElement>('[data-engine-gap]')!;
  const slots = {
    out: diagram.querySelector<HTMLElement>('[data-engine-slot="out"]')!,
    back: diagram.querySelector<HTMLElement>('[data-engine-slot="back"]')!,
  };
  const engine = diagram.querySelector<HTMLElement>('[data-engine-stage]')!;
  const plan = diagram.querySelector<HTMLElement>('[data-engine-plan]')!;
  const game = diagram.querySelector<HTMLElement>('[data-engine-game]')!;
  const gameText = game.querySelector<HTMLElement>('[data-engine-game-text]')!;
  const stateBand = diagram.querySelector<HTMLElement>('.en__state')!;
  const revision = diagram.querySelector<HTMLElement>('[data-engine-revision]')!;
  const receipts = diagram.querySelector<HTMLElement>('[data-engine-receipts]')!;
  const refuse = figure.querySelector<HTMLButtonElement>('[data-engine-refuse]')!;
  const step = figure.querySelector<HTMLButtonElement>('[data-engine-step]')!;
  const reset = figure.querySelector<HTMLButtonElement>('[data-model-reset]')!;
  const log = figure.querySelector<HTMLElement>('[data-model-log]')!;

  const chips = new Map<number, HTMLElement>();
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);

  function chipFor(op: Op) {
    let chip = chips.get(op.id);
    if (!chip) {
      chip = document.createElement('li');
      chip.className = 'word';
      chip.dataset.caller = op.caller;
      chip.dataset.kind = CALLERS[op.caller].automation ? 'automation' : 'direct';
      chip.textContent = labels.callerShort[op.caller];
      const priority = document.createElement('b');
      priority.textContent = String(op.priority);
      chip.append(priority);
      chip.setAttribute('aria-label', labels.chip(op.caller, op.priority));
      chips.set(op.id, chip);
    }
    return chip;
  }

  /** The command in flight runs the length of its line: out to the game, then back with the reply. */
  function run(animate: boolean) {
    for (const chip of chips.values()) chip.getAnimations().filter((animation) => animation.id === 'run').forEach((animation) => animation.cancel());
    if (!state.flight) return;
    const chip = chips.get(state.flight.op.id);
    const slot = slots[state.flight.phase];
    if (!chip) return;
    const distance = Math.max(0, slot.clientWidth - chip.offsetWidth);
    const [from, to] = state.flight.phase === 'out' ? [0, distance] : [distance, 0];
    const motion = chip.animate([{ translate: `${from}px 0` }, { translate: `${to}px 0` }],
      { duration: animate ? TICK_MS : 0, easing: 'linear', fill: 'forwards' });
    motion.id = 'run';
  }

  /** Puts every command's chip where the state says it is, travelling there when motion is allowed. */
  function place(animate: boolean, born: Op | undefined) {
    const queued = LANES.flatMap((lane) => state.queues[lane]);
    const live = new Set([...queued, ...(state.flight ? [state.flight.op] : [])].map((op) => op.id));
    const moving = [...chips].filter(([id, chip]) => live.has(id) && chip.isConnected).map(([, chip]) => chip);
    flip(moving, () => {
      for (const [id, chip] of chips) {
        if (live.has(id)) continue;
        chip.remove();
        chips.delete(id);
      }
      for (const lane of LANES) {
        const queue = queues.get(lane)!;
        for (const op of sendOrder(state, lane)) queue.append(chipFor(op));
        queue.setAttribute('aria-label', labels.laneCount(lane, state.queues[lane].length));
      }
      if (state.flight) {
        const chip = chipFor(state.flight.op);
        chip.toggleAttribute('data-refused', state.flight.phase === 'back' && state.flight.refused);
        slots[state.flight.phase].append(chip);
      }
    }, animate, false);
    run(animate);

    if (born && animate) {
      const chip = chips.get(born.id);
      const from = callers.get(born.caller)!.getBoundingClientRect();
      if (chip?.isConnected) {
        const to = chip.getBoundingClientRect();
        chip.animate([
          { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(0.6)`, opacity: 0 },
          { opacity: 1, offset: 0.2 },
          { transform: 'none', opacity: 1 },
        ], { duration: 360, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
      }
    }
  }

  function render(animate: boolean, born?: Op) {
    place(animate, born);
    const left = gapLeft(state);
    attackLane.dataset.gap = left > 0 ? 'waiting' : 'open';
    attackHint.textContent = left > 0 ? labels.gapWaiting : labels.laneHint.attack;
    [...gap.children].forEach((mark, index) => mark.toggleAttribute('data-on', index < left));
    revision.textContent = String(state.revision);
    receipts.textContent = String(state.receipts);
    game.dataset.state = state.refuse ? 'refusing' : 'accepting';
    gameText.textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    if (refuse.getAttribute('aria-checked') !== String(state.refuse)) setSwitch(refuse, state.refuse);
    for (const [caller, button] of callers) {
      const locked = state.locked.includes(caller);
      button.toggleAttribute('data-locked', locked);
      button.querySelector<HTMLElement>('[data-engine-lock]')!.hidden = !locked;
      setControlDisabled(button, locked ? `${figure.id}-locked-${caller}` : null);
    }
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Rings the control that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    const attacksWaiting = state.queues.attack.length;
    let target: HTMLElement | undefined;
    if (next === '1') target = callers.get('builder');
    else if (next === '2') target = callers.get(attacksWaiting >= 1 && gapLeft(state) > 0 ? 'builder' : 'raider');
    else if (next === '3') target = state.refuse ? callers.get('raider') : refuse;
    for (const element of [...callers.values(), refuse]) element.toggleAttribute('data-cued', element === target && !isControlDisabled(element));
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
    const animate = action.type !== 'reset' && canAnimate(env);
    let born: Op | undefined;

    // A reply and the next send can land on one tick. The reply is the news; a plain send is not.
    const settled = outcome.events.some((event) => event.type === 'committed' || event.type === 'refused');
    for (const event of outcome.events) {
      if (!(settled && event.type === 'sent' && event.reason === 'next') && !(settled && event.type === 'waiting')) say(sentence(event));
      if (event.type === 'queued') {
        born = event.op;
        engine.dataset.engineStage = '1';
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      } else if (event.type === 'sent') {
        engine.dataset.engineStage = '2';
        plan.textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
      } else if (event.type === 'committed' || event.type === 'refused') {
        engine.dataset.engineStage = '3';
        stateBand.toggleAttribute('data-refused', event.type === 'refused');
        flash(stateBand, event.type === 'refused' ? 'var(--red)' : 'var(--blue)', env);
      }
    }
    if (action.type === 'reset') {
      engine.dataset.engineStage = '0';
      plan.textContent = labels.engineIdle;
      lastLine = '';
      for (const [, chip] of chips) chip.remove();
      chips.clear();
    }

    render(animate, born);
    for (const lamp of outcome.lamps) showStatement(figure, lamp, ENGINE.statements[lamp - 1], env);
    cue();
    if (timer === undefined) schedule();
  }

  for (const [caller, button] of callers) {
    button.addEventListener('click', () => {
      if (!isControlDisabled(button)) apply({ type: 'submit', caller: caller as Caller });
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
