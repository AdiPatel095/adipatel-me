// Shared by the private test and its receiver. Keep the raw callback intervals
// on the device. In particular, never snap a sample to a presumed refresh rate.
export const phases = ['Lorenz', 'Aizawa', 'Thomas', 'Open Explore', 'Menu', 'Close Explore'];

// The action performed at the beginning of the interval owns that interval.
// Separate the first half-second of each menu transition from steady motion.
export function phaseAt(ms) {
  const step = Math.floor(ms / 1500) % 4;
  const transition = ms % 1500 < 500;
  if (step === 3) return transition ? 3 : 4;
  return step === 0 && ms >= 6000 && transition ? 5 : step;
}

export function summarize(timestamps) {
  const intervals = timestamps
    .slice(1)
    .map((t, i) => t - timestamps[i])
    .sort((a, b) => b - a);
  const frames = intervals.length;
  const duration = timestamps.at(-1) - timestamps[0];
  const tail = intervals.slice(0, Math.ceil(frames / 100)).reduce((a, b) => a + b, 0);
  return [
    frames,
    duration,
    tail,
    intervals[0],
    intervals.filter((t) => t > 20).length,
    intervals.filter((t) => t >= 25).length,
  ];
}

export function compare(active, paused, gpu) {
  const peaks = phases.map(() => 0);
  const slow = phases.map(() => 0);
  for (let i = 1; i < active.length; i++) {
    const phase = phaseAt(active[i - 1] - active[0]);
    const dt = active[i] - active[i - 1];
    peaks[phase] = Math.max(peaks[phase], dt);
    if (dt > 20) slow[phase]++;
  }
  return { hero: summarize(active), idle: summarize(paused), gpu, peaks, slow };
}

export function rates([frames, duration, tail]) {
  return {
    average: ((frames * 1000) / duration).toFixed(2),
    low: ((Math.ceil(frames / 100) * 1000) / tail).toFixed(2),
  };
}

export function resultText({ hero, idle, gpu, peaks, slow }) {
  function section(title, sample) {
    const [frames, duration, , max, over20, at25] = sample;
    const { average, low } = rates(sample);
    return [
      title + ' · ' + frames + ' frames in ' + (duration / 1000).toFixed(2) + ' s',
      average + ' fps avg · ' + low + ' fps 1% low',
      max.toFixed(1) + ' ms max · ' + over20 + ' >20 ms · ' + at25 + ' ≥25 ms',
    ].join('\n');
  }
  return [
    section(gpu ? 'Hero (WebGL)' : 'Hero (2D)', hero),
    section('Paused', idle),
    'Phase · longest interval · count >20 ms\n' +
      phases.map((name, i) => name + ' · ' + peaks[i].toFixed(1) + ' ms · ' + slow[i]).join('\n'),
  ].join('\n\n');
}
