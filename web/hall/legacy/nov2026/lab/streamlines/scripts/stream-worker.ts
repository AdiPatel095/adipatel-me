import { solve, type Grid } from './solve.js';

interface Request {
  key: number;
  grid: Grid;
  speed: number;
  limit: number;
}

addEventListener('message', ({ data }: MessageEvent<Request>) => {
  const { u, v } = solve(data.grid, data.speed, data.limit);
  // The grid goes back with the answer so its buffers are not copied twice.
  (postMessage as (message: unknown, transfer: Transferable[]) => void)(
    { key: data.key, grid: data.grid, u, v },
    [u.buffer, v.buffer, data.grid.solid.buffer, data.grid.bodyPsi.buffer],
  );
});
