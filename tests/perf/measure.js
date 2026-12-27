// Observe the browser's animation clock, including all menu transitions.
// Avoid DOM updates during sampling. Only the private link can submit, and
// only after a completed run and an explicit tap. Keep its key out of HTTP URLs.
import { compare, phases, rates, resultText } from './stats.mjs?v=3';

const key = new URLSearchParams(location.hash.slice(1)).get('send');
const meter = document.createElement('div');
meter.id = 'frame-test';
meter.role = 'status';
document.body.append(meter);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const hero = document.querySelector('.hero');
const menu = document.getElementById('nav-sheet');
const toggle = document.querySelector('[data-menu-toggle]');
const fields = document.querySelectorAll('[data-fields] button');
const links = menu.querySelectorAll('[data-section-link]');
const pause = document.querySelector('.motion-switch');
const explore = document.querySelector('.open-field');
const baseline = [],
  times = [];
let measuringIdle = false,
  step = -1,
  finished = false;

function action(label, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => handler(button));
  meter.append(button);
}

function table([head, ...body]) {
  const grid = document.createElement('table');
  for (const row of [head, ...body]) {
    const tr = grid.insertRow();
    row.forEach((value, i) => {
      const cell = document.createElement(row === head || i === 0 ? 'th' : 'td');
      if (cell.tagName === 'TH') cell.scope = row === head ? 'col' : 'row';
      cell.textContent = value;
      tr.append(cell);
    });
  }
  meter.append(grid);
}

function scores({ hero, idle, gpu, peaks, slow }) {
  const both = [hero, idle];
  table([
    [gpu ? 'WebGL' : '2D', 'Hero', 'Paused'],
    ['Average fps', ...both.map((s) => rates(s).average)],
    ['1% low fps', ...both.map((s) => rates(s).low)],
    ['Longest (ms)', ...both.map((s) => s[3].toFixed(1))],
    ['Over 20 ms', ...both.map((s) => s[4])],
    ['25 ms or more', ...both.map((s) => s[5])],
    ['Frames', ...both.map((s) => s[0])],
    ['Seconds', ...both.map((s) => (s[1] / 1000).toFixed(2))],
  ]);
  table([['Phase', 'Max ms', '>20 ms'], ...phases.map((name, i) => [name, peaks[i].toFixed(1), slow[i]])]);
}

function finish(text, sample) {
  finished = true;
  if (measuringIdle && document.documentElement.hasAttribute('data-paused')) pause.click();
  if (!menu.hidden) toggle.click();
  meter.textContent = sample ? '' : text + '\n';
  if (sample) {
    scores(sample);
    if (key && /^[a-f0-9]{48}$/.test(key)) {
      const id = crypto.randomUUID();
      const status = document.createElement('span');
      status.textContent = 'Send only these results to chat.';
      meter.append(status);
      action('Send to chat', async (button) => {
        button.disabled = true;
        status.textContent = 'Sending…';
        try {
          const response = await fetch('./report/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Frame-Key': key },
            body: JSON.stringify({ id, sample }),
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(16000),
          });
          if (response.status !== 204) throw new Error('Not accepted');
          button.textContent = 'Sent';
          status.textContent = 'Result sent to your chat.';
        } catch {
          button.disabled = false;
          status.textContent = 'Delivery unconfirmed. Retry or copy.';
        }
      });
    }
    action('Copy result', async (button) => {
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Select the numbers to copy';
      }
    });
    meter.append(document.createElement('br'));
  }
  action('Run again', () => location.reload());
  const home = document.createElement('a');
  home.textContent = 'Portfolio';
  home.href = '/';
  meter.append(home);
}

function sample(t) {
  if (finished) return;
  if (
    scrollY > 0 ||
    document.hidden ||
    reduced.matches ||
    document.documentElement.hasAttribute('data-paused') !== measuringIdle ||
    !hero.hasAttribute('data-painted')
  )
    return finish('Test interrupted');
  if (measuringIdle) {
    if (!menu.hidden) return finish('Test interrupted');
    baseline.push(t);
    if (t - baseline[0] < 6000) return requestAnimationFrame(sample);
    measuringIdle = false;
    pause.click();
    meter.textContent = 'Testing all three systems · 18 s';
    setTimeout(() => requestAnimationFrame(sample), 1200);
    return;
  }
  times.push(t);
  const elapsed = t - times[0];
  if (elapsed >= 18000) {
    const gpu = Number(!!hero.querySelector('canvas').getContext('webgl2'));
    const result = compare(times, baseline, gpu);
    return finish(resultText(result), result);
  }
  const seconds = elapsed / 1000;
  const index = Math.floor(elapsed / 1500);
  if (step !== index) {
    step = index;
    if (step % 4 === 3) explore.click();
    else {
      if (!menu.hidden) toggle.click();
      fields[step % 4].click();
    }
  }
  if (menu.hidden) {
    hero.querySelector('canvas').dispatchEvent(
      new PointerEvent('pointermove', {
        pointerType: 'touch',
        isPrimary: true,
        bubbles: true,
        clientX: innerWidth * (0.5 + 0.24 * Math.sin(seconds * 3)),
        clientY: innerHeight * (0.5 + 0.24 * Math.cos(seconds * 2)),
      }),
    );
  } else {
    const link = links[Math.floor(seconds * 4) % links.length];
    if (link !== document.activeElement) link.focus({ preventScroll: true });
  }
  requestAnimationFrame(sample);
}

meter.textContent = 'Preparing frame test';
document.addEventListener('visibilitychange', () => {
  if (!finished && document.hidden) finish('Test interrupted');
});
const deadline = performance.now() + 10000;
requestAnimationFrame(function ready(t) {
  if (finished) return;
  if (reduced.matches) return finish('Reduced motion is enabled');
  if (!hero.hasAttribute('data-painted')) {
    if (t > deadline) return finish('Renderer unavailable');
    requestAnimationFrame(ready);
    return;
  }
  if (!menu.hidden || document.documentElement.hasAttribute('data-paused')) return finish('Test interrupted');
  // Use the real pause control. Let its final static paint and layout settle
  // before measuring this browser's callback timing with the field stopped.
  measuringIdle = true;
  pause.click();
  meter.textContent = 'Measuring with motion paused · 6 s';
  setTimeout(() => requestAnimationFrame(sample), 500);
});
