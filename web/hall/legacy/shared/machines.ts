// The two models as machines the run loop can drive.
import * as engine from './engine/rules.js';
import * as ledger from './ledger-assistant/rules.js';
import { engineLines, ledgerLines } from './narrate.js';
import type { Machine } from './run.js';

const ENGINE_TICK: engine.Action = { type: 'tick' };
const ENGINE_RESET: engine.Action = { type: 'reset' };
const LEDGER_TICK: ledger.Action = { type: 'tick' };
const LEDGER_RESET: ledger.Action = { type: 'reset' };

export const engineMachine: Machine<engine.State, engine.Action, engine.Event> = {
  initial: engine.initial,
  reduce: engine.reduce,
  busy: engine.busy,
  tick: ENGINE_TICK,
  reset: ENGINE_RESET,
  lines: engineLines,
};

export const ledgerMachine: Machine<ledger.State, ledger.Action, ledger.Event> = {
  initial: ledger.initial,
  reduce: ledger.reduce,
  busy: ledger.busy,
  tick: LEDGER_TICK,
  reset: LEDGER_RESET,
  lines: ledgerLines,
};
