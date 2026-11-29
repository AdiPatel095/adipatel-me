export interface Outcome<S> {
  state: S;
  log: string[];
  lamps: (1 | 2 | 3)[];
}

export interface ModelRules<S, A> {
  initial(): S;
  reduce(state: S, action: A): Outcome<S>;
}
