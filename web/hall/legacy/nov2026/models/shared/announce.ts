import { shownStatement } from '../../content/models/shared.js';

export function announce(region: HTMLElement | null, text: string) {
  if (region) region.textContent = text;
}

export function shownAnnouncer(region: HTMLElement | null) {
  const pending: string[] = [];
  return (statement: string) => {
    pending.push(shownStatement(statement));
    if (pending.length === 1) {
      queueMicrotask(() => announce(region, pending.splice(0).join(' ')));
    }
  };
}
