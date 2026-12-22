// Stackup's view of Ledger Assistant: a netlist the visitor reads and plates the same state is drawn
// on. A request is a pulse that drops from the app to the server, the thread and the records.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { LEDGER } from '../shared/ledger-assistant/copy.js';
import { COMPANIES, findings, proposed, valueOf, weighted, type Company, type Job, type State } from '../shared/ledger-assistant/rules.js';
import { ledgerMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { Board } from './board.js';
import { chrome } from './model.js';

const { labels } = LEDGER;

export function mountLedger(figure: HTMLElement): void {
  const board = new Board(must<HTMLElement>(figure, '[data-plates]'));
  const ask = { data: must<HTMLButtonElement>(figure, '[data-ask="data"]'), app: must<HTMLButtonElement>(figure, '[data-ask="app"]') };
  const toggle = must<HTMLButtonElement>(figure, '[data-app]');
  const run = must<HTMLButtonElement>(figure, '[data-run]');
  const closedReason = must<HTMLElement>(figure, `#${figure.id}-closed`);
  const runningReason = must<HTMLElement>(figure, `#${figure.id}-running`);
  const was = new Map<Company, number>();
  const token = (job: Job) => `job-${job.id}`;
  const part = <T extends HTMLElement>(selector: string) => must<T>(figure, selector);

  const runner = createRunner(figure, ledgerMachine, ({ state, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      board.clear();
      was.clear();
      ui.reset();
    }
    for (const event of events) {
      if (event.type === 'asked') {
        board.move(token(event.job), event.job.kind, ['app'], 0, false);
      } else if (event.type === 'turn') {
        board.move(token(event.job), event.job.kind, ['thread'], 300, animate);
      } else if (event.type === 'step') {
        board.move(token(event.job), event.job.kind, [event.job.phase], 300, animate);
      } else if (event.type === 'applied') {
        board.move(token(event.job), 'data', ['records'], 300, animate);
        board.remove(token(event.job), animate ? 560 : 0);
      } else if (event.type === 'shipped') {
        board.move(token(event.job), 'app', ['shipped', 'app'], 460, animate);
        board.remove(token(event.job), animate ? 620 : 0);
      } else if (event.type === 'runStarted') {
        was.clear();
        for (const company of COMPANIES) board.move(`review-${company}`, 'command', ['schedule'], 0, false);
      } else if (event.type === 'reviewed') {
        if (event.verdict === 'revised') was.set(event.company, event.was);
        board.move(`review-${event.company}`, event.verdict === 'needs' ? 'refused' : 'reply', [`value-${event.company}`], 300, animate);
        board.remove(`review-${event.company}`, animate ? 620 : 0);
      }
    }
    render(state, animate);
    ui.say(lines);
    ui.shown(LEDGER.statements, shown);
    ui.refresh(runner);
  });

  const ui = chrome(figure, LEDGER.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State, animate: boolean) {
    part('[data-app-state]').textContent = state.appOpen ? '' : labels.closed;
    part('[data-tiles]').replaceChildren(
      ...labels.baseTiles.map((tile) => element('li', {}, tile)),
      ...state.features.map((feature) => element('li', { 'data-new': '' }, `${labels.feature[feature]}, ${labels.newTile}`)),
    );
    part('[data-messages]').replaceChildren(...(state.history.length
      ? state.history.map((message) => element('li', { 'data-status': message.status },
        `${labels.message(message.kind, message.feature)}: ${message.status === 'done' ? labels.done : labels.working}`))
      : [element('li', { 'data-empty': '' }, labels.noMessages)]));

    const waiting = state.jobs.filter((job) => job.phase === 'queued');
    const queue = part('[data-queue]');
    queue.replaceChildren(...(waiting.length ? waiting.map((job) => element('span', {}, labels.chipLabel(job.kind, job.id))) : [document.createTextNode(labels.empty)]));
    waiting.forEach((job, index) => board.move(token(job), job.kind, [`queue-${index}`], 280, animate));

    const [head] = state.jobs;
    const running = head && head.phase !== 'queued' ? head : undefined;
    part('[data-turn]').textContent = state.turns === 0
      ? labels.sentNothing
      : `${labels.turn(state.turns)}. ${state.turns === 1 ? labels.sentFirst : labels.sentLater}`;
    for (const path of figure.querySelectorAll<HTMLElement>('[data-path]')) {
      for (const step of path.querySelectorAll<HTMLElement>('li')) {
        const phase = running && running.phase !== 'thread' && running.phase !== 'queued' ? labels.steps[running.phase] : '';
        step.toggleAttribute('data-on', running?.kind === path.dataset.path && step.textContent === phase);
      }
    }
    part('[data-revision]').textContent = String(state.revision);
    part('[data-build]').textContent = String(state.build);

    part('[data-runs]').textContent = String(state.runs);
    const researching = state.reviews.filter((review) => review.phase === 'researching');
    part('[data-agents]').textContent = researching.length
      ? `${labels.agents}: ${researching.map((review) => labels.companyShort[review.company]).join(', ')}`
      : (state.running ? labels.waiting : labels.idle);
    researching.forEach((review, index) => board.move(`review-${review.company}`, 'command', [`agent-${index}`], 280, animate));
    const checking = state.reviews.find((review) => review.phase === 'check');
    if (checking) board.move(`review-${checking.company}`, 'command', ['math'], 280, animate);
    const inputs = checking ? proposed(state, checking.company) : undefined;
    part('[data-math]').textContent = !checking || !inputs
      ? labels.mathIdle
      : `${labels.companyShort[checking.company]}: ${state.reviews.length && inputs && isUnsourced(state, checking.company) ? labels.mathUnsourced : labels.math(inputs.values, inputs.chances, weighted(inputs))}`;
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
  render(runner.state, false);
  ui.refresh(runner);
}

/** True when the report under review has no dated primary source. */
function isUnsourced(state: State, company: Company): boolean {
  return findingOf(state, company) === 'unsourced';
}


function findingOf(state: State, company: Company) {
  return findings(state)[company];
}
