import { mock, test } from 'node:test';
import { createCopyAction } from '../ts/kit.js';
import { expect } from './expect.js';

const email = 'adipatel095@gmail.com';
type Show = (state: 'idle' | 'copied' | 'failed') => void;
const lastState = (show: { mock: { calls: { arguments: unknown[] }[] } }) => show.mock.calls.at(-1)?.arguments[0];

test('copies the exact value and clears success after 1,600 ms', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const write = mock.fn(async (_value: string) => {});
    const show = mock.fn<Show>(() => {});
    const { copy } = createCopyAction(email, write, show);
    await copy();
    expect(write.mock.calls[0]?.arguments).toEqual([email]);
    expect(lastState(show)).toBe('copied');
    mock.timers.tick(1599);
    expect(lastState(show)).toBe('copied');
    mock.timers.tick(1);
    expect(lastState(show)).toBe('idle');
  } finally {
    mock.timers.reset();
  }
});

for (const [name, write] of [
  ['missing', () => undefined],
  ['refused', () => Promise.reject(new Error('Refused'))],
] as const) {
  test(`the ${name} clipboard shows failure feedback until cleared`, async () => {
    const show = mock.fn<Show>(() => {});
    const { copy, clear } = createCopyAction(email, write, show);
    await copy();
    expect(lastState(show)).toBe('failed');
    clear();
    expect(lastState(show)).toBe('idle');
  });
}

test('a stale write completion cannot overwrite newer feedback', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let rejectFirst!: (error: Error) => void;
    const first = new Promise<void>((_, reject) => { rejectFirst = reject; });
    const write = mock.fn((_value: string) => Promise.resolve());
    write.mock.mockImplementationOnce(() => first);
    const show = mock.fn<Show>(() => {});
    const { copy } = createCopyAction(email, write, show);
    const pending = copy();
    await copy();
    rejectFirst(new Error('Refused'));
    await pending;
    expect(lastState(show)).toBe('copied');
  } finally {
    mock.timers.reset();
  }
});
