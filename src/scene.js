// WebGL 2 picture of a machine. Simulation coordinates: x right, y towards the viewer, z up.
import { D, TRENCH } from './physics.js';

export const PALETTE = {
  start: [1.0, 0.98, 0.94], spine: [0.93, 0.9, 0.85], delay: [0.93, 0.9, 0.85], input: [1.0, 0.72, 0.06],
  railA: [0.98, 0.27, 0.25], railB: [0.13, 0.47, 0.98], main: [1.0, 0.72, 0.06], memory: [0.05, 0.7, 0.5],
  signal: [0.62, 0.38, 0.95], display: [0.12, 0.17, 0.32], displayBack: [1.0, 0.95, 0.82],
};

const COMMON = `
  vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec3 flip(vec3 p) { return p.xzy; }`;

const DOMINO_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal;
  layout(location=2) in vec3 iPos; layout(location=3) in vec4 iQuat; layout(location=4) in vec4 iColor;
  uniform mat4 uView; uniform mat4 uLight;
  out vec3 vNormal, vWorld, vColor, vLocal; out float vGlow;
  ${COMMON}
  void main() {
    vec3 p = turn(iQuat, aPos) + iPos, n = turn(iQuat, aNormal);
    vWorld = flip(p); vNormal = flip(n); vLocal = aPos; vColor = iColor.rgb; vGlow = iColor.a;
    gl_Position = uView * vec4(vWorld, 1.0);
  }`;

const SHADE = `
  uniform vec3 uEye, uSun; uniform highp sampler2DShadow uShadow; uniform mat4 uLight; uniform float uTexel;
  uniform highp sampler2DShadow uSky; uniform mat4 uSkyLight; uniform float uSkyTexel;
  uniform vec3 uFog; uniform vec2 uFogRange;
  const vec2 DISK[12] = vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float sunlight(vec3 p, vec3 n) {
    vec4 q = uLight * vec4(p + n * 0.12, 1.0); vec3 s = q.xyz * 0.5 + 0.5;
    if (any(lessThan(s.xy, vec2(0.002))) || any(greaterThan(s.xy, vec2(0.998))) || s.z > 1.0) return 1.0;
    float a = hash(gl_FragCoord.xy) * 6.283, c = cos(a), d = sin(a), sum = 0.0;
    for (int i = 0; i < 12; i++) { vec2 o = mat2(c, d, -d, c) * DISK[i] * uTexel; sum += texture(uShadow, vec3(s.xy + o, s.z - 0.0006)); }
    return sum / 12.0;
  }
  // The same trick from straight above with a wide blur: how much of the sky a point can see.
  float skylight(vec3 p, vec3 n) {
    vec4 q = uSkyLight * vec4(p + n * 0.25, 1.0); vec3 s = q.xyz * 0.5 + 0.5;
    if (any(lessThan(s.xy, vec2(0.002))) || any(greaterThan(s.xy, vec2(0.998)))) return 1.0;
    float a = hash(gl_FragCoord.yx + 7.0) * 6.283, c = cos(a), d = sin(a), sum = 0.0;
    for (int i = 0; i < 12; i++) { vec2 o = mat2(c, d, -d, c) * DISK[i] * uSkyTexel; sum += texture(uSky, vec3(s.xy + o, s.z - 0.0008)); }
    return sum / 12.0;
  }
  vec3 sky(vec3 d) { // a soft window high on the left, a warm room below
    vec3 c = mix(vec3(0.30, 0.27, 0.27), vec3(0.62, 0.70, 0.86), smoothstep(-0.3, 0.9, d.y));
    float w = smoothstep(0.80, 0.97, dot(d, normalize(vec3(-0.55, 0.75, -0.35))));
    return c + vec3(1.6, 1.5, 1.35) * w;
  }
  vec3 light(vec3 albedo, vec3 p, vec3 n, float gloss, float ao) {
    vec3 v = normalize(uEye - p); float nl = max(dot(n, uSun), 0.0);
    float sun = nl > 0.0 ? sunlight(p, n) : 0.0, open = mix(0.32, 1.0, skylight(p, n)) * ao;
    vec3 ambient = mix(vec3(0.34, 0.30, 0.29), vec3(0.50, 0.57, 0.70), n.y * 0.5 + 0.5);
    vec3 c = albedo * (ambient * open + vec3(1.42, 1.30, 1.10) * nl * sun);
    float f = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    c += sky(reflect(-v, n)) * f * gloss * open;
    vec3 h = normalize(v + uSun);
    c += vec3(1.5, 1.4, 1.2) * pow(max(dot(n, h), 0.0), 90.0) * gloss * sun * 0.55;
    return c;
  }
  vec3 finish(vec3 c, vec3 p) {
    float d = length(p - uEye);
    c = mix(c, uFog, smoothstep(uFogRange.x, uFogRange.y, d));
    c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  }`;

const DOMINO_FS = `#version 300 es
  precision highp float;
  in vec3 vNormal, vWorld, vColor, vLocal; in float vGlow; out vec4 o;
  uniform vec3 uBack;
  ${SHADE}
  void main() {
    vec3 n = normalize(vNormal), albedo = vColor * vColor;
    if (vGlow < -0.5) { // display dominoes are painted on one side
      if (vLocal.x < -${(D.t / 2 - 0.09).toFixed(3)}) albedo = uBack * uBack;
    }
    float ao = mix(0.72, 1.0, smoothstep(-2.4, -0.6, vLocal.z));
    vec3 c = light(albedo, vWorld, n, 0.9, ao) + max(vGlow, 0.0) * vColor;
    o = vec4(finish(c, vWorld), 1.0);
  }`;

const BOARD_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in float aKind;
  uniform mat4 uView; out vec3 vWorld, vNormal, vSim; flat out float vKind;
  void main() { vSim = aPos; vWorld = aPos.xzy; vNormal = aNormal.xzy; vKind = aKind; gl_Position = uView * vec4(vWorld, 1.0); }`;

const BOARD_FS = `#version 300 es
  precision highp float;
  in vec3 vWorld, vNormal, vSim; flat in float vKind; out vec4 o;
  uniform vec3 uTable;
  ${SHADE}
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    vec3 n = normalize(vNormal), albedo; float gloss;
    if (vKind < -0.5) {
      float g = noise(vSim.xy * 3.0) * 0.5 + noise(vSim.xy * 0.06) * 0.5;
      albedo = uTable * (0.85 + 0.3 * g); gloss = 0.12;
    } else {
      float id = hash(vec2(vKind, 3.0));
      float y = vSim.y + vSim.z * 0.6 + id * 90.0, x = vSim.x * 0.045 + id * 40.0;
      float warp = noise(vec2(x * 0.6, y * 0.16)) * 5.0;
      float ring = noise(vec2(x * 0.5, y * 1.1 + warp)), fine = noise(vec2(vSim.x * 0.35 + id * 9.0, y * 11.0));
      vec3 a = vec3(0.70, 0.50, 0.30), b = vec3(0.52, 0.33, 0.175);
      albedo = mix(a, b, smoothstep(0.35, 0.95, ring) * 0.55 + fine * 0.22) * (0.90 + 0.16 * id);
      gloss = 0.32;
    }
    o = vec4(finish(light(albedo, vWorld, n, gloss, 1.0), vWorld), 1.0);
  }`;

const DEPTH_FS = `#version 300 es
  precision mediump float; void main() {}`;

const LABEL_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in float aOn;
  uniform mat4 uView; out vec2 vUv; out vec3 vWorld; flat out float vOn;
  void main() { vUv = aUv; vOn = aOn; vWorld = aPos.xzy; gl_Position = uView * vec4(vWorld, 1.0); }`;
const LABEL_FS = `#version 300 es
  precision highp float;
  in vec2 vUv; in vec3 vWorld; flat in float vOn; uniform sampler2D uAtlas; out vec4 o;
  uniform vec3 uEye;
  void main() {
    float a = texture(uAtlas, vUv).a;
    o = vec4(vec3(0.21, 0.10, 0.04), a * 0.82 * smoothstep(1500.0, 500.0, length(vWorld - uEye)));
  }`;

export function createScene(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const P = { domino: program(DOMINO_VS, DOMINO_FS), board: program(BOARD_VS, BOARD_FS), dominoDepth: program(DOMINO_VS, DEPTH_FS), boardDepth: program(BOARD_VS, DEPTH_FS), label: program(LABEL_VS, LABEL_FS) };

  // ---- domino mesh: a box with bevelled edges
  const mesh = bevelled(D.t / 2, D.w / 2, D.h / 2, 0.09);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const attribute = (loc, size, data, divisor = 0, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(loc, divisor);
    return b;
  };
  attribute(0, 3, mesh.pos); attribute(1, 3, mesh.normal);
  const poseBuffer = gl.createBuffer(), colorBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, poseBuffer);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 28, 12); gl.vertexAttribDivisor(3, 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(4, 1);

  const boardVao = gl.createVertexArray(), boardBuffer = gl.createBuffer();
  gl.bindVertexArray(boardVao); gl.bindBuffer(gl.ARRAY_BUFFER, boardBuffer);
  for (const [loc, size, off] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 28, off); }
  const labelVao = gl.createVertexArray(), labelBuffer = gl.createBuffer();
  gl.bindVertexArray(labelVao); gl.bindBuffer(gl.ARRAY_BUFFER, labelBuffer);
  for (const [loc, size, off] of [[0, 3, 0], [1, 2, 12], [2, 1, 20]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 24, off); }
  const atlas = gl.createTexture();

  const depthTarget = (size) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    return { tex, fb, size };
  };
  const small = Math.min(screen.width, screen.height) < 700;
  const sunMap = depthTarget(small ? 2048 : 4096), skyMap = depthTarget(small ? 1024 : 2048);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let count = 0, pose = new Float32Array(0), color = new Float32Array(0), boardVerts = 0, labelVerts = 0, dirty = true;
  const TABLE = [0.028, 0.052, 0.125], FOG = [0.018, 0.031, 0.075];
  const SUN = normal([-0.5, 0.78, -0.38]);

  function setMachine(m) {
    count = m.stones.length;
    pose = new Float32Array(count * 7); color = new Float32Array(count * 4);
    m.stones.forEach((s, i) => {
      reset(i, s);
      const c = PALETTE[s.role === 'rail' ? (s.of === 'a' ? 'railA' : 'railB') : s.role];
      color.set([...c, s.role === 'display' ? -1 : 0], i * 4);
    });
    const v = [];
    const face = (a, b, c, d, n, k) => { for (const p of [a, b, c, a, c, d]) v.push(...p, ...n, k); };
    m.planks.forEach((p, k) => {
      const { x0, x1, y0, y1 } = p, t = 0, b = -TRENCH, e = 0.12;
      face([x0 + e, y0 + e, t], [x1 - e, y0 + e, t], [x1 - e, y1 - e, t], [x0 + e, y1 - e, t], [0, 0, 1], k);
      const s = Math.SQRT1_2;
      face([x0, y0, t - e], [x1, y0, t - e], [x1 - e, y0 + e, t], [x0 + e, y0 + e, t], [0, -s, s], k);
      face([x0, y1, t - e], [x1, y1, t - e], [x1 - e, y1 - e, t], [x0 + e, y1 - e, t], [0, s, s], k);
      face([x0, y0, t - e], [x0 + e, y0 + e, t], [x0 + e, y1 - e, t], [x0, y1, t - e], [-s, 0, s], k);
      face([x1, y0, t - e], [x1 - e, y0 + e, t], [x1 - e, y1 - e, t], [x1, y1, t - e], [s, 0, s], k);
      face([x0, y0, b], [x1, y0, b], [x1, y0, t - e], [x0, y0, t - e], [0, -1, 0], k);
      face([x0, y1, b], [x1, y1, b], [x1, y1, t - e], [x0, y1, t - e], [0, 1, 0], k);
      face([x0, y0, b], [x0, y1, b], [x0, y1, t - e], [x0, y0, t - e], [-1, 0, 0], k);
      face([x1, y0, b], [x1, y1, b], [x1, y1, t - e], [x1, y0, t - e], [1, 0, 0], k);
    });
    const { x0, x1, y0, y1 } = m.bounds, R = 4000;
    face([x0 - R, y0 - R, -TRENCH], [x1 + R, y0 - R, -TRENCH], [x1 + R, y1 + R, -TRENCH], [x0 - R, y1 + R, -TRENCH], [0, 0, 1], -1);
    boardVerts = v.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, boardBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer); gl.bufferData(gl.ARRAY_BUFFER, color, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, poseBuffer); gl.bufferData(gl.ARRAY_BUFFER, pose, gl.DYNAMIC_DRAW);
    makeLabels(m);
    dirty = true;
  }

  function reset(i, s) { pose.set([s.x, s.y, s.z + D.h / 2, 0, 0, Math.sin(s.a / 2), Math.cos(s.a / 2)], i * 7); dirty = true; }

  /** Numbers burned into the wood: what every input rail stands for, and the answer above every memory column. */
  function makeLabels(m) {
    const items = [];
    for (const q of m.inputs) {
      const lv = m.levels[q.level];
      items.push({ text: `${q.of}  ${1 << q.bit}`, x: m.spineX - 3.4, y: lv.y1 - 3.4, h: 3.6, align: 1 });
      items.push({ text: `${q.of}  0`, x: m.spineX - 3.4, y: lv.y0 - 3.4, h: 3.6, align: 1 });
    }
    for (const c of m.rom.columns) items.push({ text: String(c.value), x: c.x + 2.9, y: m.rom.y0 - 8.4, h: 3.1, align: 0.5 });
    const cv = document.createElement('canvas'), H = 64; cv.width = 2048;
    const ctx = cv.getContext('2d'), font = `600 ${H * 0.78}px Georgia, "Times New Roman", serif`;
    ctx.font = font;
    const cells = new Map(); let px = 0, py = 0;
    for (const it of items) {
      if (cells.has(it.text)) continue;
      const w = Math.ceil(ctx.measureText(it.text).width) + 8;
      if (px + w > cv.width) { px = 0; py += H; }
      cells.set(it.text, { x: px, y: py, w }); px += w;
    }
    cv.height = py + H; ctx.font = font; ctx.textBaseline = 'middle';
    for (const [t, c] of cells) ctx.fillText(t, c.x + 4, c.y + H / 2);
    const v = [];
    for (const it of items) {
      const c = cells.get(it.text), w = (it.h * c.w) / H, x0 = it.x - w * it.align, y0 = it.y - it.h / 2, z = 0.03;
      const u0 = c.x / cv.width, u1 = (c.x + c.w) / cv.width, v0 = c.y / cv.height, v1 = (c.y + H) / cv.height;
      const q = [[x0, y0, u0, v0], [x0 + w, y0, u1, v0], [x0 + w, y0 + it.h, u1, v1], [x0, y0 + it.h, u0, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) v.push(q[k][0], q[k][1], z, q[k][2], q[k][3], 0);
    }
    labelVerts = v.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, labelBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  let camera = null;
  function viewOf(cam, aspect) {
    const { target, yaw, pitch, dist, fov = 0.62 } = cam;
    const cp = Math.cos(pitch), eye = [target[0] + Math.sin(yaw) * cp * dist, target[2] + Math.sin(pitch) * dist, target[1] + Math.cos(yaw) * cp * dist];
    const at = [target[0], target[2], target[1]];
    const V = lookAt(eye, at, [0, 1, 0]), f = aspect < 1 ? 2 * Math.atan(Math.tan(fov / 2) / Math.max(0.55, aspect)) : fov;
    const Pj = perspective(f, aspect, dist * 0.04, dist * 12 + 1500);
    return { eye, at, view: mul(Pj, V), fov: f };
  }

  function draw(cam) {
    const dpr = Math.min(devicePixelRatio || 1, small ? 1.75 : 2), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h || !count) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    camera = { ...viewOf(cam, w / h), w: canvas.clientWidth, h: canvas.clientHeight };
    if (dirty) { gl.bindBuffer(gl.ARRAY_BUFFER, poseBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pose); dirty = false; }

    // The shadow maps cover what the camera looks at; far away nobody misses the detail.
    const cover = Math.min(620, cam.dist * (0.62 + 0.5 * Math.cos(cam.pitch)) * Math.max(1, Math.min(1.7, w / h)));
    const at = [camera.at[0], 0, camera.at[2] - Math.cos(cam.yaw) * cover * 0.12 * Math.cos(cam.pitch)];
    const sun = lightMatrix(at, SUN, cover, sunMap.size), skyM = lightMatrix(at, normal([0.02, 1, 0.01]), cover, skyMap.size);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    for (const [map, M] of [[sunMap, sun], [skyMap, skyM]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.fb); gl.viewport(0, 0, map.size, map.size); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      gl.useProgram(P.dominoDepth.p); gl.uniformMatrix4fv(P.dominoDepth.u.uView, false, M);
      gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
      gl.useProgram(P.boardDepth.p); gl.uniformMatrix4fv(P.boardDepth.u.uView, false, M);
      gl.bindVertexArray(boardVao); gl.drawArrays(gl.TRIANGLES, 0, boardVerts);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    const fogOut = FOG.map((c) => Math.pow((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 1 / 2.2));
    gl.clearColor(...fogOut, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sunMap.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, skyMap.tex);
    for (const q of [P.board, P.domino]) {
      gl.useProgram(q.p);
      gl.uniformMatrix4fv(q.u.uView, false, camera.view); gl.uniformMatrix4fv(q.u.uLight, false, sun); gl.uniformMatrix4fv(q.u.uSkyLight, false, skyM);
      gl.uniform3fv(q.u.uEye, camera.eye); gl.uniform3fv(q.u.uSun, SUN); gl.uniform3fv(q.u.uFog, FOG);
      gl.uniform2f(q.u.uFogRange, cam.dist * 1.7 + 160, cam.dist * 4.2 + 900);
      gl.uniform1i(q.u.uShadow, 0); gl.uniform1i(q.u.uSky, 1);
      gl.uniform1f(q.u.uTexel, 0.22 / cover + 0.7 / sunMap.size); gl.uniform1f(q.u.uSkyTexel, 1.9 / cover);
      if (q === P.board) {
        gl.uniform3fv(q.u.uTable, TABLE);
        gl.bindVertexArray(boardVao); gl.drawArrays(gl.TRIANGLES, 0, boardVerts);
      } else {
        gl.uniform3fv(q.u.uBack, PALETTE.displayBack);
        gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, count);
      }
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(P.label.p); gl.uniformMatrix4fv(P.label.u.uView, false, camera.view); gl.uniform3fv(P.label.u.uEye, camera.eye);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(P.label.u.uAtlas, 2);
    gl.bindVertexArray(labelVao); gl.drawArrays(gl.TRIANGLES, 0, labelVerts);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /** Ray from the eye through a point of the canvas, in simulation coordinates. */
  function ray(px, py) {
    const inv = invert(camera.view), nx = (px / camera.w) * 2 - 1, ny = 1 - (py / camera.h) * 2;
    const p = unproject(inv, nx, ny, 1), e = camera.eye, d = normal([p[0] - e[0], p[1] - e[1], p[2] - e[2]]);
    return { o: [e[0], e[2], e[1]], d: [d[0], d[2], d[1]] };
  }
  return {
    gl, setMachine, reset, draw, ray,
    get pose() { return pose; },
    touch() { dirty = true; },
    setPose(i, src, at) { for (let k = 0; k < 7; k++) pose[i * 7 + k] = src[at + k]; dirty = true; },
    hide(i) { pose[i * 7 + 2] = -9999; dirty = true; },
    glow(i, v) { if (color[i * 4 + 3] < -0.5) return; color[i * 4 + 3] = v; gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, i * 16, color, i * 4, 4); },
    project(x, y, z) { if (!camera) return null; const m = camera.view, v = [x, z, y, 1], r = [0, 1, 3].map((k) => m[k] * v[0] + m[k + 4] * v[1] + m[k + 8] * v[2] + m[k + 12]); return r[2] <= 0 ? null : { x: ((r[0] / r[2]) * 0.5 + 0.5) * camera.w, y: (0.5 - (r[1] / r[2]) * 0.5) * camera.h }; },
  };
}

// ---------------------------------------------------------------- geometry and matrices

function bevelled(x, y, z, b) {
  const pos = [], normalOut = [], h = [x, y, z], i3 = [0, 1, 2];
  const tri = (a, c, d, n) => { for (const p of [a, c, d]) pos.push(...p); for (let k = 0; k < 3; k++) normalOut.push(...n); };
  const corner = (s, axis) => i3.map((k) => s[k] * (h[k] - (k === axis ? 0 : b))); // the corner as seen from one face
  for (const axis of i3) for (const s of [-1, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, n = i3.map((k) => (k === axis ? s : 0));
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => { const g = [0, 0, 0]; g[axis] = s; g[u] = p; g[v] = q; return corner(g, axis); });
    tri(c[0], c[1], c[2], n); tri(c[0], c[2], c[3], n);
  }
  const r = Math.SQRT1_2;
  for (const axis of i3) { // edges run along `axis`
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const p of [-1, 1]) for (const q of [-1, 1]) {
      const g = (t) => { const o = [0, 0, 0]; o[axis] = t; o[u] = p; o[v] = q; return o; }, n = i3.map((k) => (k === u ? p * r : k === v ? q * r : 0));
      const a = corner(g(-1), u), c = corner(g(1), u), d = corner(g(1), v), e = corner(g(-1), v);
      tri(a, c, d, n); tri(a, d, e, n);
    }
  }
  for (const p of [-1, 1]) for (const q of [-1, 1]) for (const t of [-1, 1]) tri(corner([p, q, t], 0), corner([p, q, t], 1), corner([p, q, t], 2), [p, q, t].map((k) => k / Math.sqrt(3)));
  return { pos: new Float32Array(pos), normal: new Float32Array(normalOut), count: pos.length / 3 };
}
function normal(v) { const l = 1 / Math.hypot(...v); return v.map((q) => q * l); }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function lookAt(eye, at, up) {
  const f = normal([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), s = normal(cross(up, f)), u = cross(f, s);
  return new Float32Array([s[0], u[0], f[0], 0, s[1], u[1], f[1], 0, s[2], u[2], f[2], 0, -dot(s, eye), -dot(u, eye), -dot(f, eye), 1]);
}
function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), k = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * k, -1, 0, 0, 2 * far * near * k, 0]);
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
  return o;
}
function lightMatrix(at, dir, size, texels) {
  const up = Math.abs(dir[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0], far = 900;
  const V = lookAt([at[0] + dir[0] * far, at[1] + dir[1] * far, at[2] + dir[2] * far], at, up);
  // Move in whole texels, or the shadows crawl while the camera glides.
  const step = (2 * size) / texels;
  V[12] = Math.round(V[12] / step) * step; V[13] = Math.round(V[13] / step) * step;
  const O = new Float32Array([1 / size, 0, 0, 0, 0, 1 / size, 0, 0, 0, 0, -1 / far, 0, 0, 0, -1, 1]);
  return mul(O, V);
}
function invert(m) {
  const a = Array.from(m), n = 4, inv = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[c * 4 + r]) > Math.abs(a[c * 4 + p])) p = r;
    for (let k = 0; k < n; k++) { [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]]; [inv[k * 4 + c], inv[k * 4 + p]] = [inv[k * 4 + p], inv[k * 4 + c]]; }
    const d = 1 / a[c * 4 + c];
    for (let k = 0; k < n; k++) { a[k * 4 + c] *= d; inv[k * 4 + c] *= d; }
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[c * 4 + r]; for (let k = 0; k < n; k++) { a[k * 4 + r] -= f * a[k * 4 + c]; inv[k * 4 + r] -= f * inv[k * 4 + c]; } }
  }
  return inv;
}
function unproject(inv, x, y, z) {
  const v = [x, y, z, 1], r = [0, 1, 2, 3].map((k) => inv[k] * v[0] + inv[k + 4] * v[1] + inv[k + 8] * v[2] + inv[k + 12] * v[3]);
  return [r[0] / r[3], r[1] / r[3], r[2] / r[3]];
}
