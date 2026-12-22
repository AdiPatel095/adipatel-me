/**
 * Words for the Ledger Assistant model. They say "the assistant", never the short form of its name. This file is safe for the browser bundle: it imports nothing.
 * The statements and labels here describe the assistant and are part of the copy the owner confirms.
 */
type Company = 'a' | 'b' | 'c' | 'd';
type Feature = 'savings' | 'trip' | 'year';
type Kind = 'data' | 'app';
type Finding = 'changed' | 'weighed' | 'quiet' | 'unsourced';
type Verdict = 'revised' | 'held' | 'nothing' | 'needs';
type Step = 'thread' | 'tool' | 'check' | 'edit' | 'tests' | 'build';

const companies: Record<Company, string> = { a: 'Company A', b: 'Company B', c: 'Company C', d: 'Company D' };
const features: Record<Feature, string> = { savings: 'Savings rate', trip: 'Trip fund', year: 'Year so far' };
const verdicts: Record<Verdict, string> = { revised: 'Revised', held: 'Held on evidence', nothing: 'Nothing new', needs: 'Needs evidence' };

const money = (value: number) => `$${value.toFixed(2)}`;
const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

export const LEDGER = {
  task: 'Ask the assistant to change the data or the app, then run a day of research.',
  caption: 'Simplified: 4 made-up companies, 2 agents at a time, and requests that always pass their checks.',
  statements: [
    'The chat is one thread on the server. The app only shows it, so closing the app loses nothing.',
    'A request can change the app itself. The same thread edits the source, runs the checks and ships a build.',
    'Research agents bring evidence. The server works out each value and names the outcome, even when nothing moved.',
  ],
  tries: [
    'Ask the assistant to change data, close the app, then open it again.',
    'Ask the assistant for a new tile.',
    'Press “Run research”.',
  ],
  labels: {
    chat: 'Chat',
    research: 'Research',
    app: 'The app',
    tiles: 'Tiles in the app',
    baseTiles: ['Budget', 'Spending'],
    feature: features,
    newTile: 'new',
    messages: 'Chat with the assistant',
    noMessages: 'No messages yet',
    message: (kind: Kind, feature?: Feature) => (kind === 'app' && feature ? `New tile: ${features[feature]}` : 'Change data'),
    working: 'Working',
    done: 'Done',
    closed: 'Closed',
    ask: { data: 'Ask to change data', app: 'Ask for a new tile' } satisfies Record<Kind, string>,
    close: 'Close the app',
    open: 'Open the app',
    closedReason: 'The app is closed. Open it to ask.',
    queue: 'Server',
    queueHint: 'One request at a time',
    empty: 'Empty',
    thread: 'One thread',
    turn: (turn: number) => `Turn ${turn}`,
    sentNothing: 'Nothing sent yet',
    sentFirst: 'Sent: rules, schema, data',
    sentLater: 'Sent: request, what changed',
    paths: 'What the thread may do',
    path: { data: 'Change data', app: 'Change the app' } satisfies Record<Kind, string>,
    steps: { tool: 'Tool call', check: 'Server check', edit: 'Edit source', tests: 'Run checks', build: 'Build' } satisfies Record<Exclude<Step, 'thread'>, string>,
    revision: 'Revision',
    build: 'Build',
    chip: { data: 'Data', app: 'App' } satisfies Record<Kind, string>,
    chipLabel: (kind: Kind, id: number) => `Request ${id}: ${kind === 'app' ? 'change the app' : 'change data'}`,
    schedule: 'Schedule',
    scheduleHint: 'Twice each market day',
    run: 'Run research',
    runCount: 'Run',
    runningReason: 'A run is in progress.',
    waiting: 'Waiting',
    reading: 'An agent is reading',
    agents: 'Research agents',
    agentsHint: 'Public web only',
    idle: 'Idle',
    server: 'Server',
    serverHint: 'Works out the value',
    mathIdle: 'Waiting for a report',
    math: (values: readonly number[], chances: readonly number[], total: number) =>
      `${values.map((value, index) => `$${value} × ${chances[index]}%`).join(' + ')} = ${money(total)}`,
    mathUnsourced: 'No dated primary source',
    values: 'Values',
    company: companies,
    companyShort: { a: 'Co. A', b: 'Co. B', c: 'Co. C', d: 'Co. D' } satisfies Record<Company, string>,
    money,
    was: (value: number) => `was ${money(value)}`,
    verdict: verdicts,
    notReviewed: 'Not reviewed yet',
    next: 'Next step',
  },
  why: {
    idle: 'Nothing is running. Ask the assistant for something, or run the research.',
    asked: (kind: Kind, ahead: number) =>
      `The app sent a request to change ${kind === 'app' ? 'the app' : 'data'}. It is a job on the server now${ahead > 0 ? ', waiting behind the one in progress' : ''}.`,
    chatFull: 'Three requests are already waiting, so this one was not taken.',
    appComplete: 'The model’s app has room for three new tiles. Reset to start again.',
    turn: (turn: number) => (turn === 1
      ? 'Turn 1 starts the thread. The server sent the rules, the schema and the current data.'
      : `Turn ${turn} goes to the same thread. The server sent only the request and what changed since turn ${turn - 1}.`),
    step: {
      tool: 'The model called its tool with a list of changes. It cannot write to the data itself.',
      check: 'The server is checking every change against the current data. It applies all of them or none.',
      edit: 'The model is editing the app’s source for this request.',
      tests: 'The model is running the checks that cover what it changed.',
      build: 'The checks passed, so the model is making a new build.',
    } satisfies Record<Exclude<Step, 'thread'>, string>,
    applied: (revision: number, seen: boolean) =>
      `Every change passed. The records are at revision ${revision}${seen ? ', and the reply is in the chat' : '. The app is closed, so the reply waits on the server'}.`,
    shipped: (build: number, feature: Feature, seen: boolean) =>
      `Build ${build} shipped. The app has a new tile, ${features[feature]}${seen ? '' : ', for the next time it opens'}.`,
    appClosed: (unfinished: number) =>
      (unfinished > 0 ? 'The app is closed. The request keeps running on the server.' : 'The app is closed. The conversation stays on the server.'),
    appOpened: (messages: number, landed: number) =>
      `The app loaded the conversation from the server: ${count(messages, 'message', 'messages')}${landed > 0 ? `, ${landed} finished while it was closed` : ''}.`,
    runStarted: (run: number) => `Run ${run} started. Two agents at a time read the public web, one company each.`,
    reported: (company: Company, finding: Finding) => `${companies[company]}: ${{
      changed: 'the agent found evidence that changes the forecast and sent new inputs',
      weighed: 'the agent found news and judged it already inside the forecast',
      quiet: 'the agent found nothing new since the last review',
      unsourced: 'the agent’s report has no dated primary source',
    }[finding]}.`,
    reviewed: (company: Company, verdict: Verdict, was: number, now: number) => `${companies[company]}: ${verdicts[verdict]}. ${{
      revised: `The server worked the value out again: ${money(was)} to ${money(now)}.`,
      held: `The news is on record, and the value stays ${money(now)}.`,
      nothing: `The value stays ${money(now)}, and the review says so.`,
      needs: `The report was not accepted, so the last accepted value, ${money(now)}, stands.`,
    }[verdict]}`,
    runFinished: (run: number) => `Run ${run} is done. Every company has an outcome, including the ones that did not move.`,
  },
} as const;
