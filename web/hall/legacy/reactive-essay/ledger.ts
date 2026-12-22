// The essay's view of Ledger Assistant: sentences, with each request and each company a word that
// moves from one sentence to the next.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { LEDGER } from '../shared/ledger-assistant/copy.js';
import { COMPANIES, findings, proposed, valueOf, weighted, type Company, type Job, type State } from '../shared/ledger-assistant/rules.js';
import { ledgerMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { fill, frame } from './model.js';
import { flip, retire } from './words.js';

const { labels } = LEDGER;

export function mountLedger(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const queue = (name: string) => part(`[data-queue="${name}"]`);
  const ask = { data: must<HTMLButtonElement>(figure, '[data-ask="data"]'), app: must<HTMLButtonElement>(figure, '[data-ask="app"]') };
  const toggle = must<HTMLButtonElement>(figure, '[data-app]');
  const run = must<HTMLButtonElement>(figure, '[data-run]');
  const closedReason = part(`#${figure.id}-closed`);
  const runningReason = part(`#${figure.id}-running`);
  const chips = new Map<string, HTMLElement>();
  const was = new Map<Company, number>();
  let birth: DOMRect | undefined;

  const chip = (id: string, text: string) => {
    let found = chips.get(id);
    if (!found) {
      found = element('span', { class: 'es-op', 'data-kind': 'command' });
      chips.set(id, found);
    }
    found.textContent = text;
    return found;
  };
  const jobChip = (job: Job) => chip(`job-${job.id}`, labels.message(job.kind, job.feature));
  const companyChip = (company: Company) => chip(`review-${company}`, labels.companyShort[company]);

  const runner = createRunner(figure, ledgerMachine, ({ state, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      chips.clear();
      was.clear();
      ui.reset();
    }
    const finished: HTMLElement[] = [];
    const reviewed: [Company, HTMLElement][] = [];
    for (const event of events) {
      if (event.type === 'applied' || event.type === 'shipped') {
        const done = jobChip(event.job);
        done.dataset.kind = 'reply';
        chips.delete(`job-${event.job.id}`);
        finished.push(done);
      } else if (event.type === 'runStarted') {
        was.clear();
      } else if (event.type === 'reviewed') {
        if (event.verdict === 'revised') was.set(event.company, event.was);
        const done = companyChip(event.company);
        done.dataset.kind = event.verdict === 'needs' ? 'refused' : 'reply';
        chips.delete(`review-${event.company}`);
        reviewed.push([event.company, done]);
      }
    }
    flip(figure, '.es-op', () => {
      render(state);
      fill(queue('done'), finished, '');
      for (const [company, done] of reviewed) part(`[data-company="${company}"]`).append(done);
    }, animate, birth);
    birth = undefined;
    for (const done of [...finished, ...reviewed.map(([, done]) => done)]) retire(done, animate);
    ui.say(lines, animate);
    ui.shown(LEDGER.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, LEDGER.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State) {
    part('[data-app-state]').textContent = state.appOpen ? '' : `${labels.closed}.`;
    part('[data-tiles]').replaceChildren(...[...labels.baseTiles, ...state.features.map((feature) => `${labels.feature[feature]} (${labels.newTile})`)]
      .flatMap((tile, index) => (index ? [document.createTextNode(', '), element('span', {}, tile)] : [element('span', {}, tile)])));
    part('[data-messages]').textContent = state.history.length
      ? `${state.history.map((message) => `${labels.message(message.kind, message.feature)}: ${message.status === 'done' ? labels.done : labels.working}`).join('; ')}.`
      : labels.noMessages;

    const [head] = state.jobs;
    const running = head && head.phase !== 'queued' ? head : undefined;
    fill(queue('queue'), state.jobs.filter((job) => job.phase === 'queued').map(jobChip), labels.empty);
    fill(queue('thread'), running ? [jobChip(running)] : [], '');
    part('[data-turn]').textContent = state.turns === 0
      ? labels.sentNothing
      : `${labels.turn(state.turns)}. ${state.turns === 1 ? labels.sentFirst : labels.sentLater}.`;
    const phase = running && running.phase !== 'thread' && running.phase !== 'queued' ? labels.steps[running.phase] : '';
    for (const step of figure.querySelectorAll<HTMLElement>('.es-step')) {
      step.toggleAttribute('data-on', step.closest<HTMLElement>('[data-path]')?.dataset.path === running?.kind && step.textContent === phase);
    }
    part('[data-revision]').textContent = String(state.revision);
    part('[data-build]').textContent = String(state.build);

    part('[data-runs]').textContent = String(state.runs);
    const researching = state.reviews.filter((review) => review.phase === 'researching');
    fill(queue('agents'), researching.map((review) => companyChip(review.company)), state.running ? labels.waiting : labels.idle);
    const checking = state.reviews.find((review) => review.phase === 'check');
    fill(queue('check'), checking ? [companyChip(checking.company)] : [], '');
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
      must<HTMLElement>(row, '[data-value]').textContent = labels.money(valueOf(state, company)) + (before === undefined ? '' : ` (${labels.was(before)})`);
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
      if (isDisabled(button)) return;
      birth = button.getBoundingClientRect();
      runner.apply({ type: 'ask', kind });
    });
  }
  toggle.disabled = false;
  toggle.addEventListener('click', () => runner.apply({ type: 'setApp', open: !runner.state.appOpen }));
  run.disabled = false;
  run.addEventListener('click', () => {
    if (isDisabled(run)) return;
    birth = run.getBoundingClientRect();
    runner.apply({ type: 'runResearch' });
  });
  render(runner.state);
  ui.refresh(runner);
}
