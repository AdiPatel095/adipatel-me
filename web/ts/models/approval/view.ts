import { appendModelLog, onMotionStop, setControlDisabled, setLamp, showModelLamp, type ModelEnvironment } from '../../kit.js';
import { actions, enabled, initial, reduce } from './rules.js';

export function mount(figure: HTMLElement, env: ModelEnvironment) {
  const card = figure.querySelector<HTMLElement>('.approval__task')!;
  const revision = card.querySelector<HTMLElement>('[data-version]')!;
  const proposal = figure.querySelector<HTMLElement>('.approval__proposal')!;
  const log = figure.querySelector<HTMLElement>('[data-model-log]')!;
  const lamps = figure.parentElement!.querySelectorAll<HTMLElement>('[data-model-lamp]');
  const controls = actions.map(action => ({
    action, button: figure.querySelector<HTMLButtonElement>(`[data-approval="${action}"]`)!,
  }));
  let state = initial();
  let travel: Animation | undefined;
  onMotionStop(() => travel?.cancel());

  function render() {
    const { version, lane, proposal: move } = state;
    const column = figure.querySelector<HTMLElement>(`[data-lane="${lane}"]`)!;
    if (column !== card.parentElement) {
      const before = card.getBoundingClientRect().left;
      travel?.cancel();
      column.append(card);
      if (!env.reducedMotion) {
        const dx = before - card.getBoundingClientRect().left;
        travel = card.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
          { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }
    revision.textContent = 'Version ' + version;
    proposal.toggleAttribute('data-stale', !!move && move.version !== version);
    proposal.textContent = move
      ? `Agent proposes moving version ${move.version} to ${move.to}.`
      : 'No pending move';
    for (const { action, button } of controls) {
      setControlDisabled(button, enabled(state, action) ? null : proposal.id);
    }
  }
  for (const { action, button } of controls) {
    button.addEventListener('click', () => {
      if (!enabled(state, action)) return;
      const result = reduce(state, action);
      state = result.state;
      if (action === 'reset') {
        travel?.cancel();
        for (const lamp of lamps) setLamp(lamp.querySelector('.lamp'), 'off');
        log.replaceChildren();
      }
      render();
      for (const line of result.log) appendModelLog(log, line);
      for (const id of result.lamps) showModelLamp(figure, id, lamps[id - 1].nextElementSibling!.textContent!, env);
    });
  }
  render();
}

const url = new URL(import.meta.url);
if (url.searchParams.has('retry')) window.portfolioModelRetries?.get(url.href)?.({ mount });
