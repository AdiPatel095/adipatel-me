import type { Field, Render } from './field.js';

// One row of 256 texels per 256 integration steps. A vertex samples the
// current position between two steps, with wraparound at the end of a path.
const scatter = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 tracer;
layout(location=1) in vec4 shape;
uniform highp sampler2D paths;
uniform vec3 offsets, weights;
uniform vec4 camera, pointer;
uniform vec2 resolution, center;
uniform vec3 centers[5];
uniform vec2 turns[5];
uniform float scale, zoom, morph, exposure, highlight, trail, pixelRatio;
uniform int over, primary;
uniform bool trace;
out vec3 light;
out float edge;

vec3 samplePath(int i, int stepIndex) {
  int j = stepIndex & 65535;
  return texelFetch(paths, ivec2(j & 255, (j >> 8) + 256 * i), 0).xyz;
}
vec3 position(int i, float stepIndex) {
  int j = int(stepIndex);
  return mix(samplePath(i, j), samplePath(i, j+1), fract(stepIndex));
}
vec2 project(vec3 p, vec2 jitter) {
  vec2 v = vec2(dot(p.xz, camera.xy), p.y) + jitter;
  return (mat2(camera.zw, -camera.w, camera.z) * v) * (scale * zoom);
}
vec2 displace(vec2 xy, out float field) {
  vec2 d = xy - pointer.xy;
  field = pointer.z / (1.0 + dot(d,d) * pointer.w);
  return xy + field * (d + 0.8 * vec2(d.y, -d.x));
}
void main() {
  vec2 pixel;
  float field;
  gl_PointSize = 2.0;
  edge = 0.0;
  if (trace) {
    // Each instanced strip follows one moving 90-step window of the path.
    int stepIndex = gl_VertexID / 2;
    int start = (gl_InstanceID * 2467 + int(offsets[primary])) & 65535;
    float j = min(65535.0, float(start + stepIndex) + fract(offsets[primary]));
    pixel = displace(center + project(position(primary, j), vec2(0)), field);
    vec2 next = displace(center + project(position(primary, min(j+1.0,65535.0)), vec2(0)), field);
    vec2 dir = next - pixel;
    edge = float(gl_VertexID % 2) * 2.0 - 1.0;
    float width = max(1.0,pixelRatio);
    pixel += edge * width * vec2(-dir.y,dir.x) / max(length(dir),0.00001);
    float power = stepIndex >= 79 ? 0.51 : 0.067;
    light = vec3(0.0,0.0,power * trail * pixelRatio / width);
  } else {
    vec3 p = vec3(0.0);
    for (int i=0; i<3; ++i) {
      if (weights[i] > 0.0002) p += weights[i] * position(i, tracer.x + offsets[i]);
    }
    float depth = p.z * camera.x - p.x * camera.y;
    pixel = center + project(p, tracer.yz);
    int group = int(shape.w);
    if (morph > 0.0001) {
      vec2 r = turns[group];
      vec2 uv = vec2(dot(shape.xz, r), shape.y * 0.925 + 0.38 * (shape.z * r.x - shape.x * r.y));
      pixel += morph * (centers[group].xy - center + uv * centers[group].z);
    }
    pixel = displace(pixel, field);
    float energy = exposure * tracer.w * (1.0 + 0.6 * depth) * (1.0 + 0.9 * field);
    float heat = 0.45 + (p.x * 0.41 - p.y * 0.24 - depth * 0.66) * zoom + 0.34 * field;
    if (over == group) heat += 0.55 * highlight;
    light = vec3(energy, energy * clamp(heat, 0.0, 1.0), 0.0) / 512.0;
  }
  gl_Position = vec4((pixel / resolution * 2.0 - 1.0) * vec2(1,-1), 0, 1);
}`;

const accumulate = `#version 300 es
precision highp float;
in vec3 light;
in float edge;
uniform bool trace;
out vec4 result;
void main() {
  vec2 weight = 1.0 - abs(gl_PointCoord * 2.0 - 1.0);
  result = vec4(light * (trace ? 1.0 - abs(edge) : weight.x * weight.y), 0.0);
}`;

const screen = `#version 300 es
layout(location=0) in vec2 corner;
out vec2 uv;
void main() {
  uv = corner;
  gl_Position = vec4(uv * 2.0 - 1.0, 0, 1);
}`;

const color = `#version 300 es
precision highp float;
uniform highp sampler2D density;
out vec4 result;
void main() {
  vec3 v = texelFetch(density, ivec2(gl_FragCoord.xy), 0).rgb;
  float heat = v.g / max(v.r,0.00001);
  float a = min(v.r,1.0) * 3.584;
  vec3 tone = 1.0 - exp(-a * vec3(a * 0.55, 1.38, 1.22));
  tone *= vec3(0.992, 0.52 + heat * 0.78, 1.22 - heat * 0.56);
  tone.r += v.g * 0.482;
  result = vec4(tone + vec3(4,7,11)/255.0, v.b);
}`;

// The third mip is the same 8x downsample used for the glow in Canvas 2D.
// Keep the trajectory lines in alpha so they are added *after* the glow.
const finish = `#version 300 es
precision highp float;
in vec2 uv;
uniform highp sampler2D image;
uniform vec4 orbit;
uniform float shade;
out vec4 result;
void main() {
  vec4 sampleColor = texelFetch(image,ivec2(gl_FragCoord.xy),0);
  vec3 rgb = sampleColor.rgb + textureLod(image,uv,3.0).rgb * 0.96
      + textureLod(image,(uv - 0.5)/1.016 + 0.5,3.0).rgb * 0.5;
  vec2 local = (gl_FragCoord.xy - orbit.xy) / orbit.zw;
  float t = dot(local * 0.5 + vec2(0.35,0.2), vec2(0.71,0.5)) / 0.7541;
  vec3 line = mix(vec3(34,85,255),vec3(39,110,249),clamp(t/0.41,0.0,1.0));
  line = mix(line,vec3(26,244,211),clamp((t-0.41)/0.33,0.0,1.0));
  line = mix(line,vec3(207,255,113),clamp((t-0.74)/0.26,0.0,1.0));
  rgb += line * (sampleColor.a / 255.0);
  float mask = smoothstep(0.92,1.24,length(local));
  result = vec4(mix(min(rgb,vec3(1)),vec3(4,7,11)/255.0,shade * mask),1.0);
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  function attach(type: number, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(p);
  return p;
}

function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram, names: string) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'WebGL link failed');
  return Object.fromEntries(names.split(' ').map((name) => [name, gl.getUniformLocation(p, name)]));
}

// Allocate only on actual drawing-buffer size changes. The sampler in
// each program uses unit 0, and no passes read pixels back to JavaScript.
function target(gl: WebGL2RenderingContext, mips: boolean, half = false) {
  const texture = gl.createTexture()!;
  const buffer = gl.createFramebuffer()!;
  return {
    texture,
    buffer,
    resize(w: number, h: number) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mips ? 3 : 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        half ? gl.RGBA16F : gl.RGBA8,
        w,
        h,
        0,
        gl.RGBA,
        half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Unsupported render target');
    },
  };
}

export async function webgl(canvas: HTMLCanvasElement): Promise<((data: Field) => Render) | undefined> {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const dots = program(gl, scatter, accumulate),
    resolve = program(gl, screen, color),
    present = program(gl, screen, finish);
  if (parallel) {
    while (
      !gl.isContextLost() &&
      [dots, resolve, present].some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))
    ) {
      await new Promise(requestAnimationFrame);
    }
  }
  if (gl.isContextLost()) return;
  return (data: Field) => {
    const floatTarget =
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    const paths = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, paths);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, 256, 768, 0, gl.RGB, gl.FLOAT, data.orbits);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data.particles, gl.STATIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    }
    // Both fullscreen passes use the same triangle. Keeping attribute zero
    // active avoids emulating a missing vertex stream on desktop OpenGL.
    const triangle = gl.createVertexArray(),
      corners = gl.createBuffer();
    if (!triangle || !corners) throw new Error('Could not allocate the fullscreen triangle');
    gl.bindVertexArray(triangle);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.blendFunc(gl.ONE, gl.ONE);
    const u = uniforms(
      gl,
      dots,
      'resolution center offsets weights centers turns camera pointer scale zoom morph exposure highlight trail pixelRatio over primary trace',
    );
    uniforms(gl, resolve, 'density');
    const final = uniforms(gl, present, 'shade orbit');

    const light = target(gl, false, Boolean(floatTarget)),
      image = target(gl, true);
    let width = 0,
      height = 0;
    return (v) => {
      if (width !== canvas.width || height !== canvas.height) {
        width = canvas.width;
        height = canvas.height;
        light.resize(width, height);
        image.resize(width, height);
        gl.viewport(0, 0, width, height);
      }
      gl.bindTexture(gl.TEXTURE_2D, paths);
      gl.bindFramebuffer(gl.FRAMEBUFFER, light.buffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.useProgram(dots);
      gl.uniform2f(u.resolution, width, height);
      gl.uniform2f(u.center, v.orbit[0], v.orbit[1]);
      gl.uniform3fv(u.offsets, v.offsets);
      gl.uniform3fv(u.weights, v.weights);
      gl.uniform3fv(u.centers, v.centers);
      gl.uniform2fv(u.turns, v.turns);
      gl.uniform4fv(u.camera, v.camera);
      gl.uniform4fv(u.pointer, v.pointer);
      gl.uniform1f(u.scale, v.scale);
      gl.uniform1f(u.zoom, v.zoom);
      gl.uniform1f(u.morph, v.morph);
      gl.uniform1f(u.exposure, v.exposure);
      gl.uniform1f(u.highlight, v.highlight);
      gl.uniform1f(u.trail, v.trail);
      gl.uniform1f(u.pixelRatio, v.pixelRatio);
      gl.uniform1i(u.over, v.over);
      gl.uniform1i(u.primary, v.primary);
      gl.uniform1i(u.trace, 0);
      gl.drawArrays(gl.POINTS, 0, v.count);
      if (v.trail > 0.01) {
        gl.uniform1i(u.trace, 1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 180, 176);
      }
      gl.disable(gl.BLEND);
      gl.bindVertexArray(triangle);
      gl.bindFramebuffer(gl.FRAMEBUFFER, image.buffer);
      gl.bindTexture(gl.TEXTURE_2D, light.texture);
      gl.useProgram(resolve);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, image.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.useProgram(present);
      gl.uniform1f(final.shade, 1 - v.morph);
      gl.uniform4f(final.orbit, v.orbit[0], height - v.orbit[1], v.orbit[2], v.orbit[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    };
  };
}
