import { LEA_MODEL } from '../../../shared/models/ledger-assistant/copy.js';
import {
  busy, COMPANIES, findings, initial, PATHS, proposed, reduce, valueOf, weighted,
  type Action, type Company, type Event, type Job, type Kind, type Review,
} from '../../../shared/models/ledger-assistant/rules.js';
import {
  appendModelLog, canAnimate, flip, isControlDisabled, markNextStep, motionPreference, setControlDisabled,
  showStatement, type ModelEnvironment,
} from './shared.js';

const TICK_MS = 620;
const SHOWN_MESSAGES = 3;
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

export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const diagram = figure.querySelector<HTMLElement>('[data-lea]')!;
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => diagram.querySelector<T>(selector)!;
  const slot = (name: string) => find(`[data-lea-slot="${name}"]`);
  const app = find('[data-lea-app]');
  const tiles = find('[data-lea-tiles]');
  const messages = find('[data-lea-messages]');
  const closed = find('[data-lea-closed]');
  const askButtons = new Map(KINDS.map((kind) => [kind, find<HTMLButtonElement>(`[data-lea-ask="${kind}"]`)] as const));
  const toggle = find<HTMLButtonElement>('[data-lea-toggle]');
  const run = find<HTMLButtonElement>('[data-lea-run]');
  const runs = find('[data-lea-runs]');
  const turn = find('[data-lea-turn]');
  const sent = find('[data-lea-sent]');
  const math = find('[data-lea-math]');
  const paths = new Map(KINDS.map((kind) => [kind, find(`[data-lea-path="${kind}"]`)] as const));
  const counters = new Map(KINDS.map((kind) => [kind, find(`[data-lea-counter="${kind}"]`)] as const));
  const slots = { queue: slot('queue'), thread: slot('thread'), data: slot('data'), app: slot('app'), waiting: slot('waiting'), agents: slot('agents'), check: slot('check') };
  const rows = new Map(COMPANIES.map((company) => [company, find(`[data-lea-value="${company}"]`)] as const));
  const step = figure.querySelector<HTMLButtonElement>('[data-lea-step]')!;
  const reset = figure.querySelector<HTMLButtonElement>('[data-model-reset]')!;
  const log = figure.querySelector<HTMLElement>('[data-model-log]')!;
  const baseTiles = tiles.children.length;

  const jobChips = new Map<number, HTMLElement>();
  const companyChips = new Map<Company, HTMLElement>(
    [...slots.waiting.querySelectorAll<HTMLElement>('[data-company]')].map((chip) => [chip.dataset.company as Company, chip]));
  let state = initial();
  let timer: number | undefined;
  let lastLine = '';

  const stepping = () => !canAnimate(env);

  function jobChip(job: Job) {
    let chip = jobChips.get(job.id);
    if (!chip) {
      chip = document.createElement('li');
      chip.className = 'lchip';
      chip.dataset.kind = job.kind;
      chip.textContent = labels.chip[job.kind];
      chip.setAttribute('aria-label', labels.chipLabel(job.kind, job.id));
      jobChips.set(job.id, chip);
    }
    return chip;
  }

  function jobSlot(job: Job) {
    if (job.phase === 'queued') return slots.queue;
    return job.phase === 'thread' ? slots.thread : slots[job.kind];
  }

  function reviewSlot(review: Review) {
    if (review.phase === 'researching') return slots.agents;
    return review.phase === 'check' ? slots.check : slots.waiting;
  }

  /** Puts every chip where the state says it is, travelling there when motion is allowed. */
  function place(animate: boolean, born: Job | undefined) {
    const live = new Set(state.jobs.map((job) => job.id));
    const moving = [
      ...[...jobChips].filter(([id, chip]) => live.has(id) && chip.isConnected).map(([, chip]) => chip),
      ...[...companyChips.values()].filter((chip) => chip.isConnected),
    ];
    flip(moving, () => {
      for (const [id, chip] of jobChips) {
        if (live.has(id)) continue;
        chip.remove();
        jobChips.delete(id);
      }
      for (const job of state.jobs) jobSlot(job).append(jobChip(job));
      for (const review of state.reviews) {
        const chip = companyChips.get(review.company)!;
        if (review.phase === 'done') chip.remove();
        else reviewSlot(review).append(chip);
      }
    }, animate, false);

    if (born && animate) {
      const chip = jobChips.get(born.id);
      const from = askButtons.get(born.kind)!.getBoundingClientRect();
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
      tile.textContent = labels.feature[feature];
      const mark = document.createElement('b');
      mark.className = 'mono';
      mark.textContent = labels.newTile;
      tile.append(' ', mark);
      tiles.append(tile);
    }
    messages.replaceChildren(...state.history.slice(-SHOWN_MESSAGES).map((message) => {
      const item = document.createElement('li');
      item.dataset.status = message.status;
      const text = document.createElement('span');
      text.textContent = labels.message(message.kind, message.feature);
      const status = document.createElement('b');
      status.className = 'mono';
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
      math.textContent = labels.mathUnsourced;
    } else {
      const inputs = proposed(state, checking.company);
      math.textContent = labels.math(inputs.values, inputs.chances, weighted(inputs));
    }
    math.toggleAttribute('data-active', checking !== undefined);
    for (const company of COMPANIES) {
      const row = rows.get(company)!;
      const { verdict } = state.holdings[company];
      const amount = labels.money(valueOf(state, company));
      const amountNode = row.querySelector<HTMLElement>('[data-lea-amount]')!;
      if (amountNode.textContent !== amount) amountNode.textContent = amount;
      const verdictNode = row.querySelector<HTMLElement>('[data-lea-verdict]')!;
      verdictNode.textContent = verdict ? labels.verdict[verdict] : labels.notReviewed;
      if (verdict) row.dataset.verdict = verdict;
      else delete row.dataset.verdict;
    }
  }

  function render(animate: boolean, born?: Job) {
    place(animate, born);
    renderApp();
    renderResearch();
    const [head] = state.jobs;
    turn.textContent = labels.turn(state.turns);
    sent.textContent = state.turns === 0 ? labels.sentNothing : state.turns === 1 ? labels.sentFirst : labels.sentLater;
    for (const kind of KINDS) {
      const active = head?.kind === kind && head.phase !== 'queued' && head.phase !== 'thread';
      paths.get(kind)!.dataset.stage = String(active ? (PATHS[kind] as readonly string[]).indexOf(head.phase) : 0);
      counters.get(kind)!.textContent = String(kind === 'data' ? state.revision : state.build);
      setControlDisabled(askButtons.get(kind)!, state.appOpen ? null : `${figure.id}-closed`);
    }
    setControlDisabled(run, state.running ? `${figure.id}-running` : null);
    step.hidden = !(stepping() && busy(state));
    cue();
  }

  /** Rings the control that does the step the guide is pointing at. */
  function cue() {
    const next = figure.parentElement?.dataset.nextStep;
    let target: HTMLElement | undefined;
    if (next === '1') target = state.appOpen && state.history.length === 0 ? askButtons.get('data') : toggle;
    else if (next === '2') target = state.appOpen ? askButtons.get('app') : toggle;
    else if (next === '3') target = run;
    for (const element of [...askButtons.values(), toggle, run]) {
      element.toggleAttribute('data-cued', element === target && !isControlDisabled(element));
    }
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

  function flash(node: HTMLElement, colour: string) {
    if (canAnimate(env)) node.animate([{ borderColor: colour }, {}], { duration: 800, easing: 'ease-out' });
  }

  function apply(action: Action) {
    const outcome = reduce(state, action);
    state = outcome.state;
    const animate = action.type !== 'reset' && canAnimate(env);
    let born: Job | undefined;

    for (const event of outcome.events) {
      say(sentence(event));
      if (event.type === 'asked') born = event.job;
      else if (event.type === 'applied') flash(paths.get('data')!, 'var(--live)');
      else if (event.type === 'shipped') flash(paths.get('app')!, 'var(--live)');
      else if (event.type === 'reviewed') flash(rows.get(event.company)!, event.verdict === 'needs' ? 'var(--held)' : 'var(--live)');
    }
    if (action.type === 'reset') {
      lastLine = '';
      for (const [, chip] of jobChips) chip.remove();
      jobChips.clear();
    }

    render(animate, born);
    for (const lamp of outcome.lamps) showStatement(figure, lamp, LEA_MODEL.statements[lamp - 1], env);
    cue();
    if (timer === undefined) schedule();
  }

  for (const [kind, button] of askButtons) {
    button.addEventListener('click', () => {
      if (!isControlDisabled(button)) apply({ type: 'ask', kind });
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
    render(false);
    schedule();
  });

  setControlDisabled(toggle, null);
  setControlDisabled(reset, null);
  markNextStep(figure);
  render(false);
}
