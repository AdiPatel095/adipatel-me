// Turns what the rules report into the models' log lines. The sentences are the copy's own; this only
// picks which one each event gets, the same way for every design.
import { ENGINE } from './engine/copy.js';
import type { Event as EngineEvent } from './engine/rules.js';
import { LEDGER } from './ledger-assistant/copy.js';
import type { Event as LedgerEvent } from './ledger-assistant/rules.js';

function engineSentence(event: EngineEvent): string {
  const why = ENGINE.why;
  switch (event.type) {
    case 'queued': return why.queued(event.op.caller, event.op.intent, event.op.lane);
    case 'full': return why.full(event.caller, event.lane);
    case 'sent':
      if (event.reason === 'gap') return why.sentPastGap(event.op.caller, event.op.intent);
      if (event.reason === 'priority' && event.passed) return why.sentByPriority(event.op.caller, event.op.intent, event.passed.caller);
      return why.sent(event.op.caller, event.op.intent);
    case 'waiting': return why.waiting;
    case 'committed': return why.committed(event.op.caller, event.op.intent, event.revision, event.receipt);
    case 'refused': return event.locked ? why.refusedLocked(event.op.caller, event.dropped) : why.refused(event.op.caller);
    case 'refuseArmed': return why.refuseArmed;
    case 'refuseCleared': return why.refuseCleared;
  }
}

/** A reply and the next send can land on one tick. The reply is the news; a plain send is not. */
export function engineLines(events: readonly EngineEvent[]): string[] {
  const settled = events.some((event) => event.type === 'committed' || event.type === 'refused');
  return events
    .filter((event) => !(settled && event.type === 'sent' && event.reason === 'next') && !(settled && event.type === 'waiting'))
    .map(engineSentence);
}

function ledgerSentence(event: LedgerEvent): string {
  const why = LEDGER.why;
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

export function ledgerLines(events: readonly LedgerEvent[]): string[] {
  return events.map(ledgerSentence);
}
