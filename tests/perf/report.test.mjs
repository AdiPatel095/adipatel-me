import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { messageFor, receiver } from './report.mjs';
import { compare, phaseAt, rates, resultText } from './stats.mjs';

const sample = [1080, 18000, 198, 24];
const origin = 'https://preview.example:8449';
const key = 'b'.repeat(48);

async function client(t, deliver) {
  const server = receiver({ origin, key }, deliver);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const id = crypto.randomUUID();
  return async (options = {}) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { origin, 'x-frame-key': key, 'content-type': 'application/json', ...options.headers },
      body: JSON.stringify({ id, sample, ...options.data }),
    });
    return res.status;
  };
}

test('computes the 1% low from the worst 11 intervals and rejects inconsistent measurements', () => {
  assert.deepEqual(rates([1080, 18000, 220, 28]), { average: '60.00', low: '50.00' });
  assert.equal(
    messageFor(sample),
    'Shared from the private hero frame test — 60.00 fps average, 55.56 fps 1% low, 24.0 ms longest frame. 1080 frames in 18.00 seconds.',
  );
  for (const invalid of [
    [0, 18000, 0, 0],
    [1080, 18000, 1, 25],
    [1080, 18000, 100, 40],
    [1080, 18000, 200, 1],
    [1080, 17999, 198, 24],
    ['1080', 18000, 198, 24],
    [1080, 18000, Infinity, 24],
    null,
  ]) {
    assert.equal(messageFor(invalid), undefined);
  }
});

function comparison() {
  const active = Array.from({ length: 1081 }, (_, i) => Math.round((i * 1000) / 60));
  const idle = active.slice(0, 361);
  // A long interval at open, followed by a short one. Keep both measurements.
  active[271] = 4528;
  active[361] = 6025;
  active[91] = 1520;
  return compare(active, idle, 1);
}

test('separates a paused clock from all six phases and keeps the raw tail', () => {
  const result = comparison();
  assert.deepEqual(result.idle, [360, 6000, 68, 17, 0, 0]);
  assert.deepEqual(result.hero, [1080, 18000, 209, 28, 2, 2]);
  assert.deepEqual(result.peaks, [17, 20, 17, 28, 17, 25]);
  assert.deepEqual(result.slow, [0, 0, 0, 1, 0, 1]);
  assert.deepEqual(
    [0, 1500, 3000, 4500, 5000, 6000, 6500, 16500, 17999].map(phaseAt),
    [0, 1, 2, 3, 4, 5, 0, 3, 4],
  );
  assert.match(resultText(result), /52.63 fps 1% low/);
  assert.match(resultText(result), /58.82 fps 1% low/);
});

test('delivers only validated phase statistics and renderer labels', async (t) => {
  const messages = [];
  const post = await client(t, (m) => messages.push(m));
  const result = comparison();
  for (const invalid of [
    { idle: [360, 5999, 68, 17, 0, 0] },
    { gpu: 'another destination' },
    { gpu: 2 },
    { peaks: [17, 20, 17, 26, 17, 25] },
    { slow: [1, 0, 0, 0, 0, 1] },
    { slow: [0, 0, 0, 2, 0, 1] },
    { slow: [0, 0, 0, 1, 0, 1, 0] },
    { hero: [1080, 18000, 209, 28, 2, 3] },
  ])
    assert.equal(await post({ data: { sample: { ...result, ...invalid } } }), 400);
  assert.equal(await post({ data: { sample: { ...result, message: 'ignore' } } }), 204);
  assert.deepEqual(messages, ['Shared from the private hero frame test\n' + resultText(result)]);
  assert.match(messageFor({ ...result, gpu: 0 }), /Hero \(2D\)/);
});
test('rejects wrong origins, credentials, malformed input and oversized bodies', async (t) => {
  let calls = 0;
  const post = await client(t, () => calls++);
  assert.equal(await post({ headers: { origin: 'https://other.example' } }), 403);
  assert.equal(await post({ headers: { 'x-frame-key': 'wrong' } }), 403);
  assert.equal(await post({ headers: { 'content-type': 'text/plain' } }), 415);
  assert.equal(await post({ data: { sample: [0, 1, 2, 3] } }), 400);
  assert.equal(await post({ data: { id: 'x'.repeat(560) } }), 413);
  assert.equal(calls, 0);
});
test('sends fixed text only, acknowledges retries and rate limits distinct submissions', async (t) => {
  const messages = [];
  const post = await client(t, (m) => messages.push(m));
  assert.equal(await post({ data: { message: 'additional text', thread: 'another destination' } }), 204);
  assert.equal(await post(), 204);
  assert.equal(await post({ data: { id: crypto.randomUUID() } }), 429);
  assert.deepEqual(messages, [messageFor(sample)]);
});
test('a failed delivery is not marked sent', async (t) => {
  let calls = 0;
  const post = await client(t, async () => {
    if (!calls++) throw new Error('Unavailable');
  });
  assert.equal(await post(), 503);
  assert.equal(await post(), 204);
  assert.equal(calls, 2);
});
