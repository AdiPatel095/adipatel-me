import { RESET_LOG } from '../../kit.js';
import { SYNC, SYNC_INITIAL_EVENTS, type SyncDevice, type SyncEventType } from './copy.js';
import type { Outcome } from '../types.js';

export const DEVICES = ['phone', 'laptop'] as const;
export const EVENT_CAP = 12;

export interface Event {
  time: number;
  type: SyncEventType;
  device: SyncDevice;
}

interface ServerEvent extends Event {
  sequence: number;
}

interface Device {
  online: boolean;
  log: readonly Event[];
  streak: number;
}

export interface State {
  clock: number;
  devices: Record<SyncDevice, Device>;
  server: readonly ServerEvent[];
  replayed: readonly SyncDevice[];
  diverged: boolean;
  workedOffline: boolean;
}

export type Action =
  | { type: 'setOnline'; device: SyncDevice; online: boolean }
  | { type: 'event'; device: SyncDevice; event: SyncEventType }
  | { type: 'reset' };

export interface FoldRow {
  time: number;
  streak: number;
}

interface Exchange {
  pushed: number;
  pulled: number;
  replayed: boolean;
  foldRows: readonly FoldRow[];
}

interface SyncOutcome extends Outcome<State> {
  syncs: Partial<Record<SyncDevice, Exchange>>;
}

const otherDevice = { phone: 'laptop', laptop: 'phone' } as const;

function deviceEvent({ time, type, device }: ServerEvent): Event {
  return { time, type, device };
}

export function initial(): State {
  const log = SYNC_INITIAL_EVENTS.map(deviceEvent);
  return {
    clock: 2,
    devices: { phone: { online: true, log, streak: 2 }, laptop: { online: true, log, streak: 2 } },
    server: SYNC_INITIAL_EVENTS,
    replayed: [],
    diverged: false,
    workedOffline: false,
  };
}

export function applyEvent(streak: number, type: SyncEventType): number {
  return type === 'solve' ? streak + 1 : 0;
}

function syncDevice(device: Device, server: readonly ServerEvent[]) {
  const serverTimes = new Set(server.map(({ time }) => time));
  const deviceTimes = new Set(device.log.map(({ time }) => time));
  const pushed = device.log.filter(({ time }) => !serverTimes.has(time));
  const pulled = server.filter(({ time }) => !deviceTimes.has(time)).map(deviceEvent).sort((a, b) => a.time - b.time);
  const latestTime = device.log.at(-1)?.time ?? 0;
  const replayed = pulled.length > 0 && pulled[0].time < latestTime;
  const merged = [...device.log, ...pulled];
  if (replayed) merged.sort((a, b) => a.time - b.time);

  let streak = replayed ? 0 : device.streak;
  const foldRows = (replayed ? merged : pulled).map(({ time, type }) => {
    streak = applyEvent(streak, type);
    return { time, streak };
  });
  return {
    device: { ...device, log: merged, streak },
    server: [...server, ...pushed.map((event, index) => ({ ...event, sequence: server.length + index + 1 }))],
    exchange: { pushed: pushed.length, pulled: pulled.length, replayed, foldRows },
  };
}

function sameLog(a: readonly Event[], b: readonly Event[]): boolean {
  return a.length === b.length && a.every(({ time }, index) => time === b[index].time);
}

export function reduce(state: State, action: Action): SyncOutcome {
  if (action.type === 'reset') {
    // The first statement lamp survives Reset, including its role in lighting the second.
    return { state: { ...initial(), workedOffline: state.workedOffline }, log: [RESET_LOG], lamps: [], syncs: {} };
  }

  const { device } = action;
  const before = state.devices[device];
  const adding = action.type === 'event';
  if (adding ? state.clock >= EVENT_CAP : before.online === action.online) {
    return { state, log: [], lamps: [], syncs: {} };
  }

  const clock = state.clock + Number(adding);
  const changed: Device = adding ? {
    ...before,
    log: [...before.log, { time: clock, type: action.event, device }],
    streak: applyEvent(before.streak, action.event),
  } : { ...before, online: action.online };
  const devices = { ...state.devices, [device]: changed };
  const syncs: SyncOutcome['syncs'] = {};
  const replayed: SyncDevice[] = [];
  let server = state.server;

  if (changed.online) {
    for (const current of [device, otherDevice[device]]) {
      if (!devices[current].online) continue;
      const synced = syncDevice(devices[current], server);
      devices[current] = synced.device;
      server = synced.server;
      syncs[current] = synced.exchange;
      if (synced.exchange.replayed) replayed.push(current);
    }
  }

  let line: string;
  const own = syncs[device];
  if (adding) {
    line = changed.online ? SYNC.log.eventOnline(device, action.event, clock) : SYNC.log.eventOffline(device, action.event, clock);
  } else if (!own) {
    line = SYNC.log.wentOffline(device);
  } else if (own.replayed) {
    line = SYNC.log.replayed(device, devices[device].streak);
  } else if (own.pushed || own.pulled) {
    line = SYNC.log.synced(device, own.pushed, own.pulled, devices[device].streak);
  } else {
    line = SYNC.log.nothingToSync(device);
  }

  const log = [line];
  const other = otherDevice[device];
  if (syncs[other]?.replayed) log.push(SYNC.log.replayed(other, devices[other].streak));
  const identical = sameLog(devices.phone.log, devices.laptop.log);
  const agreed = changed.online && devices[other].online && identical;
  if (agreed && state.diverged) log[log.length - 1] += SYNC.log.agree;
  if (adding && clock === EVENT_CAP) log.push(SYNC.log.full);

  const lamps: SyncOutcome['lamps'] = [];
  const addedOffline = adding && !changed.online;
  const workedOffline = state.workedOffline || addedOffline;
  if (addedOffline) lamps.push(1);
  if (agreed && workedOffline) lamps.push(2);
  if (replayed.length) lamps.push(3);

  return { state: { clock, devices, server, replayed, diverged: !identical, workedOffline }, log, lamps, syncs };
}
