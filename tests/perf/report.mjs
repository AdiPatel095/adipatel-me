// Optional, private companion to the frame test. Bind only to loopback and
// expose one private HTTPS path. No route reads chat history.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { phases, rates, resultText } from './stats.mjs';

const run = promisify(execFile);
const keyPattern = /^[a-f0-9]{48}$/;
const idPattern = /^[a-f0-9-]{36}$/;

const numbers = (values, count) =>
  Array.isArray(values) && values.length === count && values.every(Number.isFinite);

function valid(sample, minimum, legacy = false) {
  if (!numbers(sample, legacy ? 4 : 6)) return false;
  const [frames, duration, tail, max, over20, at25] = sample;
  if (!Number.isInteger(frames) || frames < 1 || frames > 9000 || duration < minimum || duration > 60000)
    return false;
  const n = Math.ceil(frames / 100);
  if (
    max <= 0 ||
    tail > duration + 0.001 ||
    max > tail ||
    tail > max * n + 0.001 ||
    tail * frames + 0.001 < duration * n
  )
    return false;
  return (
    legacy ||
    (Number.isInteger(over20) &&
      Number.isInteger(at25) &&
      at25 >= 0 &&
      at25 <= over20 &&
      over20 <= frames &&
      (max > 20 ? over20 > 0 : over20 === 0) &&
      (max >= 25 ? at25 > 0 : at25 === 0))
  );
}

// Only validated numbers enter a fixed template. Keep accepting the original
// four numbers from phones that have the previous test open.
export function messageFor(sample) {
  if (Array.isArray(sample)) {
    if (!valid(sample, 18000, true)) return;
    const [frames, duration, , max] = sample;
    const { average, low } = rates(sample);
    return `Shared from the private hero frame test — ${average} fps average, ${low} fps 1% low, ${max.toFixed(1)} ms longest frame. ${frames} frames in ${(duration / 1000).toFixed(2)} seconds.`;
  }
  const { hero, idle, gpu, peaks, slow } = sample ?? {};
  if (
    !valid(hero, 18000) ||
    !valid(idle, 6000) ||
    (gpu !== 0 && gpu !== 1) ||
    !numbers(peaks, phases.length) ||
    !numbers(slow, phases.length) ||
    Math.max(...peaks) !== hero[3] ||
    peaks.some((v) => v < 0) ||
    slow.some((v, i) => !Number.isInteger(v) || v < 0 || (peaks[i] > 20 ? v === 0 : v > 0)) ||
    slow.reduce((a, b) => a + b) !== hero[4]
  )
    return;
  return 'Shared from the private hero frame test\n' + resultText({ hero, idle, gpu, peaks, slow });
}

export function receiver({ origin, key }, deliver) {
  if (!keyPattern.test(key) || !origin.startsWith('https://') || new URL(origin).origin !== origin)
    throw new Error('Invalid preview origin or sharing key');
  const sent = new Set();
  let busy = false,
    lastSent = 0;
  return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    function reply(status) {
      res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end();
    }
    if (req.url !== '/' || req.method !== 'POST') return reply(404);
    if (req.headers.origin !== origin || req.headers['x-frame-key'] !== key) return reply(403);
    if (req.headers['content-type'] !== 'application/json') return reply(415);
    if (Number(req.headers['content-length']) > 512) return reply(413);

    let id, sample;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 512) return reply(413);
      }
      ({ id, sample } = JSON.parse(body));
    } catch {
      return reply(400);
    }
    const message = messageFor(sample);
    if (!message || typeof id !== 'string' || !idPattern.test(id)) return reply(400);
    if (sent.has(id)) return reply(204);
    if (busy || Date.now() - lastSent < 15000) return reply(429);
    busy = true;
    try {
      await deliver(message);
      lastSent = Date.now();
      sent.add(id);
      if (sent.size > 256) sent.delete(sent.values().next().value);
      reply(204);
    } catch {
      reply(503);
    } finally {
      busy = false;
    }
  });
}

if (import.meta.main) {
  const { cli, thread, origin, key, port } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  if (!cli.startsWith('/') || !idPattern.test(thread)) throw new Error('Invalid local destination');
  const options = { timeout: 12000, maxBuffer: 128 * 1024 };
  const check = await run(cli, ['thread', 'show', thread, '--messages', '0', '--json'], options);
  if (JSON.parse(check.stdout).thread?.threadId !== thread) throw new Error('Unable to verify destination');
  receiver({ origin, key }, async (message) => {
    const { stdout } = await run(cli, ['thread', 'send', thread, message, '--json'], options);
    const result = JSON.parse(stdout);
    if (result.error || result.status === 'failed' || (result.threadId && result.threadId !== thread))
      throw new Error('Message was not accepted');
  }).listen(port, '127.0.0.1');
}
