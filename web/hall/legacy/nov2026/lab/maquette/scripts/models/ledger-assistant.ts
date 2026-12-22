import { LEA_MODEL } from '../../../shared/models/ledger-assistant/copy.js';
import {
  busy, COMPANIES, findings, initial, proposed, reduce, valueOf, weighted,
  type Action, type Event, type Kind,
} from '../../../shared/models/ledger-assistant/rules.js';
import { LEA_SITE } from '../../geometry.js';
import { machine, setVol, tag } from '../solid.js';
import {
  appendModelLog, canAnimate, isControlDisabled, markNextStep, motionPreference, read, setControlDisabled, showStatement,
  type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const { labels, why } = LEA_MODEL;
const KINDS = ['data', 'app'] as const satisfies readonly Kind[];

function sentence(event: Event): string {
  switch (event.type) {
    case 'asked': return why.asked(event.job.kind, event.ahead);
    case 'chatFull': return why.chatFull;
    case 'appComplete': return why.appComplete;
    case 'turn': return why.turn(event.job.turn);
    case 'step': return why.step[event.job.phase as keyof typeof why.step];
    case 'applied': return why.applied(event.revision, event.seen);
    case 'shipped': return why.shipped(event.build, event.feature, event.seen);
    case 'appClosed': return why.appClosed(event.unfinished);
    case 'appOpened': return why.appOpened(event.messages, event.landed);
    case 'runStarted': return why.runStarted(event.run);
    case 'reported': return why.reported(event.company, event.finding);
    case 'reviewed': return why.reviewed(event.company, event.verdict, event.was, event.now);
    case 'runFinished': return why.runFinished(event.run);
  }
}

/** The assistant on the board: the app is a building that gains a floor for each tile, the thread a tower, each company a column. */
export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => figure.querySelector<T>(selector)!;
  const ask = new Map(KINDS.map((kind) => [kind, find<HTMLButtonElement>(`[data-lea-ask="${kind}"]`)] as const));
  const toggle = find<HTMLButtonElement>('[data-lea-toggle]');
  const run = find<HTMLButtonElement>('[data-lea-run]');
  const step = find<HTMLButtonElement>('[data-lea-step]');
  const reset = find<HTMLButtonElement>('[data-model-reset]');
  const log = find('[data-model-log]');
  const site = machine('lea');
  const building = site?.querySelector<HTMLElement>('[data-app]');
  const tower = site?.querySelector<HTMLElement>('[data-thread]');
  const queued = [...(site?.querySelectorAll<HTMLElement>('[data-queued]') ?? [])];
  const columns = new Map(COMPANIES.map((company) => [company, site?.querySelector<HTMLElement>(`[data-column="${company}"]`)] as const));

  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);

  function renderBoard() {
    const tiles = labels.baseTiles.length + state.features.length;
    if (building) {
      setVol(building, { h: tiles * LEA_SITE.app.floor }, state.appOpen ? 'card' : 'ink');
      tag(building, state.appOpen ? labels.app : `${labels.app}: ${labels.closed}`);
    }
    if (tower) {
      const [head] = state.jobs;
      setVol(tower, { h: Math.min(12, 0.4 + state.turns * 0.9) }, head && head.phase !== 'queued' ? 'live' : 'card');
      tag(tower, state.turns ? labels.turn(state.turns) : labels.thread);
    }
    const waiting = state.jobs.filter((job) => job.phase === 'queued').length;
    queued.forEach((block, index) => block.toggleAttribute('data-gone', index >= waiting));
    for (const review of state.reviews) {
      const column = columns.get(review.company);
      if (!column) continue;
      const verdict = state.holdings[review.company].verdict;
      const kind = state.running && (review.phase === 'researching' || review.phase === 'check') ? 'live' : verdict === 'needs' ? 'wrong' : 'card';
      setVol(column, { h: valueOf(state, review.company) / LEA_SITE.columns.scale }, kind);
      tag(column, `${labels.companyShort[review.company]} ${labels.money(valueOf(state, review.company))}`);
    }
  }

  function render() {
    renderBoard();
    const [head] = state.jobs;
    const tiles = [...labels.baseTiles, ...state.features.map((feature) => labels.feature[feature])];
    read(figure, 'app', state.appOpen ? tiles.join(', ') : labels.closed, state.appOpen ? undefined : 'wrong');
    const shown = state.history.slice(-3).map((message) =>
      `${labels.message(message.kind, message.feature)}: ${message.status === 'done' ? labels.done : labels.working}`);
    read(figure, 'messages', !state.appOpen ? labels.closed : shown.length ? shown.join(' / ') : labels.noMessages, shown.length && state.appOpen ? undefined : 'quiet');
    const waiting = state.jobs.filter((job) => job.phase === 'queued');
    read(figure, 'queue', waiting.length ? waiting.map((job) => labels.chip[job.kind]).join(', ') : labels.empty, waiting.length ? undefined : 'quiet');
    const sent = state.turns === 0 ? labels.sentNothing : state.turns === 1 ? labels.sentFirst : labels.sentLater;
    const doing = head && head.phase !== 'queued'
      ? `${labels.turn(head.turn)}: ${head.phase === 'thread' ? labels.path[head.kind] : labels.steps[head.phase as keyof typeof labels.steps]}`
      : state.turns ? `${labels.turn(state.turns)}. ${sent}` : sent;
    read(figure, 'thread', doing, head && head.phase !== 'queued' ? 'live' : 'quiet');
    read(figure, 'revision', String(state.revision));
    read(figure, 'build', String(state.build));
    read(figure, 'runs', String(state.runs));
    const reading = state.reviews.filter((review) => review.phase === 'researching').map((review) => labels.companyShort[review.company]);
    read(figure, 'agents', state.running && reading.length ? reading.join(', ') : labels.idle, state.running && reading.length ? 'live' : 'quiet');
    const checking = state.reviews.find((review) => review.phase === 'check');
    let sum: string = labels.mathIdle;
    if (checking) {
      const inputs = proposed(state, checking.company);
      sum = findings(state)[checking.company] === 'unsourced'
        ? `${labels.company[checking.company]}: ${labels.mathUnsourced}`
        : `${labels.company[checking.company]}: ${labels.math(inputs.values, inputs.chances, weighted(inputs))}`;
    }
    read(figure, 'math', sum, checking ? 'live' : 'quiet');
    for (const company of COMPANIES) {
      const row = find(`[data-lea-value="${company}"]`);
      const { verdict } = state.holdings[company];
      row.querySelector<HTMLElement>('[data-lea-amount]')!.textContent = labels.money(valueOf(state, company));
      row.querySelector<HTMLElement>('[data-lea-verdict]')!.textContent = verdict ? labels.verdict[verdict] : labels.notReviewed;
      if (verdict === 'revised') row.dataset.mark = 'live';
      else if (verdict === 'needs') row.dataset.mark = 'wrong';
      else delete row.dataset.mark;
    }
    toggle.textContent = state.appOpen ? labels.close : labels.open;
    for (const kind of KINDS) setControlDisabled(ask.get(kind)!, state.appOpen ? null : `${figure.id}-closed`);
    setControlDisabled(run, state.running ? `${figure.id}-running` : null);
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = state.appOpen && state.history.length === 0 ? ask.get('data') : toggle;
    else if (next === '2') target = state.appOpen ? ask.get('app') : toggle;
    else if (next === '3') target = run;
    for (const control of [...ask.values(), toggle, run]) control.toggleAttribute('data-cued', control === target && !isControlDisabled(control));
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

  function apply(action: Action) {
    const outcome = reduce(state, action);
    state = outcome.state;
    for (const event of outcome.events) {
      const text = sentence(event);
      if (text === lastLine) continue;
      lastLine = text;
      appendModelLog(log, text);
    }
    if (action.type === 'reset') lastLine = '';
    render();
    for (const lamp of outcome.lamps) showStatement(figure, lamp, LEA_MODEL.statements[lamp - 1], env);
    cue();
    if (timer === undefined) schedule();
  }

  for (const [kind, key] of ask) {
    key.addEventListener('click', () => {
      if (!isControlDisabled(key)) apply({ type: 'ask', kind });
    });
  }
  toggle.addEventListener('click', () => {
    if (!isControlDisabled(toggle)) apply({ type: 'setApp', open: !state.appOpen });
  });
  run.addEventListener('click', () => {
    if (!isControlDisabled(run)) apply({ type: 'runResearch' });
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

  setControlDisabled(toggle, null);
  setControlDisabled(reset, null);
  markNextStep(figure);
  render();
}
