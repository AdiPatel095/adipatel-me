// A live sequence diagram: lifelines, and a tape of rows that moves up as time passes. Each row can
// hold messages between lifelines, bars for work that is waiting or running, and short notes.
import { element, prefersReducedMotion } from '../shared/dom.js';

export type Kind = 'out' | 'back' | 'fail';

/** What a tape draws, told to the 3D world when there is one. */
export interface TapeWatcher {
  row(seq: string): void;
  message(seq: string, from: string, to: string, kind: Kind): void;
  post(seq: string, head: string, flags: { off?: boolean; alert?: boolean }): void;
  clear(seq: string): void;
}
let watcher: TapeWatcher | null = null;
export function watchTapes(next: TapeWatcher | null): void {
  watcher = next;
}

const ROW = 34;
const SPEED = 0.6; // px per ms: every message travels at this one speed.

export class Tape {
  private readonly columns: string[];
  private readonly heads = new Map<string, HTMLElement>();
  private readonly tape: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly rest: HTMLElement | null;
  private row: HTMLElement | null = null;
  private readonly visible: number;
  private readonly seq: string;

  constructor(private readonly root: HTMLElement, visible = 9) {
    this.visible = visible;
    this.seq = root.dataset.seq ?? '';
    this.tape = root.querySelector<HTMLElement>('[data-tape]')!;
    this.rows = root.querySelector<HTMLElement>('[data-rows]')!;
    this.rest = root.querySelector<HTMLElement>('[data-rest]');
    this.tape.style.setProperty('--rows', String(visible));
    const heads = [...root.querySelectorAll<HTMLElement>('[data-head]')];
    this.columns = heads.map((head) => head.dataset.head ?? '');
    heads.forEach((head) => this.heads.set(head.dataset.head ?? '', head));
    this.columns.forEach((_, index) => {
      const line = element('i', { class: 'll-seq__line' });
      line.style.left = `${this.x(index)}%`;
      this.tape.prepend(line);
    });
  }

  private x(index: number): number {
    return ((index + 0.5) / this.columns.length) * 100;
  }

  private at(column: string): number {
    return this.x(Math.max(0, this.columns.indexOf(column)));
  }

  /** Starts the next row. Everything drawn after this lands on it. */
  begin(): void {
    this.row = element('div', { class: 'll-row' });
    this.rows.append(this.row);
    while (this.rows.children.length > 40) this.rows.firstElementChild?.remove();
    if (this.rest) this.rest.hidden = true;
    const hiddenRows = Math.max(0, this.rows.children.length - this.visible);
    this.rows.style.transform = `translateY(${-hiddenRows * ROW}px)`;
    watcher?.row(this.seq);
  }

  message(from: string, to: string, label: string, kind: Kind, animate: boolean): void {
    if (!this.row) this.begin();
    const a = this.at(from);
    const b = this.at(to);
    const line = element('span', { class: 'll-m', 'data-kind': kind });
    line.style.left = `${Math.min(a, b)}%`;
    line.style.width = `${Math.abs(b - a)}%`;
    line.toggleAttribute('data-rtl', b < a);
    line.append(element('span', { class: 'll-m__label' }, label));
    this.row!.append(line);
    if (animate) watcher?.message(this.seq, from, to, kind);
    if (!animate || prefersReducedMotion()) return;
    const pixels = (Math.abs(b - a) / 100) * this.tape.clientWidth;
    line.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: Math.max(160, pixels / SPEED), easing: 'linear' });
  }

  /** A bar on a lifeline for this row: work waiting (`slot` 0 to 3) or running. */
  bar(column: string, slot: number, kind = ''): void {
    if (!this.row) this.begin();
    const bar = element('span', { class: 'll-b', 'data-kind': kind });
    bar.style.left = `calc(${this.at(column)}% + ${slot * 8}px)`;
    this.row!.append(bar);
  }

  note(column: string, text: string): void {
    if (!this.row) this.begin();
    const note = element('span', { class: 'll-n' }, text);
    note.style.left = `${this.at(column)}%`;
    this.row!.append(note);
  }

  /** The line of state under a lifeline's name. */
  head(column: string, text: string, flags: { off?: boolean; alert?: boolean } = {}): void {
    const head = this.heads.get(column);
    if (!head) return;
    const state = head.querySelector<HTMLElement>('[data-head-state]');
    if (state) state.textContent = text;
    head.toggleAttribute('data-off', Boolean(flags.off));
    head.toggleAttribute('data-alert', Boolean(flags.alert));
    watcher?.post(this.seq, column, flags);
  }

  clear(): void {
    this.rows.replaceChildren();
    this.rows.style.transform = '';
    this.row = null;
    if (this.rest) this.rest.hidden = false;
    watcher?.clear(this.seq);
  }
}
