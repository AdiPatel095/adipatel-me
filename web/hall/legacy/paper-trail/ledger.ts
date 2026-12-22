// Paper trail's view of Ledger Assistant: slips in a tray, one served on the thread at a time, the
// server's arithmetic on adding-machine tape, and a verdict stamped on each company's card.
import { element, isDisabled, must, setDisabled } from '../shared/dom.js';
import { LEDGER } from '../shared/ledger-assistant/copy.js';
import { COMPANIES, findings, proposed, valueOf, weighted, type Company, type Job, type State } from '../shared/ledger-assistant/rules.js';
import { ledgerMachine } from '../shared/machines.js';
import { createRunner } from '../shared/run.js';
import { desk } from './desk.js';
import { frame, pile } from './model.js';
import { settle, stamp } from './touch.js';

const { labels } = LEDGER;

export function mountLedger(figure: HTMLElement): void {
  const part = (selector: string) => must<HTMLElement>(figure, selector);
  const list = (name: string) => part(`[data-pile="${name}"]`);
  const ask = { data: must<HTMLButtonElement>(figure, '[data-ask="data"]'), app: must<HTMLButtonElement>(figure, '[data-ask="app"]') };
  const toggle = must<HTMLButtonElement>(figure, '[data-app]');
  const run = must<HTMLButtonElement>(figure, '[data-run]');
  const closedReason = part(`#${figure.id}-closed`);
  const runningReason = part(`#${figure.id}-running`);
  const math = part('[data-math]');
  const slips = new Map<string, HTMLElement>();
  const was = new Map<Company, number>();
  let birth: DOMRect | undefined;
  let lastMath = '';

  const slip = (id: string, kind: string, title: string, detail: string) => {
    let found = slips.get(id);
    if (!found) {
      found = element('li', { class: 'pt-ticket', 'data-kind': kind });
      slips.set(id, found);
    }
    found.replaceChildren(element('b', {}, title), element('span', {}, detail));
    return found;
  };
  const jobSlip = (job: Job) => slip(`job-${job.id}`, job.kind === 'app' ? 'app' : 'data', labels.chip[job.kind], labels.message(job.kind, job.feature));
  const companySlip = (company: Company) => slip(`review-${company}`, 'company', labels.companyShort[company], labels.research);

  const runner = createRunner(figure, ledgerMachine, ({ state, events, lines, shown, animate, action }) => {
    if (action.type === 'reset') {
      slips.clear();
      was.clear();
      lastMath = '';
      list('filed').replaceChildren();
      math.replaceChildren(element('li', {}, labels.mathIdle));
      ui.reset();
      desk()?.reset('ledger');
    }
    const filed: HTMLElement[] = [];
    const stamped: Company[] = [];
    for (const event of events) {
      if (event.type === 'asked' && animate) desk()?.ticket('ledger', labels.chip[event.job.kind]);
      if (event.type === 'applied' || event.type === 'shipped') {
        slips.get(`job-${event.job.id}`)?.remove();
        slips.delete(`job-${event.job.id}`);
        const done = element('li', { class: 'pt-receipt' });
        const mark = element('span', { class: 'pt-stamp' }, labels.done);
        done.append(
          element('b', {}, event.type === 'applied' ? `${labels.revision} ${event.revision}` : `${labels.build} ${event.build}`),
          document.createTextNode(` ${labels.message(event.job.kind, event.job.feature)}. `),
          mark,
        );
        filed.push(done);
        setTimeout(() => stamp(mark, done, animate), animate ? 300 : 0);
        if (animate) desk()?.receipt('ledger', [event.type === 'applied' ? `${labels.revision} ${event.revision}` : `${labels.build} ${event.build}`, labels.message(event.job.kind, event.job.feature)], labels.done, true);
      } else if (event.type === 'runStarted') {
        was.clear();
      } else if (event.type === 'reviewed') {
        if (event.verdict === 'revised') was.set(event.company, event.was);
        slips.get(`review-${event.company}`)?.remove();
        slips.delete(`review-${event.company}`);
        stamped.push(event.company);
        if (animate) desk()?.verdict(COMPANIES.indexOf(event.company), labels.verdict[event.verdict], event.verdict !== 'needs');
      }
    }
    settle(figure, '.pt-ticket', () => render(state), animate, birth);
    birth = undefined;
    const roll = list('filed');
    for (const done of filed) roll.prepend(done);
    while (roll.children.length > 3) roll.lastElementChild?.remove();
    for (const company of stamped) {
      const card = part(`[data-company="${company}"]`);
      stamp(must<HTMLElement>(card, '[data-verdict]'), card, animate);
    }
    ui.say(lines);
    ui.shown(LEDGER.statements, shown);
    ui.refresh(runner);
  });

  const ui = frame(figure, LEDGER.why.idle, () => runner.step(), () => runner.reset());

  function render(state: State) {
    part('[data-app-state]').textContent = state.appOpen ? '' : labels.closed;
    part('[data-tiles]').replaceChildren(
      ...labels.baseTiles.map((tile) => element('li', {}, tile)),
      ...state.features.map((feature) => element('li', { 'data-new': '' }, `${labels.feature[feature]}, ${labels.newTile}`)),
    );
    part('[data-messages]').replaceChildren(...(state.history.length
      ? state.history.map((message) => element('li', { 'data-status': message.status },
        `${labels.message(message.kind, message.feature)}: ${message.status === 'done' ? labels.done : labels.working}`))
      : [element('li', { class: 'pt-empty', 'data-empty': '' }, labels.noMessages)]));

    const [head] = state.jobs;
    const running = head && head.phase !== 'queued' ? head : undefined;
    pile(list('queue'), state.jobs.filter((job) => job.phase === 'queued').map(jobSlip), labels.empty);
    pile(list('thread'), running ? [jobSlip(running)] : [], '');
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

    pile(list('agents'), state.reviews.filter((review) => review.phase === 'researching').map((review) => companySlip(review.company)), state.running ? labels.waiting : labels.idle);
    const checking = state.reviews.find((review) => review.phase === 'check');
    pile(list('check'), checking ? [companySlip(checking.company)] : [], '');
    if (checking) {
      const inputs = proposed(state, checking.company);
      const line = `${labels.companyShort[checking.company]}: ${findings(state)[checking.company] === 'unsourced' ? labels.mathUnsourced : labels.math(inputs.values, inputs.chances, weighted(inputs))}`;
      if (line !== lastMath) {
        lastMath = line;
        if (math.firstElementChild?.textContent === labels.mathIdle) math.replaceChildren();
        math.prepend(element('li', {}, line));
        while (math.children.length > 4) math.lastElementChild?.remove();
      }
    }
    for (const company of COMPANIES) {
      const card = part(`[data-company="${company}"]`);
      const before = was.get(company);
      must<HTMLElement>(card, '[data-value]').textContent = labels.money(valueOf(state, company)) + (before === undefined ? '' : `, ${labels.was(before)}`);
      const verdict = state.holdings[company].verdict;
      const mark = must<HTMLElement>(card, '[data-verdict]');
      mark.textContent = verdict ? labels.verdict[verdict] : labels.notReviewed;
      mark.toggleAttribute('data-none', !verdict);
      mark.toggleAttribute('data-bad', verdict === 'needs');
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
