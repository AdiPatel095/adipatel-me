import { LEA_MODEL } from '../../../shared/models/ledger-assistant/copy.js';
import {
  busy, COMPANIES, findings, initial, PATHS, proposed, reduce, valueOf, weighted,
  type Action, type Event, type Job, type Kind,
} from '../../../shared/models/ledger-assistant/rules.js';
import {
  appendModelLog, canAnimate, carry, isControlDisabled, knock, markNextStep, motionPreference, setControlDisabled, showStatement,
  type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const SHOWN_MESSAGES = 4;
const KEPT_SLIPS = 4;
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

/** The desk set: a device with a cover, the thread as a stack of slips, and four tickets that are read and stamped. */
export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => figure.querySelector<T>(selector)!;
  const app = find('[data-lea-app]');
  const tiles = find('[data-lea-tiles]');
  const messages = find('[data-lea-messages]');
  const closed = find('[data-lea-closed]');
  const ask = new Map(KINDS.map((kind) => [kind, find<HTMLButtonElement>(`[data-lea-ask="${kind}"]`)] as const));
  const toggle = find<HTMLButtonElement>('[data-lea-toggle]');
  const run = find<HTMLButtonElement>('[data-lea-run]');
  const runs = find('[data-lea-runs]');
  const queue = find('[data-lea-slot="queue"]');
  const stack = find('[data-lea-reel]');
  const sent = find('[data-lea-sent]');
  const math = find('[data-lea-math]');
  const paths = new Map(KINDS.map((kind) => [kind, find(`[data-lea-path="${kind}"]`)] as const));
  const counters = new Map(KINDS.map((kind) => [kind, find(`[data-lea-counter="${kind}"]`)] as const));
  const tickets = new Map(COMPANIES.map((company) => [company, find(`[data-lea-value="${company}"]`)] as const));
  const step = find<HTMLButtonElement>('[data-lea-step]');
  const reset = find<HTMLButtonElement>('[data-model-reset]');
  const log = find('[data-model-log]');
  const baseTiles = tiles.children.length;
  const phaseWords = { waiting: labels.waiting, researching: labels.agents, check: labels.server, done: '' };

  const cells = new Map<number, HTMLElement>();
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);

  /** A request is one slip of card from the moment it is asked. */
  function cellFor(job: Job) {
    let cell = cells.get(job.id);
    if (!cell) {
      cell = document.createElement('li');
      cell.className = 'slip';
      cell.dataset.kind = job.kind;
      const head = document.createElement('b');
      const text = document.createElement('span');
      cell.append(head, text);
      cell.setAttribute('aria-label', labels.chipLabel(job.kind, job.id));
      cells.set(job.id, cell);
    }
    const [head, text] = cell.children as unknown as [HTMLElement, HTMLElement];
    head.textContent = job.turn > 0 ? labels.turn(job.turn) : labels.chip[job.kind];
    text.textContent = job.phase === 'queued' || job.phase === 'thread'
      ? labels.path[job.kind]
      : labels.steps[job.phase as keyof typeof labels.steps];
    return cell;
  }

  function renderChat(animate: boolean) {
    const [head] = state.jobs;
    const live = new Set(state.jobs.map((job) => job.id));
    const slips = state.jobs.map(cellFor);
    carry(slips, () => {
      for (const job of state.jobs) {
        const slip = cellFor(job);
        const home = job.phase === 'queued' ? queue : stack;
        if (slip.parentElement !== home) home.append(slip);
        slip.toggleAttribute('data-live', job === head && job.phase !== 'queued');
      }
      // Slips of finished turns stay in the stack, under the newer ones. Only the top few are kept.
      for (const [id, slip] of cells) {
        if (live.has(id)) continue;
        slip.removeAttribute('data-live');
        if (slip.parentElement === queue) slip.remove();
      }
      while (stack.children.length > KEPT_SLIPS) {
        const bottom = stack.firstElementChild as HTMLElement;
        for (const [id, slip] of cells) if (slip === bottom) cells.delete(id);
        bottom.remove();
      }
    }, animate, { ms: 560 });

    sent.textContent = state.turns === 0 ? labels.sentNothing : state.turns === 1 ? labels.sentFirst : labels.sentLater;
    for (const kind of KINDS) {
      const active = head?.kind === kind && head.phase !== 'queued' && head.phase !== 'thread';
      paths.get(kind)!.dataset.stage = String(active ? (PATHS[kind] as readonly string[]).indexOf(head.phase) : 0);
      counters.get(kind)!.textContent = String(kind === 'data' ? state.revision : state.build);
      setControlDisabled(ask.get(kind)!, state.appOpen ? null : `${figure.id}-closed`);
    }
  }

  /** The app shows the server's conversation and its own tiles, and only while it is open. */
  function renderApp() {
    app.dataset.open = String(state.appOpen);
    closed.hidden = state.appOpen;
    toggle.textContent = state.appOpen ? labels.close : labels.open;
    if (!state.appOpen) return;
    while (tiles.children.length > baseTiles) tiles.lastElementChild!.remove();
    for (const feature of state.features) {
      const tile = document.createElement('li');
      tile.dataset.new = '';
      const mark = document.createElement('b');
      mark.textContent = labels.newTile;
      tile.append(mark, labels.feature[feature]);
      tiles.append(tile);
    }
    messages.replaceChildren(...state.history.slice(-SHOWN_MESSAGES).map((message) => {
      const item = document.createElement('li');
      item.dataset.status = message.status;
      const text = document.createElement('span');
      text.textContent = labels.message(message.kind, message.feature);
      const status = document.createElement('b');
      status.textContent = message.status === 'done' ? labels.done : labels.working;
      item.append(text, status);
      return item;
    }));
  }

  function renderResearch() {
    runs.textContent = String(state.runs);
    const checking = state.reviews.find((review) => review.phase === 'check');
    if (!checking) {
      math.textContent = labels.mathIdle;
    } else if (findings(state)[checking.company] === 'unsourced') {
      math.textContent = `${labels.company[checking.company]}: ${labels.mathUnsourced}`;
    } else {
      const inputs = proposed(state, checking.company);
      math.textContent = `${labels.company[checking.company]}: ${labels.math(inputs.values, inputs.chances, weighted(inputs))}`;
    }
    math.toggleAttribute('data-active', checking !== undefined);
    for (const review of state.reviews) {
      const ticket = tickets.get(review.company)!;
      const value = valueOf(state, review.company);
      const { verdict } = state.holdings[review.company];
      ticket.dataset.phase = state.running || review.phase === 'done' ? review.phase : 'waiting';
      ticket.querySelector<HTMLElement>('[data-lea-phase]')!.textContent = state.running ? phaseWords[review.phase] : '';
      ticket.querySelector<HTMLElement>('[data-lea-amount]')!.textContent = labels.money(value);
      ticket.querySelector<HTMLElement>('[data-lea-verdict]')!.textContent = verdict ? labels.verdict[verdict] : labels.notReviewed;
      if (verdict) ticket.dataset.verdict = verdict;
      else delete ticket.dataset.verdict;
    }
    setControlDisabled(run, state.running ? `${figure.id}-running` : null);
  }

  function render(animate = false) {
    renderChat(animate);
    renderApp();
    renderResearch();
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Lights the key that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = state.appOpen && state.history.length === 0 ? ask.get('data') : toggle;
    else if (next === '2') target = state.appOpen ? ask.get('app') : toggle;
    else if (next === '3') target = run;
    for (const key of [...ask.values(), toggle, run]) key.toggleAttribute('data-cued', key === target && !isControlDisabled(key));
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
    for (const event of outcome.events) {
      say(sentence(event));
      if (event.type === 'applied') knock(paths.get('data')!, env);
      else if (event.type === 'shipped') knock(paths.get('app')!, env);
      else if (event.type === 'reviewed') knock(tickets.get(event.company)!, env);
    }
    if (action.type === 'reset') {
      lastLine = '';
      for (const cell of cells.values()) cell.remove();
      cells.clear();
    }
    render(action.type !== 'reset' && canAnimate(env));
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
