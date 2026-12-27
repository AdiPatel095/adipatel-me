import type { Field, Render } from './field.js';

// Use a packed palette for browsers with no hardware WebGL. The color curve
// depends on intensity and temperature, not screen position or time.
function palette() {
  const rgba = new Uint8ClampedArray(32 * 512 * 4);
  for (let i = 0; i < 512; i++) {
    const a = i * 0.007;
    const red = 253 * (1 - Math.exp(-a * a * 0.55)),
      green = 255 * (1 - Math.exp(-a * 1.38)),
      blue = 255 * (1 - Math.exp(-a * 1.22));
    for (let t = 0; t < 32; t++) {
      const j = (t * 512 + i) * 4,
        tone = t / 31;
      rgba[j] = 4 + red + tone * i * 0.24;
      rgba[j + 1] = 7 + green * (0.52 + tone * 0.78);
      rgba[j + 2] = 11 + blue * (1.22 - tone * 0.56);
      rgba[j + 3] = 255;
    }
  }
  return new Uint32Array(rgba.buffer);
}

export function software(canvas: HTMLCanvasElement, { particles, orbits }: Field): Render | undefined {
  const c = canvas.getContext('2d', { alpha: false });
  if (!c) return;
  const colors = palette();
  const bloom = document.createElement('canvas').getContext('2d', { alpha: false })!;
  let img: ImageData, pixels: Uint32Array, light: Float32Array, heat: Uint16Array;
  return (v) => {
    const w = canvas.width,
      h = canvas.height;
    if (!img || img.width !== w || img.height !== h) {
      img = c.createImageData(w, h);
      pixels = new Uint32Array(img.data.buffer);
      light = new Float32Array(w * h);
      heat = new Uint16Array(w * h);
      bloom.canvas.width = Math.ceil(w / 8);
      bloom.canvas.height = Math.ceil(h / 8);
    }
    const { weights, offsets, centers, turns, scale, zoom, morph, over, highlight, exposure } = v;
    const [ca, sa, ct, st] = v.camera;
    const [px, py, force, halo] = v.pointer;
    const [cx, cy, rx, ry] = v.orbit;
    light.fill(0);
    for (let j = 0; j < v.count * 8; j += 8) {
      let x = 0,
        y = 0,
        z = 0;
      for (let i = 0; i < 3; i++) {
        const weight = weights[i];
        if (weight < 0.0002) continue;
        const step = particles[j] + offsets[i],
          base = i * 65536 * 3;
        const index = step & 65535,
          n = base + index * 3,
          next = index === 65535 ? base : n + 3;
        const b = (step - Math.floor(step)) * weight,
          a = weight - b;
        x += orbits[n] * a + orbits[next] * b;
        y += orbits[n + 1] * a + orbits[next + 1] * b;
        z += orbits[n + 2] * a + orbits[next + 2] * b;
      }
      const depth = z * ca - x * sa;
      const u = (x * ca + z * sa + particles[j + 1]) * scale,
        t = (y + particles[j + 2]) * scale;
      let sx = cx + (u * ct - t * st) * zoom,
        sy = cy + (u * st + t * ct) * zoom;
      const group = particles[j + 7];
      if (morph > 0.0001) {
        const a = particles[j + 4],
          b = particles[j + 5],
          d = particles[j + 6];
        const cos = turns[group * 2],
          sin = turns[group * 2 + 1],
          k = group * 3;
        sx += morph * (centers[k] - cx + centers[k + 2] * (cos * a + sin * d));
        sy += morph * (centers[k + 1] - cy + centers[k + 2] * (b * 0.925 + 0.38 * (cos * d - sin * a)));
      }
      const dx = sx - px,
        dy = sy - py,
        field = force / (1 + (dx * dx + dy * dy) * halo);
      sx += field * (dx + 0.8 * dy);
      sy += field * (dy - 0.8 * dx);
      if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
      const X = sx | 0,
        Y = sy | 0,
        f = X + Y * w,
        a = sx - X,
        b = sy - Y;
      const e = exposure * particles[j + 3] * (1 + 0.6 * depth) * (1 + 0.9 * field);
      light[f] += e * (1 - a) * (1 - b);
      light[f + 1] += e * a * (1 - b);
      light[f + w] += e * (1 - a) * b;
      light[f + w + 1] += e * a * b;
      const tone =
        0.45 +
        (x * 0.41 - y * 0.24 - depth * 0.66) * zoom +
        0.34 * field +
        (over === group ? 0.55 * highlight : 0);
      heat[f] =
        heat[f + 1] =
        heat[f + w] =
        heat[f + w + 1] =
          Math.min(31, Math.max(0, Math.round(tone * 31))) << 9;
    }
    pixels.fill(colors[0]);
    for (let i = 0; i < light.length; i++) {
      if (light[i] >= 1) pixels[i] = colors[heat[i] + Math.min(511, light[i] | 0)];
    }
    c.putImageData(img, 0, 0);
    bloom.drawImage(canvas, 0, 0, bloom.canvas.width, bloom.canvas.height);
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.drawImage(bloom.canvas, 0, 0, w, h);
    c.globalAlpha = 0.46;
    c.drawImage(bloom.canvas, -w * 0.008, -h * 0.008, w * 1.016, h * 1.016);
    if (v.trail > 0.01) {
      const gradient = c.createLinearGradient(cx - rx * 0.7, cy + ry * 0.4, cx + rx * 0.72, cy - ry * 0.6);
      gradient.addColorStop(0, '#2255ff');
      gradient.addColorStop(0.41, '#276ef9');
      gradient.addColorStop(0.74, '#1af4d3');
      gradient.addColorStop(1, '#cfff71');
      c.strokeStyle = gradient;
      const base = v.primary * 65536 * 3;
      for (let pass = 0; pass < 2; pass++) {
        c.beginPath();
        for (let i = 0; i < 88; i++) {
          const offset = (i * 2467 + offsets[v.primary]) & 65535;
          const start = pass ? 78 : 0;
          for (let j = start; j <= (pass ? 89 : 78) && offset + j < 65536; j += pass ? 1 : 2) {
            const n = base + (offset + j) * 3;
            const u = (orbits[n] * ca + orbits[n + 2] * sa) * scale,
              t = orbits[n + 1] * scale;
            const x = cx + (u * ct - t * st) * zoom,
              y = cy + (u * st + t * ct) * zoom;
            const dx = x - px,
              dy = y - py,
              field = force / (1 + (dx * dx + dy * dy) * halo);
            const X = x + field * (dx + 0.8 * dy),
              Y = y + field * (dy - 0.8 * dx);
            if (j === start) c.moveTo(X, Y);
            else c.lineTo(X, Y);
          }
        }
        c.lineWidth = (pass ? 1.25 : 0.7) * v.pixelRatio;
        c.globalAlpha = (pass ? 0.41 : 0.095) * v.trail;
        c.stroke();
      }
    }
    if (morph < 0.99) {
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1 - morph;
      c.translate(cx, cy);
      c.scale(rx, ry);
      const gradient = c.createRadialGradient(0, 0, 0.92, 0, 0, 1.24);
      gradient.addColorStop(0, '#04070b00');
      gradient.addColorStop(1, '#04070b');
      c.fillStyle = gradient;
      c.fillRect(-cx / rx, -cy / ry, w / rx, h / ry);
    }
    c.restore();
  };
}
