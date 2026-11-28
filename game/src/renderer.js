// The renderer: one WebGL2 context, four small programs (sky, blocks, debris points, the block outline) and
// no textures at all. Every pixel of the isle is drawn from the mesh the mesher builds, so the game loads no
// image, font or library, and makes no request.

import { perspective, viewFromEye, cameraBasis } from './mat4.js';
import { VERTEX_FLOATS } from './mesh.js';

const SKY_VS = `#version 300 es
in vec2 aQuad;
out vec2 vUV;
void main() {
  vUV = aQuad;
  gl_Position = vec4(aQuad, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uRight, uUp, uForward, uSun;
uniform float uTanHalf, uAspect, uTime;
out vec4 fragColor;

float hash13(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.71, 0.37));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 dir = normalize(uForward + uRight * (vUV.x * uTanHalf * uAspect) + uUp * (vUV.y * uTanHalf));
  float h = dir.y;
  vec3 zenith = vec3(0.075, 0.055, 0.215);
  vec3 mid = vec3(0.34, 0.19, 0.45);
  vec3 horizon = vec3(0.96, 0.56, 0.40);
  vec3 below = vec3(0.12, 0.07, 0.19);

  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.19, h));
  col = mix(col, zenith, smoothstep(0.17, 0.85, h));
  col = mix(col, below, smoothstep(0.0, -0.40, min(h, 0.0)));

  // A low sun: a small disc and a tight warm bloom around it.
  float sd = max(dot(dir, uSun), 0.0);
  col += vec3(1.0, 0.86, 0.62) * pow(sd, 5200.0) * 2.0;
  col += vec3(1.0, 0.66, 0.38) * pow(sd, 160.0) * 0.26;
  col += vec3(1.0, 0.46, 0.30) * pow(sd, 11.0) * 0.07;

  // A few stars, high and faint.
  float star = step(0.99955, hash13(floor(dir * 420.0)));
  col += vec3(0.92, 0.92, 1.0) * star * smoothstep(0.30, 0.75, h) * 0.9;

  fragColor = vec4(col, 1.0);
}`;

const CLOUD_VS = `#version 300 es
in vec2 aQuad;
out vec2 vUV;
void main() {
  vUV = aQuad;
  gl_Position = vec4(aQuad, 0.9998, 1.0);
}`;

// The cloud sea the isle floats over: a plane far below, drawn where the view ray crosses it. It is what makes
// the drop read as a drop, and it costs one noise loop rather than a mesh.
const CLOUD_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uRight, uUp, uForward;
uniform float uTanHalf, uAspect, uTime, uDeckY;
uniform vec3 uCam;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    s += vnoise(p) * a;
    p *= 2.09;
    a *= 0.5;
  }
  return s;
}

void main() {
  vec3 dir = normalize(uForward + uRight * (vUV.x * uTanHalf * uAspect) + uUp * (vUV.y * uTanHalf));
  if (dir.y > -0.002) discard;
  float t = (uDeckY - uCam.y) / dir.y;
  if (t <= 0.0 || t > 6000.0) discard;
  vec3 p = uCam + dir * t;
  float dist = length(p - uCam);
  float n = fbm(p.xz * 0.030 + vec2(uTime * 0.0030, uTime * 0.0012));
  float cover = smoothstep(0.42, 0.80, n);
  float fade = 1.0 - smoothstep(260.0, 1200.0, dist);
  vec3 haze = vec3(0.26, 0.17, 0.38);
  vec3 puff = vec3(0.99, 0.78, 0.74);
  vec3 col = mix(haze, puff, cover * 0.85);
  float alpha = fade * (0.30 + 0.66 * cover);
  fragColor = vec4(col, alpha);
}`;

const BLOCK_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aGlow;
layout(location = 3) in vec2 aUV;
uniform mat4 uProj, uView;
out vec3 vColor;
out float vGlow;
out vec2 vUV;
out vec3 vWorld;
void main() {
  vColor = aColor;
  vGlow = aGlow;
  vUV = aUV;
  vWorld = aPos;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const BLOCK_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vGlow;
in vec2 vUV;
in vec3 vWorld;
uniform vec3 uCam, uFog;
uniform float uNear, uFar, uTime;
out vec4 fragColor;

float hash13(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.13, 0.71, 0.41));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  // A soft bevel toward each face's edge, and a speckle per block: the isle's only "texture".
  vec2 e = min(vUV, 1.0 - vUV);
  float bevel = smoothstep(0.0, 0.055, min(e.x, e.y));
  float grain = hash13(floor(vWorld * 1.0 + 0.5));
  vec3 col = vColor * (0.84 + 0.16 * bevel) * (0.95 + 0.10 * grain);

  float pulse = 0.8 + 0.2 * sin(uTime * 2.0 + vWorld.x * 0.35 + vWorld.z * 0.35);
  col += vColor * vGlow * 0.75 * pulse;

  float d = distance(vWorld, uCam);
  float fog = smoothstep(uNear, uFar, d);
  col = mix(col, uFog, fog * (1.0 - min(vGlow, 0.85)) * 0.95);

  fragColor = vec4(col, 1.0);
}`;

const POINT_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
uniform mat4 uProj, uView;
out vec3 vColor;
void main() {
  vec4 view = uView * vec4(aPos, 1.0);
  gl_Position = uProj * view;
  float d = max(0.6, -view.z);
  gl_PointSize = clamp(aSize * 260.0 / d, 1.0, 48.0);
  vColor = aColor;
}`;

const POINT_FS = `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float a = 1.0 - smoothstep(0.35, 1.0, length(c));
  if (a <= 0.01) discard;
  fragColor = vec4(vColor, a);
}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uProj, uView;
void main() {
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 fragColor;
void main() {
  fragColor = uColor;
}`;

/** The box outline around the block under the crosshair, as 24 line vertices. */
function outlineVerts(x, y, z) {
  const e = 0.002;
  const x0 = x - e;
  const y0 = y - e;
  const z0 = z - e;
  const x1 = x + 1 + e;
  const y1 = y + 1 + e;
  const z1 = z + 1 + e;
  const c = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y0, z1],
    [x0, y0, z1],
    [x0, y1, z0],
    [x1, y1, z0],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const out = new Float32Array(edges.length * 6);
  let k = 0;
  for (const [a, b] of edges) {
    out[k++] = c[a][0];
    out[k++] = c[a][1];
    out[k++] = c[a][2];
    out[k++] = c[b][0];
    out[k++] = c[b][1];
    out[k++] = c[b][2];
  }
  return out;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, powerPreference: 'high-performance' });
    if (gl === null) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;

    this.sky = this.program(SKY_VS, SKY_FS);
    this.clouds = this.program(CLOUD_VS, CLOUD_FS);
    this.blocks = this.program(BLOCK_VS, BLOCK_FS);
    this.points = this.program(POINT_VS, POINT_FS);
    this.lines = this.program(LINE_VS, LINE_FS);

    this.proj = perspective(new Float32Array(16), (70 * Math.PI) / 180, 1, 0.08, 500);
    this.view = new Float32Array(16);

    // The full-screen sky quad, drawn as one triangle pair with no vertex buffer.
    this.skyVAO = gl.createVertexArray();
    gl.bindVertexArray(this.skyVAO);
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // The isle's mesh, rewritten whenever the grid changes.
    this.blockVAO = gl.createVertexArray();
    gl.bindVertexArray(this.blockVAO);
    this.blockVBO = gl.createBuffer();
    this.blockIBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blockVBO);
    const stride = VERTEX_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 28);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blockIBO);
    this.indexCount = 0;

    // Debris.
    this.pointVAO = gl.createVertexArray();
    gl.bindVertexArray(this.pointVAO);
    this.pointVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(3 * 7 * 600), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    this.pointData = new Float32Array(7 * 600);
    this.pointCount = 0;

    // The outline of the block you are pointing at.
    this.lineVAO = gl.createVertexArray();
    gl.bindVertexArray(this.lineVAO);
    this.lineVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(24 * 3), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    this.resize();
  }

  /** Compiles and links one program from its two sources. */
  program(vsSource, fsSource) {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
      }
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`program: ${gl.getProgramInfoLog(prog)}`);
    }
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u: uniforms };
  }

  /** Matches the drawing buffer to the window, at most two device pixels per CSS pixel. */
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.aspect = w / h;
  }

  /** Hands a freshly built mesh to the GPU. */
  uploadMesh(mesh) {
    const gl = this.gl;
    gl.bindVertexArray(this.blockVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.blockVBO);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.blockIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
    this.indexCount = mesh.indices.length;
    gl.bindVertexArray(null);
    this.triangles = mesh.triangles;
  }

  /**
   * Draws one frame: the sky first with no depth, then the isle, the debris over it, and the outline of the
   * block the player is looking at.
   */
  draw(scene) {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.1, 0.07, 0.18, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const cam = scene.camera;
    const basis = cameraBasis(cam.yaw, cam.pitch);
    const tanHalf = Math.tan((70 * Math.PI) / 180 / 2);
    perspective(this.proj, (70 * Math.PI) / 180, this.aspect, 0.08, 500);
    viewFromEye(this.view, cam.x, cam.y, cam.z, cam.yaw, cam.pitch);

    const fog = scene.fog ?? [0.62, 0.42, 0.45];

    // Sky, filling every pixel behind everything.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.sky.prog);
    gl.uniform3fv(this.sky.u.uRight, basis.right);
    gl.uniform3fv(this.sky.u.uUp, basis.up);
    gl.uniform3fv(this.sky.u.uForward, basis.forward);
    gl.uniform3fv(this.sky.u.uSun, scene.sunDir ?? [0.38, 0.22, 0.9]);
    gl.uniform1f(this.sky.u.uTanHalf, tanHalf);
    gl.uniform1f(this.sky.u.uAspect, this.aspect);
    gl.uniform1f(this.sky.u.uTime, scene.time);
    gl.bindVertexArray(this.skyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // The cloud sea underneath.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.clouds.prog);
    gl.uniform3fv(this.clouds.u.uRight, basis.right);
    gl.uniform3fv(this.clouds.u.uUp, basis.up);
    gl.uniform3fv(this.clouds.u.uForward, basis.forward);
    gl.uniform1f(this.clouds.u.uTanHalf, tanHalf);
    gl.uniform1f(this.clouds.u.uAspect, this.aspect);
    gl.uniform1f(this.clouds.u.uTime, scene.time);
    gl.uniform1f(this.clouds.u.uDeckY, scene.deckY ?? -18);
    gl.uniform3f(this.clouds.u.uCam, cam.x, cam.y, cam.z);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);

    // The isle.
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.blocks.prog);
    gl.uniformMatrix4fv(this.blocks.u.uProj, false, this.proj);
    gl.uniformMatrix4fv(this.blocks.u.uView, false, this.view);
    gl.uniform3f(this.blocks.u.uCam, cam.x, cam.y, cam.z);
    gl.uniform3fv(this.blocks.u.uFog, fog);
    gl.uniform1f(this.blocks.u.uNear, 46);
    gl.uniform1f(this.blocks.u.uFar, 190);
    gl.uniform1f(this.blocks.u.uTime, scene.time);
    if (this.indexCount > 0) {
      gl.bindVertexArray(this.blockVAO);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);
    }

    // Debris.
    if (this.pointCount > 0) {
      gl.useProgram(this.points.prog);
      gl.uniformMatrix4fv(this.points.u.uProj, false, this.proj);
      gl.uniformMatrix4fv(this.points.u.uView, false, this.view);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.pointVAO);
      gl.drawArrays(gl.POINTS, 0, this.pointCount);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    // The block under the crosshair.
    if (scene.selection) {
      const verts = outlineVerts(scene.selection.x, scene.selection.y, scene.selection.z);
      gl.useProgram(this.lines.prog);
      gl.uniformMatrix4fv(this.lines.u.uProj, false, this.proj);
      gl.uniformMatrix4fv(this.lines.u.uView, false, this.view);
      gl.uniform4f(this.lines.u.uColor, 1.0, 0.96, 0.88, 0.75);
      gl.bindVertexArray(this.lineVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVBO);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.LINES, 0, 24);
      gl.disable(gl.BLEND);
    }

    gl.bindVertexArray(null);
  }

  /** Uploads the debris the game is currently showing (position, colour and size per point). */
  uploadParticles(list) {
    const gl = this.gl;
    const max = 600;
    const count = Math.min(list.length, max);
    const data = this.pointData;
    for (let i = 0; i < count; i++) {
      const p = list[i];
      const o = i * 7;
      data[o] = p.x;
      data[o + 1] = p.y;
      data[o + 2] = p.z;
      data[o + 3] = p.r;
      data[o + 4] = p.g;
      data[o + 5] = p.b;
      data[o + 6] = p.size;
    }
    this.pointCount = count;
    if (count === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 7));
  }
}
