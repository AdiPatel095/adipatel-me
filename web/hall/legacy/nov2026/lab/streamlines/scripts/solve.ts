/*
 * Ideal (potential) flow on a grid. The free stream falls at `speed`, so its stream function is
 * psi = -speed * x. psi is fixed on the two side walls and on every body, and free on the top and
 * bottom rows. Velocity is the curl of psi, which makes the field divergence-free.
 */
export interface Grid {
  cols: number;
  rows: number;
  cell: number;
  /** 0 for fluid, otherwise an index into `bodyPsi`. */
  solid: Uint16Array;
  bodyPsi: Float32Array;
}

export interface Velocity {
  u: Float32Array;
  v: Float32Array;
}

export function solve({ cols, rows, cell, solid, bodyPsi }: Grid, speed: number, limit: number): Velocity {
  const size = cols * rows;
  const psi = new Float32Array(size);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      psi[index] = solid[index] ? bodyPsi[solid[index]] : -speed * col * cell;
    }
  }

  // Successive over-relaxation of Laplace's equation.
  const omega = 1.86;
  const tolerance = speed * cell * 0.002;
  const last = (rows - 1) * cols;
  for (let pass = 0; pass < 420; pass++) {
    let change = 0;
    for (let row = 1; row < rows - 1; row++) {
      const start = row * cols;
      for (let index = start + 1; index < start + cols - 1; index++) {
        if (solid[index]) continue;
        const delta = 0.25 * (psi[index - 1] + psi[index + 1] + psi[index - cols] + psi[index + cols]) - psi[index];
        psi[index] += omega * delta;
        if (delta > change) change = delta;
        else if (-delta > change) change = -delta;
      }
    }
    for (let col = 1; col < cols - 1; col++) {
      if (!solid[col]) psi[col] = psi[col + cols];
      if (!solid[last + col]) psi[last + col] = psi[last + col - cols];
    }
    if (change < tolerance) break;
  }

  const u = new Float32Array(size);
  const v = new Float32Array(size);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      if (solid[index]) continue;
      const up = row > 0 ? index - cols : index;
      const down = row < rows - 1 ? index + cols : index;
      const left = col > 0 ? index - 1 : index;
      const right = col < cols - 1 ? index + 1 : index;
      let x = (psi[down] - psi[up]) / ((down - up) / cols * cell || cell);
      let y = -(psi[right] - psi[left]) / ((right - left) * cell || cell);
      const magnitude = Math.hypot(x, y);
      if (magnitude > limit) {
        x *= limit / magnitude;
        y *= limit / magnitude;
      }
      u[index] = x;
      v[index] = y;
    }
  }
  return { u, v };
}
