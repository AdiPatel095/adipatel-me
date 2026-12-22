// Rough cut's view of Ledger Assistant: cues, a picture of the state now, and a strip of what the
// queue, the thread and the research agents were doing at every tick so far.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { LEDGER } from '../shared/ledger-assistant/copy.js';
import { COMPANIES, findings, proposed, valueOf, weighted, type State } from '../shared/ledger-assistant/rules.js';
import { ledgerMachine } from '../shared/machines.js';
import { bench, items } from './model.js';

const { labels } = LEDGER;

export function mountLedger(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const bay = (name: string) => part(`[data-bay="${name}"]`);
  const ask = { data: must<HTMLButtonElement>(figure, '[data-ask="data"]'), app: must<HTMLButtonElement>(figure, '[data-ask="app"]') };
  const toggle = must<HTMLButtonElement>(figure, '[data-app]');
  const run = must<HTMLButtonElement>(figure, '[data-run]');
  const closedReason = part(`#${figure.id}-closed`);
  const runningReason = part(`#${figure.id}-running`);
  const start = ledgerMachine.initial();

  function render(state: State) {
    part('[data-app-state]').textContent = state.appOpen ? '' : labels.closed;
    part('[data-tiles]').replaceChildren(
      ...labels.baseTiles.map((tile) => element('li', {}, tile)),
      ...state.features.map((feature) => element('li', { 'data-new': '' }, `${labels.feature[feature]}, ${labels.newTile}`)),
    );
    items(part('[data-messages]'), state.history.map((message) => ({
      text: `${labels.message(message.kind, message.feature)}: ${message.status === 'done' ? labels.done : labels.working}`,
      kind: message.status === 'done' ? 'back' : message.kind,
    })), labels.noMessages);

    const [head] = state.jobs;
    const running = head && head.phase !== 'queued' ? head : undefined;
    items(must<HTMLElement>(bay('queue'), '[data-items]'), state.jobs.filter((job) => job.phase === 'queued').map((job) => ({ text: labels.message(job.kind, job.feature), kind: job.kind })), labels.empty);
    items(must<HTMLElement>(bay('thread'), '[data-items]'), running ? [{ text: labels.message(running.kind, running.feature), kind: running.kind }] : [], '');
    part('[data-turn]').textContent = state.turns === 0
      ? labels.sentNothing
      : `${labels.turn(state.turns)}. ${state.turns === 1 ? labels.sentFirst : labels.sentLater}`;
    const phase = running && running.phase !== 'thread' && running.phase !== 'queued' ? labels.steps[running.phase] : '';
    for (const path of figure.querySelectorAll<HTMLElement>('[data-path]')) {
      for (const item of path.querySelectorAll<HTMLElement>('li')) {
        item.toggleAttribute('data-on', path.dataset.path === running?.kind && item.textContent === phase);
      }
    }
    part('[data-revision]').textContent = String(state.revision);
    part('[data-build]').textContent = String(state.build);
    part('[data-runs]').textContent = String(state.runs);

    items(must<HTMLElement>(bay('agents'), '[data-items]'), state.reviews.filter((review) => review.phase === 'researching').map((review) => ({ text: labels.companyShort[review.company] })), state.running ? labels.waiting : labels.idle);
    const checking = state.reviews.find((review) => review.phase === 'check');
    items(must<HTMLElement>(bay('check'), '[data-items]'), checking ? [{ text: labels.companyShort[checking.company] }] : [], '');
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
      const value = valueOf(state, company);
      const before = valueOf(start, company);
      const verdict = state.holdings[company].verdict;
      must<HTMLElement>(row, '[data-value]').textContent = labels.money(value) + (verdict === 'revised' && before !== value ? `, ${labels.was(before)}` : '');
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

  const table = bench(figure, ledgerMachine, {
    idle: LEDGER.why.idle,
    statements: LEDGER.statements,
    tracks: [
      { name: labels.queue, cell: (state) => String(state.jobs.filter((job) => job.phase === 'queued').length) },
      { name: labels.thread, cell: (state) => (state.jobs[0] && state.jobs[0].phase !== 'queued' ? (state.jobs[0].kind === 'app' ? 'out' : 'back') : '0') },
      { name: labels.app, cell: (state) => (state.appOpen ? '0' : 'hold') },
      { name: labels.agents, cell: (state) => String(state.reviews.filter((review) => review.phase === 'researching').length) },
    ],
    render,
  });

  for (const [kind, button] of Object.entries(ask) as ['data' | 'app', HTMLButtonElement][]) {
    button.disabled = false;
    button.addEventListener('click', () => {
      if (!isDisabled(button)) table.cue({ type: 'ask', kind });
    });
  }
  toggle.disabled = false;
  toggle.addEventListener('click', () => table.cue({ type: 'setApp', open: !table.runner.state.appOpen }));
  run.disabled = false;
  run.addEventListener('click', () => {
    if (!isDisabled(run)) table.cue({ type: 'runResearch' });
  });
}
