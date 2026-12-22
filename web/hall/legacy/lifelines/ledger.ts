// Lifelines' view of Ledger Assistant: two sequence diagrams that play, one for the chat and one for
// the research run.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { LEDGER } from '../shared/ledger-assistant/copy.js';
import { COMPANIES, findings, proposed, valueOf, weighted, type Company, type State } from '../shared/ledger-assistant/rules.js';
import { ledgerMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { frame } from './model.js';
import { Tape } from './tape.js';

const { labels } = LEDGER;

export function mountLedger(figure: HTMLElement): void {
  const chat = new Tape(must<HTMLElement>(figure, '[data-seq="chat"]'), 8);
  const research = new Tape(must<HTMLElement>(figure, '[data-seq="research"]'), 8);
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const ask = { data: must<HTMLButtonElement>(figure, '[data-ask="data"]'), app: must<HTMLButtonElement>(figure, '[data-ask="app"]') };
  const toggle = must<HTMLButtonElement>(figure, '[data-app]');
  const run = must<HTMLButtonElement>(figure, '[data-run]');
  const closedReason = part(`#${figure.id}-closed`);
  const runningReason = part(`#${figure.id}-running`);
  const was = new Map<Company, number>();
  const chatEvents = new Set(['asked', 'turn', 'step', 'applied', 'shipped', 'appClosed', 'appOpened', 'chatFull', 'appComplete']);

  const runner = createRunner(figure, ledgerMachine, ({ state, previous, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      chat.clear();
      research.clear();
      was.clear();
      ui.reset();
    } else {
      const inChat = events.some((event) => chatEvents.has(event.type)) || (action.type === 'tick' && previous.jobs.length > 0);
      const inResearch = events.some((event) => !chatEvents.has(event.type)) || (action.type === 'tick' && previous.running);
      if (inChat) chat.begin();
      if (inResearch) research.begin();
      for (const event of events) {
        if (event.type === 'asked') {
          chat.message('app', 'server', labels.message(event.job.kind, event.job.feature), 'out', animate);
        } else if (event.type === 'turn') {
          chat.message('server', 'thread', labels.turn(event.job.turn), 'out', animate);
        } else if (event.type === 'step') {
          const phase = event.job.phase;
          if (phase === 'tool') chat.message('thread', 'server', labels.steps.tool, 'out', animate);
          else if (phase === 'check') chat.note('server', labels.steps.check);
          else if (phase === 'edit' || phase === 'tests' || phase === 'build') chat.note('thread', labels.steps[phase]);
        } else if (event.type === 'applied') {
          chat.message('server', 'records', `${labels.revision} ${event.revision}`, 'back', animate);
          if (event.seen) chat.message('server', 'app', labels.done, 'back', animate);
        } else if (event.type === 'shipped') {
          chat.message('thread', 'records', `${labels.build} ${event.build}`, 'back', animate);
        } else if (event.type === 'appOpened') {
          if (event.landed > 0) chat.message('server', 'app', labels.done, 'back', animate);
        } else if (event.type === 'runStarted') {
          was.clear();
          research.note('schedule', `${labels.runCount} ${event.run}`);
        } else if (event.type === 'reported') {
          research.message('agents', 'check', labels.companyShort[event.company], 'out', animate);
        } else if (event.type === 'reviewed') {
          if (event.verdict === 'revised') was.set(event.company, event.was);
          research.message('check', 'values', labels.verdict[event.verdict], event.verdict === 'needs' ? 'fail' : 'back', animate);
        }
      }
      // An agent picks a company up when one is free.
      for (const review of state.reviews) {
        const before = previous.reviews.find((item) => item.company === review.company);
        if (review.phase === 'researching' && before?.phase !== 'researching') {
          research.message('schedule', 'agents', labels.companyShort[review.company], 'out', animate);
        }
      }
      if (inChat) {
        state.jobs.filter((job) => job.phase === 'queued').forEach((_, index) => chat.bar('server', index));
        if (state.jobs[0] && state.jobs[0].phase !== 'queued') chat.bar('thread', 0, 'out');
      }
      if (inResearch) {
        state.reviews.filter((review) => review.phase === 'researching').forEach((_, index) => research.bar('agents', index, 'out'));
        if (state.reviews.some((review) => review.phase === 'check')) research.bar('check', 0);
      }
    }
    render(state);
    ui.say(lines);
    ui.shown(LEDGER.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, LEDGER.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State) {
    chat.head('app', state.appOpen ? '' : labels.closed, { off: !state.appOpen });
    const waiting = state.jobs.filter((job) => job.phase === 'queued').length;
    chat.head('server', waiting ? `${waiting} ${labels.waiting.toLowerCase()}` : '');
    chat.head('thread', state.turns ? labels.turn(state.turns) : '');
    chat.head('records', `${state.revision}`);
    part('[data-tiles]').replaceChildren(
      ...labels.baseTiles.map((tile) => element('li', {}, tile)),
      ...state.features.map((feature) => element('li', { 'data-new': '' }, `${labels.feature[feature]}, ${labels.newTile}`)),
    );
    part('[data-turn]').textContent = state.turns === 0
      ? labels.sentNothing
      : `${labels.turn(state.turns)}. ${state.turns === 1 ? labels.sentFirst : labels.sentLater}`;
    part('[data-revision]').textContent = String(state.revision);
    part('[data-build]').textContent = String(state.build);
    part('[data-runs]').textContent = String(state.runs);

    const researching = state.reviews.filter((review) => review.phase === 'researching');
    research.head('agents', researching.length ? researching.map((review) => labels.companyShort[review.company]).join(', ') : (state.running ? labels.waiting : labels.idle));
    const checking = state.reviews.find((review) => review.phase === 'check');
    research.head('check', checking ? labels.companyShort[checking.company] : '');
    if (checking) {
      const inputs = proposed(state, checking.company);
      part('[data-math]').textContent = findings(state)[checking.company] === 'unsourced'
        ? labels.mathUnsourced
        : labels.math(inputs.values, inputs.chances, weighted(inputs));
    } else {
      part('[data-math]').textContent = labels.mathIdle;
    }
    for (const company of COMPANIES) {
      const row = part(`[data-company="${company}"]`);
      const before = was.get(company);
      must<HTMLElement>(row, '[data-value]').textContent = labels.money(valueOf(state, company)) + (before === undefined ? '' : `, ${labels.was(before)}`);
      const verdict = state.holdings[company].verdict;
      must<HTMLElement>(row, '[data-verdict]').textContent = verdict ? labels.verdict[verdict] : labels.notReviewed;
      row.toggleAttribute('data-refused', verdict === 'needs');
    }

    toggle.querySelector('span')!.textContent = state.appOpen ? labels.close : labels.open;
    closedReason.textContent = state.appOpen ? '' : labels.closedReason;
    closedReason.hidden = state.appOpen;
    for (const button of Object.values(ask)) setDisabled(button, state.appOpen ? null : closedReason.id);
    runningReason.textContent = state.running ? labels.runningReason : '';
    runningReason.hidden = !state.running;
    setDisabled(run, state.running ? runningReason.id : null);
  }

  for (const [kind, button] of Object.entries(ask) as ['data' | 'app', HTMLButtonElement][]) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (!isDisabled(button)) runner.apply({ type: 'ask', kind });
    });
  }
  toggle.disabled = false;
  toggle.addEventListener('click', () => runner.apply({ type: 'setApp', open: !runner.state.appOpen }));
  run.disabled = false;
  run.addEventListener('click', () => {
    if (!isDisabled(run)) runner.apply({ type: 'runResearch' });
  });
  render(runner.state);
  ui.refresh(runner);
}
