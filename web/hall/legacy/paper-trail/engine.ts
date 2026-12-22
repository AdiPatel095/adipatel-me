// Paper trail's view of the Citadel Ops engine: a ticket counter. A caller takes a number, tickets
// wait on two spikes, one is served at the window, and it comes back as a stamped receipt.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { ENGINE } from '../shared/engine/copy.js';
import { agedPriority, CALLER_ORDER, gapLeft, LANES, sendOrder, type Caller, type Op, type State } from '../shared/engine/rules.js';
import { engineMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { desk } from './desk.js';
import { frame, pile } from './model.js';
import { loose, settle, stamp } from './touch.js';

const { labels } = ENGINE;
export const WORDS = { accepted: 'Accepted', refused: 'Refused', number: 'No.' };

export function mountEngine(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const list = (name: string) => part(`[data-pile="${name}"]`);
  const refuse = must<HTMLButtonElement>(figure, '[data-refuse]');
  const callers = new Map(CALLER_ORDER.map((caller) => [caller, must<HTMLButtonElement>(figure, `[data-caller="${caller}"]`)]));
  const tickets = new Map<number, HTMLElement>();
  let birth: DOMRect | undefined;

  const ticket = (op: Op, priority: number) => {
    let found = tickets.get(op.id);
    if (!found) {
      found = element('li', { class: 'pt-ticket', 'data-intent': op.intent });
      tickets.set(op.id, found);
    }
    found.replaceChildren(
      element('b', {}, `${WORDS.number} ${op.id}`),
      element('span', {}, labels.callerShort[op.caller]),
      element('span', {}, labels.priority(priority)),
    );
    return found;
  };

  const runner = createRunner(figure, engineMachine, ({ state, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      tickets.clear();
      list('receipts').replaceChildren();
      ui.reset();
      desk()?.reset('engine');
      part('[data-plan]').textContent = labels.engineIdle;
    }
    const receipts: HTMLElement[] = [];
    for (const event of events) {
      if (event.type === 'queued' || event.type === 'sent') {
        part('[data-plan]').textContent = labels.enginePlan(event.op.intent, event.op.caller, event.op.plannedOn);
        if (event.type === 'queued' && animate) desk()?.ticket('engine', `${WORDS.number} ${event.op.id}`);
      } else if (event.type === 'committed' || event.type === 'refused') {
        tickets.get(event.op.id)?.remove();
        tickets.delete(event.op.id);
        const refused = event.type === 'refused';
        const mark = element('span', { class: 'pt-stamp', ...(refused ? { 'data-bad': '' } : {}) }, refused ? WORDS.refused : WORDS.accepted);
        // A receipt is loose paper: it can be picked up, and "Square up the desk" puts it back.
        const slip = element('li', { class: 'pt-receipt', 'data-loose': '' });
        loose(slip);
        slip.append(
          element('b', {}, `${labels.receipts} ${event.receipt}`),
          document.createTextNode(` ${labels.callerShort[event.op.caller]}, ${event.op.intent}. `),
          mark,
        );
        receipts.push(slip);
        setTimeout(() => stamp(mark, slip, animate), animate ? 300 : 0);
        if (animate) desk()?.receipt('engine', [`${labels.receipts} ${event.receipt}`, `${labels.callerShort[event.op.caller]}, ${event.op.intent}`], refused ? WORDS.refused : WORDS.accepted, !refused);
      }
    }
    settle(figure, '.pt-ticket', () => render(state), animate, birth);
    birth = undefined;
    const roll = list('receipts');
    for (const slip of receipts) roll.prepend(slip);
    while (roll.children.length > 3) roll.lastElementChild?.remove();
    ui.say(lines);
    ui.shown(ENGINE.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, ENGINE.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State) {
    for (const lane of LANES) {
      const order = sendOrder(state, lane);
      pile(list(lane), order.map((op) => ticket(op, agedPriority(op, state.tick))), labels.laneEmpty);
      list(lane).setAttribute('aria-label', labels.laneCount(lane, order.length));
    }
    const gap = part('[data-gap]');
    gap.textContent = gapLeft(state) > 0 ? labels.gapWaiting : labels.gapOpen;
    gap.toggleAttribute('data-waiting', gapLeft(state) > 0);
    const flight = state.flight;
    part('[data-phase]').textContent = flight ? (flight.phase === 'out' ? labels.out : labels.back) : '';
    if (flight) {
      const served = ticket(flight.op, flight.op.priority);
      served.dataset.kind = flight.phase === 'back' ? 'reply' : '';
      pile(list('socket'), [served], '');
    } else {
      pile(list('socket'), [], labels.socketIdle);
    }
    part('[data-game]').textContent = state.refuse ? labels.gameRefusing : labels.gameAccepting;
    part('[data-revision]').textContent = String(state.revision);
    part('[data-receipts]').textContent = String(state.receipts);
    refuse.setAttribute('aria-checked', String(state.refuse));
    must<HTMLElement>(refuse, '[data-switch-value]').textContent = state.refuse ? 'On' : 'Off';
    for (const [caller, button] of callers) {
      const locked = state.locked.includes(caller);
      const reason = part(`#${figure.id}-locked-${caller}`);
      const tag = must<HTMLElement>(part(`[data-dispenser="${caller}"]`), '[data-lock]');
      tag.textContent = labels.locked;
      tag.hidden = !locked;
      reason.textContent = locked ? labels.lockedReason(caller) : '';
      reason.hidden = !locked;
      setDisabled(button, locked ? reason.id : null);
    }
  }

  for (const [caller, button] of callers) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (isDisabled(button)) return;
      birth = button.getBoundingClientRect();
      runner.apply({ type: 'submit', caller: caller as Caller });
    });
  }
  refuse.disabled = false;
  refuse.addEventListener('click', () => runner.apply({ type: 'setRefuse', refuse: !runner.state.refuse }));
  render(runner.state);
  ui.refresh(runner);
}
