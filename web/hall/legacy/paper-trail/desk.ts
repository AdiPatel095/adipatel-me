// What the two counters do, told to the 3D desk when there is one: a slip taken, a receipt printed
// and stamped, a company's card given its verdict.
export interface DeskWatcher {
  ticket(model: 'engine' | 'ledger', label: string): void;
  /** A receipt of two lines, stamped with a word: in the good colour, or the bad one. */
  receipt(model: 'engine' | 'ledger', lines: string[], stamp: string, good: boolean): void;
  verdict(company: number, word: string, good: boolean): void;
  reset(model: 'engine' | 'ledger'): void;
}

let watcher: DeskWatcher | null = null;

export function watchDesk(next: DeskWatcher | null): void {
  watcher = next;
}

export function desk(): DeskWatcher | null {
  return watcher;
}
