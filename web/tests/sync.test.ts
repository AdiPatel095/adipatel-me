import { describe, it } from 'node:test';
import { expect } from './expect.js';
import type { SyncDevice, SyncEventType } from '../ts/models/sync/copy.js';
import { initial, reduce, type Action } from '../ts/models/sync/rules.js';

const capLine = 'Log full at 12 events. Reset to keep going.';

function session() {
  let state = initial();
  const step = (action: Action) => {
    const outcome = reduce(state, action);
    state = outcome.state;
    for (const line of outcome.log) expect(line.length).toBeLessThanOrEqual(76);
    return outcome;
  };
  return {
    setOnline: (device: SyncDevice, online: boolean) => step({ type: 'setOnline', device, online }),
    event: (device: SyncDevice, event: SyncEventType) => step({ type: 'event', device, event }),
    reset: () => step({ type: 'reset' }),
  };
}

describe('SEL offline sync rules', () => {
  it('starts with two events, both devices online and no replay or divergence', () => {
    const first = { time: 1, type: 'solve', device: 'phone' };
    const second = { time: 2, type: 'solve', device: 'laptop' };
    const device = { online: true, streak: 2, log: [first, second] };
    expect(initial()).toEqual({
      clock: 2, devices: { phone: device, laptop: device },
      server: [{ ...first, sequence: 1 }, { ...second, sequence: 2 }],
      replayed: [], diverged: false, workedOffline: false,
    });
  });

  it('W9 replays both logs from the beginning while the server keeps receipt order', () => {
    const { setOnline, event } = session();
    const offline = setOnline('phone', false);
    expect(offline.log).toEqual(['Phone offline.']);
    expect(offline.syncs).toEqual({});
    expect(offline.state.devices.phone).toMatchObject({ online: false, streak: 2 });
    expect(offline.state.diverged).toBe(false);

    const t3 = event('phone', 'solve');
    expect(t3.log).toEqual(['Phone: solve at t3. Offline, kept in its own log.']);
    expect(t3.lamps).toEqual([1]);
    expect(t3.state.devices.phone.streak).toBe(3);
    expect(t3.state.devices.laptop.streak).toBe(2);
    expect(t3.state.server.map(({ time }) => time)).toEqual([1, 2]);
    expect(t3.state.diverged).toBe(true);

    const t4 = event('laptop', 'miss');
    expect(t4.log).toEqual(['Laptop: miss at t4. Synced.']);
    expect(t4.syncs).toEqual({ laptop: { pushed: 1, pulled: 0, replayed: false, foldRows: [] } });
    expect(t4.state.devices.laptop.streak).toBe(0);
    expect(t4.state.devices.phone.streak).toBe(3);
    expect(t4.state.server.map(({ time }) => time)).toEqual([1, 2, 4]);

    const t5 = event('phone', 'solve');
    expect(t5.log).toEqual(['Phone: solve at t5. Offline, kept in its own log.']);
    expect(t5.state.devices.phone.streak).toBe(4);
    expect(t5.state.devices.phone.log.map(({ time }) => time)).toEqual([1, 2, 3, 5]);
    expect(t5.state.devices.laptop.log.map(({ time }) => time)).toEqual([1, 2, 4]);

    const synced = setOnline('phone', true);
    expect(synced.log).toEqual([
      'Phone pulled an older event and replayed. Streak 1.',
      'Laptop pulled an older event and replayed. Streak 1. Both devices agree.',
    ]);
    expect(synced.lamps).toEqual([2, 3]);
    expect(synced.state.replayed).toEqual(['phone', 'laptop']);
    expect(synced.state.diverged).toBe(false);
    expect(synced.state.devices.phone).toEqual(synced.state.devices.laptop);
    expect(synced.state.devices.phone.log.map(({ time, type, device }) => [time, type, device])).toEqual([
      [1, 'solve', 'phone'], [2, 'solve', 'laptop'], [3, 'solve', 'phone'], [4, 'miss', 'laptop'], [5, 'solve', 'phone'],
    ]);
    expect(synced.state.devices.phone.streak).toBe(1);
    expect(synced.state.server.map(({ sequence, time }) => [sequence, time])).toEqual([[1, 1], [2, 2], [3, 4], [4, 3], [5, 5]]);
    const foldRows = [1, 2, 3, 0, 1].map((streak, index) => ({ time: index + 1, streak }));
    expect(synced.syncs).toEqual({
      phone: { pushed: 2, pulled: 1, replayed: true, foldRows },
      laptop: { pushed: 0, pulled: 2, replayed: true, foldRows },
    });
    expect(t5.state.devices.phone.log.map(({ time }) => time)).toEqual([1, 2, 3, 5]);
  });

  it('Q-L11 attaches agreement to the only replay line when the second device pulls incrementally', () => {
    const { setOnline, event } = session();
    setOnline('phone', false);
    event('laptop', 'solve');
    event('phone', 'solve');
    const synced = setOnline('phone', true);
    expect(synced.log).toEqual(['Phone pulled an older event and replayed. Streak 4. Both devices agree.']);
    expect(synced.syncs.laptop).toEqual({ pushed: 0, pulled: 1, replayed: false, foldRows: [{ time: 4, streak: 4 }] });
    expect(synced.state.replayed).toEqual(['phone']);
  });

  it('writes the second replay line even when the first device only applies newer events', () => {
    const { setOnline, event } = session();
    setOnline('phone', false);
    event('phone', 'solve');
    event('laptop', 'solve');
    const synced = setOnline('phone', true);
    expect(synced.log).toEqual([
      'Phone online. Pushed 1, pulled 1. Streak 4.',
      'Laptop pulled an older event and replayed. Streak 4. Both devices agree.',
    ]);
    expect(synced.syncs.phone).toEqual({ pushed: 1, pulled: 1, replayed: false, foldRows: [{ time: 4, streak: 4 }] });
    expect(synced.state.replayed).toEqual(['laptop']);
  });

  it('distinguishes toggling an idle device, a pull-only sync and a normal online event', () => {
    const { setOnline, event } = session();
    expect(setOnline('laptop', false).log).toEqual(['Laptop offline.']);
    expect(setOnline('laptop', true).log).toEqual(['Laptop online. Nothing to sync.']);
    setOnline('phone', false);
    event('laptop', 'miss');
    const synced = setOnline('phone', true);
    expect(synced.log).toEqual(['Phone online. Pushed 0, pulled 1. Streak 0. Both devices agree.']);
    expect(synced.lamps).toEqual([]);
    const next = event('phone', 'solve');
    expect(next.log).toEqual(['Phone: solve at t4. Synced.']);
    expect(next.state.devices.laptop.streak).toBe(1);
    expect(next.state.diverged).toBe(false);
  });

  it('syncs an offline change even when the other device is still offline', () => {
    const { setOnline, event } = session();
    setOnline('phone', false);
    setOnline('laptop', false);
    event('phone', 'solve');
    const first = setOnline('phone', true);
    expect(first.log).toEqual(['Phone online. Pushed 1, pulled 0. Streak 3.']);
    expect(first.lamps).toEqual([]);
    expect(first.syncs.laptop).toBeUndefined();
    const second = setOnline('laptop', true);
    expect(second.log).toEqual(['Laptop online. Pushed 0, pulled 1. Streak 3. Both devices agree.']);
    expect(second.lamps).toEqual([2]);
  });

  it('W10 caps the global event clock even when all three logs are individually below 12', () => {
    const { setOnline, event, reset } = session();
    setOnline('phone', false);
    setOnline('laptop', false);
    for (let i = 0; i < 9; i++) event(i % 2 ? 'phone' : 'laptop', 'solve');
    const full = event('phone', 'solve');
    expect(full.log).toEqual(['Phone: solve at t12. Offline, kept in its own log.', capLine]);
    expect(full.state.clock).toBe(12);
    expect(full.state.devices.phone.log).toHaveLength(7);
    expect(full.state.devices.laptop.log).toHaveLength(7);
    expect(full.state.server).toHaveLength(2);
    for (const device of ['phone', 'laptop'] as const) {
      for (const type of ['solve', 'miss'] as const) {
        const ignored = event(device, type);
        expect(ignored.state).toBe(full.state);
        expect(ignored.log).toEqual([]);
      }
    }
    setOnline('laptop', true);
    const synced = setOnline('phone', true);
    expect(synced.state.devices.phone.streak).toBe(12);
    expect(synced.log.at(-1)).toBe('Laptop pulled an older event and replayed. Streak 12. Both devices agree.');
    const rested = reset();
    expect(rested).toEqual({ state: { ...initial(), workedOffline: true }, log: ['Reset.'], lamps: [], syncs: {} });
    expect(event('phone', 'solve').log).toEqual(['Phone: solve at t3. Synced.']);
  });

  it('preserves the first lamp as a prerequisite for the next demonstration after Reset', () => {
    const { setOnline, event, reset } = session();
    setOnline('phone', false);
    expect(event('phone', 'solve').lamps).toEqual([1]);
    expect(reset().lamps).toEqual([]);
    expect(event('laptop', 'solve').lamps).toEqual([2]);
  });
});
