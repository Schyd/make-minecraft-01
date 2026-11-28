// Everything drawn here is generated in code: no textures, no models, no library.
// World geometry is one indexed mesh per 24 x 56 x 24 chunk, rebuilt when its blocks change. Faces are
// culled against neighbours, shaded per direction and darkened by per-corner ambient occlusion. The sky,
// the cloud sea below the island, the debris points and the placement frame are their own small programs.

import { AIR, BLOCK_COLOR, CHUNK, CHUNKS_X, CHUNKS_Z, HEART, LUMEN, WX, WY, WZ } from './world.js';

const SUN = norm([0.48, 0.18, -0.86]);
const FOG = [0.72, 0.55, 0.58];

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);
}

function lookAt(eye, target) {
  const z = norm([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = norm(cross([0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
    1,
  ]);
}

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], shade: 0.83 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], shade: 0.74 },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], shade: 1.0 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 0.46 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.70 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], shade: 0.62 },
];
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

function blockTint(x, y, z) {
  let h = Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(z + 7, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return 0.92 + (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 0.16;
}

function buildChunkMesh(world, cxo, czo) {
  const verts = [];
  const indices = [];
  const x0 = cxo * CHUNK;
  const z0 = czo * CHUNK;
  const x1 = Math.min(WX, x0 + CHUNK);
  const z1 = Math.min(WZ, z0 + CHUNK);

  for (let y = 0; y < WY; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const tint = blockTint(x, y, z);
        const fuse = world.fused.has(`${x},${y},${z}`) ? 1 : 0;

        for (let f = 0; f < 6; f += 1) {
          const face = FACES[f];
          const [nx, ny, nz] = face.n;
          if (world.isSolid(x + nx, y + ny, z + nz)) continue;
          const [ux, uy, uz] = face.u;
          const [vx, vy, vz] = face.v;
          const ao = [];
          for (let c = 0; c < 4; c += 1) {
            const su = CORNERS[c][0];
            const sv = CORNERS[c][1];
            const s1 = world.isSolid(x + nx + ux * su, y + ny + uy * su, z + nz + uz * su) ? 1 : 0;
            const s2 = world.isSolid(x + nx + vx * sv, y + ny + vy * sv, z + nz + vz * sv) ? 1 : 0;
            const sc = world.isSolid(x + nx + ux * su + vx * sv, y + ny + uy * su + vy * sv, z + nz + uz * su + vz * sv) ? 1 : 0;
            ao.push(s1 && s2 ? 0.5 : 1 - 0.16 * (s1 + s2 + sc));
          }
          const base = verts.length / 8;
          for (let c = 0; c < 4; c += 1) {
            const su = CORNERS[c][0] * 0.5;
            const sv = CORNERS[c][1] * 0.5;
            verts.push(
              x + 0.5 + nx * 0.5 + ux * su + vx * sv,
              y + 0.5 + ny * 0.5 + uy * su + vy * sv,
              z + 0.5 + nz * 0.5 + uz * su + vz * sv,
              id,
              face.shade,
              ao[c],
              fuse,
              tint,
            );
          }
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  return { verts: new Float32Array(verts), indices: new Uint32Array(indices) };
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(gl, vertexSource, fragmentSource) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

const WORLD_VS = `#version 300 es
in vec3 aPos;
in float aBlock;
in float aShade;
in float aAO;
in float aFuse;
in float aTint;
uniform mat4 uVP;
out vec3 vWorld;
out float vBlock;
out float vShade;
out float vAO;
out float vFuse;
out float vSeed;
void main() {
  vWorld = aPos;
  vBlock = aBlock;
  vShade = aShade;
  vAO = aAO;
  vFuse = aFuse;
  vSeed = fract(aTint * 7.31);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in float vBlock;
in float vShade;
in float vAO;
in float vFuse;
in float vSeed;
uniform vec3 uCam;
uniform vec3 uFog;
uniform float uTime;
out vec4 outColor;

vec3 palette(float id) {
  if (id < 1.5) return vec3(0.40, 0.63, 0.38);
  if (id < 2.5) return vec3(0.47, 0.35, 0.29);
  if (id < 3.5) return vec3(0.47, 0.45, 0.57);
  if (id < 4.5) return vec3(0.78, 0.72, 0.38);
  if (id < 5.5) return vec3(0.45, 0.95, 0.90);
  if (id < 6.5) return vec3(0.96, 0.40, 0.80);
  return vec3(1.00, 0.70, 0.32);
}

void main() {
  vec3 base = palette(vBlock);
  float glow = 0.0;
  if (vBlock > 4.5) glow = 0.30 + 0.18 * sin(uTime * 2.2 + vSeed * 25.0);
  if (vBlock > 6.5) glow = 0.75 + 0.35 * sin(uTime * 2.7 + vSeed * 10.0);
  vec3 col = base * vShade * vAO;
  col *= 0.92 + vSeed * 0.16;
  col += base * glow;
  float pulse = 0.5 + 0.5 * sin(uTime * 8.5 + vSeed * 42.0);
  vec3 hot = vec3(1.0, 0.30, 0.06);
  col = mix(col, hot * (0.55 + 1.0 * pulse), vFuse * (0.42 + 0.4 * pulse));
  float d = distance(vWorld, uCam);
  float fog = 1.0 - exp(-max(0.0, d - 20.0) * 0.0065);
  col = mix(col, uFog, clamp(fog, 0.0, 0.8));
  outColor = vec4(col, 1.0);
}`;

const SKY_VS = `#version 300 es
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUV = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec3 uSun;
uniform float uTan;
uniform float uAspect;
uniform float uTime;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 dir = normalize(uFwd + uRight * vUV.x * uTan * uAspect + uUp * vUV.y * uTan);
  float h = dir.y;
  vec3 low = vec3(0.99, 0.68, 0.52);
  vec3 mid = vec3(0.52, 0.31, 0.46);
  vec3 high = vec3(0.09, 0.08, 0.24);
  vec3 col = mix(low, mid, smoothstep(-0.02, 0.30, h));
  col = mix(col, high, smoothstep(0.22, 0.88, h));
  float sun = max(dot(dir, uSun), 0.0);
  col += vec3(1.0, 0.66, 0.36) * pow(sun, 220.0) * 1.6;
  col += vec3(1.0, 0.48, 0.34) * pow(sun, 9.0) * 0.16;
  float band = sin(dir.x * 4.0 + dir.z * 2.6 + uTime * 0.012) * 0.5 + 0.5;
  col += vec3(0.20, 0.10, 0.20) * band * smoothstep(0.05, 0.5, h) * 0.28;
  vec2 cell = floor(dir.xz * 620.0 / max(0.25, dir.y + 0.7));
  float star = step(0.9975, hash21(cell)) * smoothstep(0.18, 0.72, h);
  col += vec3(0.9, 0.86, 1.0) * star * (0.5 + 0.5 * sin(uTime * 1.7 + cell.x));
  outColor = vec4(col, 1.0);
}`;

const CLOUD_VS = `#version 300 es
in vec2 aPos;
uniform mat4 uVP;
uniform vec3 uCam;
out vec2 vWorld;
void main() {
  vec3 p = vec3(aPos.x * 980.0 + uCam.x, -16.0, aPos.y * 980.0 + uCam.z);
  vWorld = p.xz;
  gl_Position = uVP * vec4(p, 1.0);
}`;

const CLOUD_FS = `#version 300 es
precision highp float;
in vec2 vWorld;
uniform vec3 uCam;
uniform vec3 uSun;
uniform float uTime;
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 q = vWorld * 0.011;
  q.x += uTime * 0.006;
  float n = fbm(q + fbm(q * 0.7 + 3.1) * 0.6);
  float bank = smoothstep(0.44, 0.70, n);
  float d = length(vWorld - uCam.xz);
  float fade = 1.0 - smoothstep(210.0, 470.0, d);
  vec3 deep = vec3(0.19, 0.16, 0.31);
  vec3 lit = vec3(0.98, 0.83, 0.79);
  vec3 col = mix(deep, lit, 0.35 + bank * 0.65);
  vec3 toSun = normalize(vec3(uSun.x, 0.45, uSun.z));
  col += vec3(1.0, 0.58, 0.36) * pow(max(dot(normalize(vec3(vWorld.x - uCam.x, 30.0, vWorld.y - uCam.z)), toSun), 0.0), 5.0) * 0.10;
  float a = bank * 0.92 * fade;
  if (a < 0.008) discard;
  outColor = vec4(col, a);
}`;

const POINT_VS = `#version 300 es
in vec3 aPos;
in vec4 aColor;
in float aSize;
uniform mat4 uVP;
uniform vec3 uCam;
out vec4 vColor;
void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
  gl_PointSize = clamp(aSize * 620.0 / max(1.0, distance(aPos, uCam)), 1.0, 46.0);
  vColor = aColor;
}`;

const POINT_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  float a = smoothstep(0.25, 0.0, r);
  outColor = vec4(vColor.rgb * vColor.a * a, a * vColor.a);
}`;

const LINE_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uVP;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() { outColor = uColor; }`;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not available');

  const worldProgram = program(gl, WORLD_VS, WORLD_FS);
  const skyProgram = program(gl, SKY_VS, SKY_FS);
  const cloudProgram = program(gl, CLOUD_VS, CLOUD_FS);
  const pointProgram = program(gl, POINT_VS, POINT_FS);
  const lineProgram = program(gl, LINE_VS, LINE_FS);

  const worldLoc = {
    vp: gl.getUniformLocation(worldProgram, 'uVP'),
    cam: gl.getUniformLocation(worldProgram, 'uCam'),
    fog: gl.getUniformLocation(worldProgram, 'uFog'),
    time: gl.getUniformLocation(worldProgram, 'uTime'),
  };
  const skyLoc = {
    right: gl.getUniformLocation(skyProgram, 'uRight'),
    up: gl.getUniformLocation(skyProgram, 'uUp'),
    fwd: gl.getUniformLocation(skyProgram, 'uFwd'),
    sun: gl.getUniformLocation(skyProgram, 'uSun'),
    tan: gl.getUniformLocation(skyProgram, 'uTan'),
    aspect: gl.getUniformLocation(skyProgram, 'uAspect'),
    time: gl.getUniformLocation(skyProgram, 'uTime'),
  };
  const cloudLoc = {
    vp: gl.getUniformLocation(cloudProgram, 'uVP'),
    cam: gl.getUniformLocation(cloudProgram, 'uCam'),
    sun: gl.getUniformLocation(cloudProgram, 'uSun'),
    time: gl.getUniformLocation(cloudProgram, 'uTime'),
  };
  const pointLoc = {
    vp: gl.getUniformLocation(pointProgram, 'uVP'),
    cam: gl.getUniformLocation(pointProgram, 'uCam'),
  };
  const lineLoc = {
    vp: gl.getUniformLocation(lineProgram, 'uVP'),
    color: gl.getUniformLocation(lineProgram, 'uColor'),
  };

  const emptyVao = gl.createVertexArray();
  const cloudVao = gl.createVertexArray();
  const cloudBuffer = gl.createBuffer();
  gl.bindVertexArray(cloudVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, cloudBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const pointVao = gl.createVertexArray();
  const pointBuffer = gl.createBuffer();
  gl.bindVertexArray(pointVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, 2000 * 8 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);

  const lineVao = gl.createVertexArray();
  const lineBuffer = gl.createBuffer();
  gl.bindVertexArray(lineVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, 24 * 3 * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const chunks = new Map();

  function uploadChunk(key, mesh) {
    let entry = chunks.get(key);
    if (!entry) {
      entry = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer(), count: 0 };
      chunks.set(key, entry);
    }
    gl.bindVertexArray(entry.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 28);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    entry.count = mesh.indices.length;
    gl.bindVertexArray(null);
  }

  function dropChunks() {
    for (const entry of chunks.values()) {
      gl.deleteBuffer(entry.vbo);
      gl.deleteBuffer(entry.ibo);
      gl.deleteVertexArray(entry.vao);
    }
    chunks.clear();
  }

  function syncMeshes(world) {
    const dirty = world.consumeDirty();
    if (dirty === null) {
      dropChunks();
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) {
          uploadChunk(`${cx},${cz}`, buildChunkMesh(world, cx, cz));
        }
      }
      return;
    }
    for (const key of dirty) {
      const [cx, cz] = key.split(',').map(Number);
      uploadChunk(key, buildChunkMesh(world, cx, cz));
    }
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    return canvas.width / Math.max(1, canvas.height);
  }

  function drawHighlight(vp, target, time) {
    if (!target) return;
    const e = 0.004;
    const x0 = target.x - e;
    const y0 = target.y - e;
    const z0 = target.z - e;
    const x1 = target.x + 1 + e;
    const y1 = target.y + 1 + e;
    const z1 = target.z + 1 + e;
    const p = [
      x0, y0, z0, x1, y0, z0, x1, y0, z0, x1, y1, z0, x1, y1, z0, x0, y1, z0, x0, y1, z0, x0, y0, z0,
      x0, y0, z1, x1, y0, z1, x1, y0, z1, x1, y1, z1, x1, y1, z1, x0, y1, z1, x0, y1, z1, x0, y0, z1,
      x0, y0, z0, x0, y0, z1, x1, y0, z0, x1, y0, z1, x1, y1, z0, x1, y1, z1, x0, y1, z0, x0, y1, z1,
    ];
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(p));
    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineLoc.vp, false, vp);
    const pulse = 0.55 + 0.15 * Math.sin(time * 5);
    gl.uniform4f(lineLoc.color, 1.0, 0.86, 0.62, pulse);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, 24);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  function draw(world, camera, time, particles, target) {
    const aspect = resize();
    syncMeshes(world);

    const eye = camera.eye;
    const fwd = camera.target
      ? norm([camera.target[0] - eye[0], camera.target[1] - eye[1], camera.target[2] - eye[2]])
      : norm([-Math.sin(camera.yaw) * Math.cos(camera.pitch), Math.sin(camera.pitch), -Math.cos(camera.yaw) * Math.cos(camera.pitch)]);
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const viewTarget = [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]];
    const view = lookAt(eye, viewTarget);
    const proj = perspective((camera.fov ?? 72) * Math.PI / 180, aspect, 0.08, 620);
    const vp = multiply(proj, view);

    gl.clearColor(0.07, 0.06, 0.15, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky: one full-screen triangle, no depth.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProgram);
    gl.uniform3fv(skyLoc.right, right);
    gl.uniform3fv(skyLoc.up, up);
    gl.uniform3fv(skyLoc.fwd, fwd);
    gl.uniform3fv(skyLoc.sun, SUN);
    gl.uniform1f(skyLoc.tan, Math.tan((camera.fov ?? 72) * Math.PI / 360));
    gl.uniform1f(skyLoc.aspect, aspect);
    gl.uniform1f(skyLoc.time, time);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The cloud sea below the island.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(cloudProgram);
    gl.uniformMatrix4fv(cloudLoc.vp, false, vp);
    gl.uniform3fv(cloudLoc.cam, eye);
    gl.uniform3fv(cloudLoc.sun, SUN);
    gl.uniform1f(cloudLoc.time, time);
    gl.bindVertexArray(cloudVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);

    // Blocks.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(worldProgram);
    gl.uniformMatrix4fv(worldLoc.vp, false, vp);
    gl.uniform3fv(worldLoc.cam, eye);
    gl.uniform3fv(worldLoc.fog, FOG);
    gl.uniform1f(worldLoc.time, time);
    for (const entry of chunks.values()) {
      if (entry.count === 0) continue;
      gl.bindVertexArray(entry.vao);
      gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.CULL_FACE);

    // Debris: additive points with a circular falloff.
    const count = Math.min(particles.length, 2000);
    if (count > 0) {
      const data = new Float32Array(count * 8);
      for (let i = 0; i < count; i += 1) {
        const p = particles[i];
        const life = Math.max(0, p.life / p.maxLife);
        data[i * 8] = p.x;
        data[i * 8 + 1] = p.y;
        data[i * 8 + 2] = p.z;
        data[i * 8 + 3] = p.color[0];
        data[i * 8 + 4] = p.color[1];
        data[i * 8 + 5] = p.color[2];
        data[i * 8 + 6] = life;
        data[i * 8 + 7] = p.size;
      }
      gl.bindVertexArray(pointVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.useProgram(pointProgram);
      gl.uniformMatrix4fv(pointLoc.vp, false, vp);
      gl.uniform3fv(pointLoc.cam, eye);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // The block under the crosshair.
    if (target) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      drawHighlight(vp, target, time);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }

    gl.bindVertexArray(null);
  }

  return { draw };
}

export { BLOCK_COLOR, HEART, LUMEN, WX, WY, WZ };
