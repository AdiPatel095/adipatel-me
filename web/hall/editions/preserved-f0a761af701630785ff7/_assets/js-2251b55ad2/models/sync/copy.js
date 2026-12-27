const devices = { phone: 'Phone', laptop: 'Laptop' };
export const SYNC_INITIAL_EVENTS = [
    { time: 1, type: 'solve', device: 'phone', sequence: 1 },
    { time: 2, type: 'solve', device: 'laptop', sequence: 2 },
];
export const SYNC = {
    task: 'Take the phone offline, tap on both devices, then bring it back.',
    caption: "A two-event reducer. SEL's real reducer tracks mastery, schedules and readiness.",
    statements: [
        'Offline, a device keeps working from its own log.',
        'After a sync, both devices hold the same log and show the same streak.',
        'An older event arriving late causes a replay, not a patch.',
    ],
    labels: {
        devices,
        server: 'Server',
        online: 'Online',
        deviceOnline: (device) => `${devices[device]} online`,
        streak: 'Streak',
        deviceStreak: (device) => `${devices[device]} streak`,
        solve: 'Solve',
        miss: 'Miss',
        log: 'Log',
        time: (time) => `t${time}`,
        offline: 'offline',
        replayed: 'replayed',
    },
    log: {
        eventOnline: (device, type, time) => `${devices[device]}: ${type} at t${time}. Synced.`,
        eventOffline: (device, type, time) => `${devices[device]}: ${type} at t${time}. Offline, kept in its own log.`,
        wentOffline: (device) => `${devices[device]} offline.`,
        nothingToSync: (device) => `${devices[device]} online. Nothing to sync.`,
        synced: (device, pushed, pulled, streak) => `${devices[device]} online. Pushed ${pushed}, pulled ${pulled}. Streak ${streak}.`,
        replayed: (device, streak) => `${devices[device]} pulled an older event and replayed. Streak ${streak}.`,
        agree: ' Both devices agree.',
        full: 'Log full at 12 events. Reset to keep going.',
    },
};
