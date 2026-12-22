/** Moving the model's volumes. A volume's place and size are CSS numbers in board units. */
export type Kind = 'card' | 'foam' | 'live' | 'wrong' | 'ink' | 'pad';
export interface Dims { x?: number; y?: number; w?: number; d?: number; h?: number }

export function setVol(vol: HTMLElement, dims: Dims, kind?: Kind) {
  for (const [axis, value] of Object.entries(dims)) vol.style.setProperty(`--${axis}`, String(value));
  if (kind) vol.dataset.kind = kind;
}

/** Sets how a volume's height changes next: slowly and evenly while something runs, or with the usual ease. */
export function pace(vol: HTMLElement, ms?: number) {
  vol.style.transition = ms === undefined ? '' : `inset-inline-start 620ms, inset-block-start 620ms, --h ${ms}ms linear`;
}

export function makeVol(parent: HTMLElement, dims: Dims, kind: Kind): HTMLElement {
  const vol = document.createElement('div');
  vol.className = 'vol';
  vol.append(Object.assign(document.createElement('i'), { className: 'vol__s' }), Object.assign(document.createElement('i'), { className: 'vol__e' }), document.createElement('b'));
  setVol(vol, dims, kind);
  parent.append(vol);
  return vol;
}

export function tag(vol: HTMLElement | null | undefined, text: string) {
  const label = vol?.querySelector<HTMLElement>('[data-tag]');
  if (label && label.textContent !== text) label.textContent = text;
}

/** The machine a rig drives. There is one of each on a page's board. */
export function machine(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-machine="${name === 'lea' ? 'ledger' : name}"]`);
}
