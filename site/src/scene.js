// A small WebGL 2 renderer for one thing: rounded tiles with a label, lying on a table. No 3D library.
const TILE = `#version 300 es
layout(location=0) in vec4 corner; layout(location=1) in vec2 level; layout(location=2) in vec3 normal;
layout(location=3) in vec4 at; layout(location=4) in vec4 size; layout(location=5) in vec4 colour; layout(location=6) in vec4 label; layout(location=7) in vec2 print;
uniform mat4 view; out vec3 n; out vec2 uv; out vec4 body; out vec4 rect; out float top;
void main() {
  float r = min(size.w, min(size.x, size.y)), bevel = min(r, size.z) * .45;
  vec2 p = corner.xy * (size.xy - r) + corner.zw * (r - level.y * bevel);
  float z = level.x * size.z - (level.x > 0. && level.y == 0. ? bevel : 0.);
  n = normal; body = colour; rect = label; top = level.y; uv = p / max(print, vec2(1e-4)) + .5;
  gl_Position = view * vec4(at.xy + p, at.z + z, 1.);
}`;
const TILE_COLOUR = `#version 300 es
precision highp float; in vec3 n; in vec2 uv; in vec4 body; in vec4 rect; in float top; uniform sampler2D atlas; out vec4 o;
void main() {
  vec3 N = normalize(n);
  float light = .82 + .215 * max(dot(N, normalize(vec3(-.45, .35, .85))), 0.);
  float ink = 0.;
  if (rect.z > 0. && top > .5 && uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) ink = texture(atlas, rect.xy + vec2(uv.x, 1. - uv.y) * rect.zw).a;
  float bright = dot(body.rgb, vec3(.3, .59, .11));
  vec3 letter = bright > .62 ? vec3(.24, .267, .302) : vec3(1.);
  // A tile that has become part of the page keeps its letter and loses its body.
  // Glass is clearer on top than along its sides.
  float a = max(body.a < .5 ? body.a * (2.6 - 1.6 * N.z) : body.a, ink);
  if (a < .02) discard;
  vec3 c = mix(body.rgb * light, letter, ink);
  o = vec4(c * a, a);
}`;
const SHADOW = `#version 300 es
layout(location=0) in vec2 q; layout(location=3) in vec4 at; layout(location=4) in vec4 size; layout(location=5) in vec4 colour;
uniform mat4 view; out vec2 p; out vec2 h; out float s; out float k;
void main() {
  s = .22 + max(at.z, 0.) * .32; h = size.xy; p = q * (h + s * 2.5); k = colour.a * min(size.x * 4., 1.) / (1. + max(at.z, 0.) * .7);
  gl_Position = view * vec4(at.xy + p + vec2(.1, -.14) * (1. + at.z), at.w, 1.);
}`;
const SHADOW_COLOUR = `#version 300 es
precision highp float; in vec2 p; in vec2 h; in float s; in float k; out vec4 o;
void main() { vec2 d = smoothstep(h + s, h - s, abs(p)); float a = d.x * d.y * .2 * k; o = vec4(vec3(.27, .31, .36) * a, a); }`;

const FLOATS = 20; // at 4, size 4, colour 4, label 4, print 2, two spare
const FOV = 0.42;

/** The tile's shape: an outline with round corners, in three levels, closed on top. */
function shape() {
  const out = [], index = [], STEPS = 5, ring = [];
  for (const [i, [x, y]] of [[1, 1], [-1, 1], [-1, -1], [1, -1]].entries()) for (let s = 0; s <= STEPS; s++) {
    const a = (i + s / STEPS) * Math.PI / 2;
    ring.push([x, y, Math.cos(a), Math.sin(a)]);
  }
  for (const [z, inset] of [[0, 0], [1, 0], [1, 1]]) for (const c of ring) out.push(...c, z, inset, ...(inset ? [0, 0, 1] : [c[2], c[3], 0]));
  const R = ring.length;
  for (let l = 0; l < 2; l++) for (let i = 0; i < R; i++) { const j = (i + 1) % R, a = l * R; index.push(a + i, a + j, a + R + i, a + j, a + R + j, a + R + i); }
  for (let i = 1; i < R - 1; i++) index.push(2 * R, 2 * R + i, 2 * R + i + 1);
  return { points: new Float32Array(out), index: new Uint16Array(index) };
}

function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

/** Where the camera stands, as one matrix. `at` is the point it looks at; the table is the x-y plane. */
function look({ at, turn, lift, far }, aspect) {
  const [ct, st, cl, sl] = [Math.cos(turn), Math.sin(turn), Math.cos(lift), Math.sin(lift)];
  const right = [ct, st, 0], back = [st * cl, -ct * cl, sl], up = [-st * sl, ct * sl, cl];
  const eye = at.map((v, i) => v + back[i] * far), dot = (v) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
  const f = 1 / Math.tan(FOV / 2), near = Math.max(far - 60, 1), end = far + 120, a = (end + near) / (near - end), b = (2 * end * near) / (near - end);
  const rows = [[...right, dot(right)].map((v) => (v * f) / aspect), [...up, dot(up)].map((v) => v * f), [...back, dot(back)].map((v, i) => v * a + (i === 3 ? b : 0)), [...back, dot(back)].map((v) => -v)];
  return Float32Array.from({ length: 16 }, (_, i) => rows[i % 4][i >> 2]);
}

/** The distance at which a box of this width and height fits the picture. */
export function fit(camera, { w, h, tall = 1 }, aspect, room = [0.96, 0.95]) {
  let low = 5, high = 400;
  for (let i = 0; i < 18; i++) {
    const far = (low + high) / 2, m = look({ ...camera, far }, aspect);
    const inside = [-1, 1].every((x) => [-1, 1].every((y) => [0, tall].every((z) => {
      const p = [camera.at[0] + (x * w) / 2, camera.at[1] + (y * h) / 2, z, 1], on = (r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12];
      return on(3) > 0 && Math.abs(on(0) / on(3)) < room[0] && Math.abs(on(1) / on(3)) < room[1];
    })));
    if (inside) high = far; else low = far;
  }
  return high;
}

/** Draws every letter and label once into one picture, which the tiles then share. */
export class Atlas {
  #ctx; #known = new Map(); #x = 0; #y = 0;
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 2048;
    this.#ctx = this.canvas.getContext('2d');
    this.#ctx.textBaseline = 'middle';
  }
  /** Returns the place in the picture, and the width for a height of 1. */
  get(text, font = "500 50px 'Instrument Sans'") {
    const key = font + text, known = this.#known.get(key);
    if (known) return known;
    const c = this.#ctx, H = 80;
    c.font = font;
    const advance = c.measureText(text).width, w = Math.ceil(advance) + 16;
    if (this.#x + w > 2048) { this.#x = 0; this.#y += H; }
    const full = this.#y + H > 2048, out = { rect: full ? [0, 0, 0, 0] : [this.#x / 2048, this.#y / 2048, w / 2048, H / 2048], wide: w / H, advance: advance / H };
    if (!full) c.fillText(text, this.#x + 8, this.#y + H / 2 + 2);
    this.#x += w;
    this.#known.set(key, out);
    return out;
  }
}

/** Opens the canvas. Returns null where WebGL 2 isn't available. */
export function screen(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const { points, index } = shape();
  let tile, shadow, tiles, flats, data, atlas;
  const open = () => {
    tile = program(gl, TILE, TILE_COLOUR);
    shadow = program(gl, SHADOW, SHADOW_COLOUR);
    data = gl.createBuffer();
    const group = (mesh, parts, stride) => {
      const v = gl.createVertexArray();
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      let at = 0;
      for (const [slot, n] of parts) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, gl.FLOAT, false, stride * 4, at * 4); at += n; }
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      for (const [slot, n, from] of [[3, 4, 0], [4, 4, 4], [5, 4, 8], [6, 4, 12], [7, 2, 16]]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, gl.FLOAT, false, FLOATS * 4, from * 4); gl.vertexAttribDivisor(slot, 1); }
      return v;
    };
    tiles = group(points, [[0, 4], [1, 2], [2, 3]], 9);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    flats = group(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), [[0, 2]], 2);
    gl.bindVertexArray(null);
    atlas = gl.createTexture();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  open();
  return {
    open,
    picture(source) {
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    },
    /** `layers` are lists of tiles, drawn in order: the table, what lies on it (with shadows), and glass. */
    draw([table, things, glass], camera) {
      const ratio = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const all = [...table, ...things, ...glass], out = new Float32Array(all.length * FLOATS);
      all.forEach((t, i) => out.set([t.x, t.y, t.z, t.floor ?? 0.02, t.w / 2, t.h / 2, t.deep, t.round, ...t.colour, t.solid, ...t.rect, t.pw, t.ph], i * FLOATS));
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);
      const matrix = look(camera, w / h);
      const some = (group, from, count, flat) => {
        if (!count) return;
        const p = flat ? shadow : tile;
        gl.useProgram(p);
        gl.uniformMatrix4fv(gl.getUniformLocation(p, 'view'), false, matrix);
        gl.bindVertexArray(group);
        gl.bindBuffer(gl.ARRAY_BUFFER, data);
        for (const [slot, n, at] of [[3, 4, 0], [4, 4, 4], [5, 4, 8], [6, 4, 12], [7, 2, 16]]) gl.vertexAttribPointer(slot, n, gl.FLOAT, false, FLOATS * 4, (from * FLOATS + at) * 4);
        if (flat) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); else gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, count);
      };
      gl.enable(gl.DEPTH_TEST);
      some(tiles, 0, table.length);
      gl.depthMask(false);
      some(flats, table.length, things.length, true);
      gl.depthMask(true);
      some(tiles, table.length, things.length);
      gl.depthMask(false);
      some(tiles, table.length + things.length, glass.length);
      gl.bindVertexArray(null);
    },
  };
}
