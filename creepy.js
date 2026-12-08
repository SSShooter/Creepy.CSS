/*!
 * Creepy.CSS v2 — companion script
 *
 *   - every checkbox inside .creepy becomes a WebGL blood eye that opens when checked
 *   - every .creepy-box gets a WebGL blood drip hanging from its bottom edge
 *   - jumpscare: an image, or a full-screen eye that snaps open
 *
 * Classic script, no dependencies, no build step. Exposes window.creepy.
 * Without WebGL everything degrades to the pure-CSS fallbacks in creepy.css.
 */
(function (global) {
  'use strict';

  var VERSION = '2.0.0';
  var MAX_DROPS = 16;
  /* the shared WebGL surface: big enough for the largest eye (1280×800) and the widest drip (1600×192) */
  var SURF_W = 1600;
  var SURF_H = 800;

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }
  function now() {
    return performance.now();
  }
  function reducedMotion() {
    return !!(global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function hexToRgb(hex, fallback) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return fallback;
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  /* ------------------------------------------------------------------ *
   * shaders
   * ------------------------------------------------------------------ */

  var VERT = [
    'attribute vec2 aPos;',
    'void main() {',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}',
  ].join('\n');

  var HEAD = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
  ].join('\n');

  var NOISE = [
    'const float TAU = 6.2831853;',
    '',
    'float hash(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    '// value noise that wraps along x with an integer period (no seam in polar space)',
    'float vnoise(vec2 p, float per) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float x0 = mod(i.x, per);',
    '  float x1 = mod(i.x + 1.0, per);',
    '  return mix(',
    '    mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), u.x),',
    '    mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), u.x),',
    '    u.y',
    '  );',
    '}',
    '',
    'float fbm(vec2 p) {',
    '  float s = 0.0;',
    '  float a = 0.5;',
    '  for (int i = 0; i < 4; i++) {',
    '    s += a * vnoise(p, 4096.0);',
    '    p = p * 2.03 + vec2(17.1, 9.7);',
    '    a *= 0.5;',
    '  }',
    '  return s;',
    '}',
    '',
    '// smoothstep that falls from 1 to 0 (the built-in one is undefined when edge0 > edge1)',
    'float inv(float lo, float hi, float x) {',
    '  return 1.0 - smoothstep(lo, hi, x);',
    '}',
  ].join('\n');

  /* The eye. Coordinates: y up, canvas height = 1. */
  var EYE_FRAG = [
    HEAD,
    NOISE,
    '',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform float uOpen;   // 0 shut … 1 open, overshoots past 1',
    'uniform vec2 uGaze;    // -1 … 1',
    'uniform float uPupil;  // pupil radius / iris radius',
    'uniform float uCurse;  // 0 calm … 1 cursed',
    'uniform float uBlink;  // 0 … 1, on top of uOpen',
    'uniform float uSeed;',
    '',
    'void main() {',
    '  float aspect = uRes.x / uRes.y;',
    '  vec2 p = (gl_FragCoord.xy / uRes - 0.5) * vec2(aspect, 1.0);',
    '  p.y += 0.03; // sit a little low: room for the lashes',
    '  float aa = 1.5 / uRes.y;',
    '  float px = 1.0 / uRes.y; // one device pixel, in the same units as p',
    '  float tiny = clamp(1.0 - uRes.y / 220.0, 0.0, 1.0); // 1 on a checkbox-sized eye, 0 on a big one',
    '',
    '  // ---- lids ----',
    '  float W = 0.45 * aspect;',
    '  float xn = clamp(p.x / W, -1.0, 1.0);',
    '  float open = clamp(uOpen, 0.0, 1.3) * (1.0 - uBlink);',
    '  float archL = max(1.0 - xn * xn, 0.0);',
    '  float xu = xn + 0.09 * open * archL; // the upper lid peaks towards the nose',
    '  float archU = max(1.0 - xu * xu, 0.0);',
    '  float rest = -0.1 * archL;          // where the lids meet when shut',
    '  float up = mix(rest, 0.36 * pow(archU, 0.7), open);',
    '  float lo = mix(rest, -0.27 * pow(archL, 0.95), open);',
    '  float dUp = up - p.y;',
    '  float dLo = p.y - lo;',
    '  float dEye = min(min(dUp, dLo), (1.0 - abs(p.x) / W) * W);',
    '  float mEye = smoothstep(-aa, aa, dEye) * clamp(open * 30.0, 0.0, 1.0);',
    '  float shut = 1.0 - clamp(open, 0.0, 1.0);',
    '',
    '  // ---- eyeball ----',
    '  vec2 c = uGaze * vec2(0.17, 0.075);',
    '  c += (vec2(hash(vec2(floor(uTime * 23.0), uSeed)), hash(vec2(uSeed, floor(uTime * 23.0)))) - 0.5)',
    '       * 0.006 * uCurse; // it never holds completely still',
    '  vec2 q = p - c;',
    '  float r = length(q);',
    '  float ang = atan(q.y, q.x + 1e-5);',
    '  float Ri = 0.28;',
    '  float rn = r / Ri;',
    '',
    '  // sclera: pale, pinker towards the corners, with veins',
    '  vec3 sclera = mix(vec3(0.96, 0.94, 0.92), vec3(0.87, 0.58, 0.56),',
    '                    smoothstep(0.5, 1.05, length(p / vec2(W, 0.45))));',
    '  vec2 vp = p * 6.0 + uSeed;',
    '  vec2 warp = vec2(fbm(vp * 0.9 + 3.1), fbm(vp * 0.9 + 11.7)) - 0.5;',
    '  float v1 = inv(0.0, 0.05, abs(fbm(vp + warp * 2.2) - 0.5));',
    '  float v2 = inv(0.0, 0.035, abs(fbm(vp * 2.3 + warp * 3.0) - 0.5));',
    '  float veins = clamp(v1 * 0.9 + v2 * 0.55, 0.0, 1.0) * smoothstep(0.95, 1.55, rn)',
    '              * (0.3 + 0.7 * uCurse);',
    '  sclera = mix(sclera, vec3(0.7, 0.04, 0.07), veins);',
    '  float car = inv(0.03, 0.17, length((p - vec2(-W * 0.9, -0.02)) * vec2(1.0, 1.7)));',
    '  sclera = mix(sclera, vec3(0.78, 0.3, 0.3), car * 0.8);',
    '',
    '  // iris: radial fibres, crypts, a ragged collarette, a dark limbal ring',
    '  float f1 = vnoise(vec2(ang / TAU * 56.0, rn * 3.0 + uSeed * 7.0), 56.0);',
    '  float f2 = vnoise(vec2(ang / TAU * 120.0, rn * 8.0 + uSeed * 3.0), 120.0);',
    '  float fib = f1 * 0.62 + f2 * 0.38;',
    '  float crypt = smoothstep(0.6, 0.74, vnoise(vec2(ang / TAU * 15.0, rn * 2.6 + 4.0), 15.0))',
    '              * smoothstep(0.28, 0.5, rn) * inv(0.72, 1.0, rn);',
    '  vec3 iris = mix(vec3(1.0, 0.45, 0.16), vec3(0.92, 0.04, 0.06), smoothstep(0.24, 0.46, rn));',
    '  iris = mix(iris, vec3(0.42, 0.0, 0.04), smoothstep(0.62, 0.98, rn));',
    '  iris *= 0.55 + fib;',
    '  iris += vec3(1.0, 0.22, 0.08) * pow(fib, 5.0) * 0.6;',
    '  iris *= 1.0 - 0.55 * crypt;',
    '  float ring = 0.34 + 0.035 * sin(ang * 13.0 + f1 * 5.0);',
    '  iris += vec3(1.0, 0.5, 0.2) * inv(0.0, 0.045, abs(rn - ring)) * 0.35;',
    '  iris = mix(iris, vec3(0.04, 0.0, 0.01), smoothstep(0.84, 1.0, rn) * 0.9);',
    '  float mIris = 1.0 - smoothstep(1.0 - aa / Ri, 1.0 + aa / Ri, rn);',
    '',
    '  // pupil',
    '  float pr = uPupil * (1.0 + 0.05 * sin(uTime * 2.3 + uSeed) * uCurse);',
    '  float mPupil = 1.0 - smoothstep(pr - aa / Ri, pr + aa / Ri, rn);',
    '',
    '  vec3 ball = mix(sclera, iris, mIris);',
    '  ball = mix(ball, vec3(0.012, 0.0, 0.0), mPupil);',
    '  ball += vec3(0.3, 0.0, 0.0) * mPupil * clamp(1.0 - rn / max(pr, 0.001), 0.0, 1.0) * 0.22 * uCurse;',
    '',
    '  // lit as a sphere, with the iris glowing through the sclera',
    '  vec2 sp = p / 0.92;',
    '  vec3 n = vec3(sp, sqrt(max(0.0, 1.0 - dot(sp, sp))));',
    '  float diff = clamp(dot(n, normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);',
    '  ball *= mix(0.42, 1.0, diff);',
    '  ball += vec3(0.55, 0.02, 0.03) * exp(-max(rn - 1.0, 0.0) * 2.6) * (1.0 - mIris) * (0.25 + 0.75 * uCurse);',
    '  // the cornea catches the light',
    '  float hl = inv(0.035, 0.085, length((p - vec2(-0.13, 0.15)) * vec2(1.0, 1.35)));',
    '  float hl2 = inv(0.012, 0.035, length(p - vec2(0.16, -0.13)));',
    '  ball += vec3(1.0) * (hl * 0.95 + hl2 * 0.45);',
    '  // shadow of the upper lid, wet line on the lower one',
    '  ball *= mix(0.3, 1.0, smoothstep(0.0, 0.2, dUp));',
    '  ball += vec3(0.9, 0.75, 0.75) * inv(0.0, 0.022, dLo) * smoothstep(0.0, 0.006, dLo) * 0.35;',
    '',
    '  // ---- skin, lashes ----',
    '  // shut, the lid is flatter and dimmer: the seam has to read as a line, not as a ball',
    '  vec2 e = p / vec2(0.485 * aspect, mix(0.47, 0.4, shut));',
    '  float rr = dot(e, e);',
    '  float bulge = sqrt(max(0.0, 1.0 - rr));',
    '  float skinA = (1.0 - smoothstep(0.3, 1.0, rr)) * mix(0.8, 0.7, shut);',
    '  vec3 skin = mix(vec3(0.05, 0.02, 0.03), vec3(0.19, 0.065, 0.075), bulge);',
    '  skin *= mix(1.0, 0.85, shut);',
    '  float crease = inv(0.0, 0.016, abs(p.y - (up + 0.06 + 0.07 * open)))',
    '               * smoothstep(0.0, 0.25, archL) * (1.0 - mEye);',
    '  skin = mix(skin, vec3(0.02, 0.0, 0.01), crease * 0.7);',
    '',
    '  // fewer, thicker lashes on small canvases so each one stays a readable stroke',
    '  float openC = clamp(open, 0.0, 1.0);',
    '  float cells = clamp(floor(W / (4.0 * px)), 6.0, 30.0);',
    '  float wBase = clamp(0.9 * px / (W / cells), 0.15, 0.34);',
    '  float inX = step(abs(xn), 0.985);',
    '  float lean = smoothstep(-0.4, 0.4, xn);',
    '  float tU = -dUp;',
    '  float sU = (p.x + tU * (0.45 + 1.6 * tU) * lean) / W * cells + 100.0;',
    '  float lenU = (0.04 + 0.07 * hash(vec2(floor(sU), uSeed))) * (0.35 + 0.65 * abs(xn));',
    '  float wU = max(wBase * (1.0 - clamp(tU / lenU, 0.0, 1.0)), 0.002);',
    '  float lashU = inv(wU * 0.35, wU, abs(fract(sU) - 0.5)) * step(0.0, tU) * step(tU, lenU) * inX',
    '              * smoothstep(0.03, 0.3, open); // folded away while the eye is shut',
    '  float tL = dLo;',
    '  float sL = (p.x - tL * (0.35 + 1.2 * tL) * lean) / W * cells * 0.8 + 100.0;',
    '  float lenL = (0.016 + 0.03 * hash(vec2(floor(sL), uSeed + 5.0))) * (0.4 + 0.6 * abs(xn))',
    '             * mix(1.8, 1.0, openC) * mix(1.0, 2.0, tiny); // they hang down once the lids close',
    '  float wL = max(wBase * (1.0 - clamp(tL / lenL, 0.0, 1.0)), 0.002);',
    '  float lashL = inv(wL * 0.35, wL, abs(fract(sL) - 0.5)) * step(0.0, tL) * step(tL, lenL) * inX;',
    '  float lashA = max(lashU * 0.6, lashL * mix(0.5, 0.35, openC));',
    '  float lashLine = inv(0.004, 0.026, abs(dUp)) * inX * (1.0 - mEye);',
    '',
    '  // ---- compose (premultiplied alpha) ----',
    '  vec3 col = mix(skin, ball, mEye);',
    '  float a = max(mEye, skinA);',
    '  col = mix(col, vec3(0.03, 0.0, 0.01), lashLine);',
    '  col = mix(col, vec3(0.62, 0.46, 0.46), lashA);',
    '  a = max(a, lashA);',
    '  vec3 pm = col * a;',
    '  // the open eye lights the lids around it',
    '  float halo = exp(-max(dEye, 0.0) * 12.0) * (1.0 - smoothstep(0.45, 1.0, rr)) * (1.0 - mEye)',
    '              * clamp(open, 0.0, 1.0) * (0.3 + 0.5 * uCurse);',
    '  pm += vec3(0.75, 0.03, 0.06) * halo * 0.4;',
    '  a = max(a, halo * 0.45);',
    '  // something is still looking out through the sealed slit',
    '  float dy = abs(p.y - rest);',
    '  float fall = 1.0 / max(0.036, (1.3 + 1.2 * tiny) * px);',
    '  float pulse = 0.7 + 0.25 * sin(uTime * 1.7 + uSeed * 6.0);',
    '  float slit = exp(-dy * fall) * inv(0.45, 0.98, abs(xn)) * shut;',
    '  float core = exp(-dy * fall * 2.6) * inv(0.15, 0.75, abs(xn)) * shut;',
    '  pm += vec3(0.75, 0.03, 0.06) * slit * pulse * (0.9 + 0.5 * tiny);',
    '  pm += vec3(1.0, 0.42, 0.34) * core * pulse * (0.45 + 0.35 * tiny);',
    '  a = max(a, max(slit, core) * 0.9);',
    '  gl_FragColor = vec4(pm, a);',
    '}',
  ].join('\n');

  /* Blood running off the bottom edge of a box. Coordinates: css px, y down. */
  var DRIP_FRAG = [
    HEAD,
    '',
    'uniform vec2 uRes;',
    'uniform float uDpr;',
    'uniform float uSeed;',
    'uniform float uBase;',
    'uniform float uGoo;',
    'uniform vec3 uBlood;',
    'uniform vec3 uDark;',
    'uniform int uCount;',
    'uniform vec4 uDrops[' + MAX_DROPS + ']; // x, y0, y1, r0',
    'uniform float uRad[' + MAX_DROPS + '];  // r1',
    '',
    'float smin(float a, float b, float k) {',
    '  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
    '  return mix(b, a, h) - k * h * (1.0 - h);',
    '}',
    '',
    '// a drip: a vertical capsule from y0 to y1 whose radius swells from r0 to r1',
    'float sdDrip(vec2 p, vec4 d, float r1) {',
    '  float len = max(d.z - d.y, 0.001);',
    '  float t = clamp((p.y - d.y) / len, 0.0, 1.0);',
    '  return length(p - vec2(d.x, d.y + t * len)) - mix(d.w, r1, t * t);',
    '}',
    '',
    'float field(vec2 p) {',
    '  float film = 2.2 * sin(p.x * 0.019 + uSeed) + 1.4 * sin(p.x * 0.047 + uSeed * 1.7);',
    '  float d = p.y - (uBase + film);',
    '  for (int i = 0; i < ' + MAX_DROPS + '; i++) {',
    '    if (i >= uCount) break;',
    '    d = smin(d, sdDrip(p, uDrops[i], uRad[i]), uGoo);',
    '  }',
    '  return d;',
    '}',
    '',
    'void main() {',
    '  vec2 p = gl_FragCoord.xy / uDpr;',
    '  p.y = uRes.y - p.y;',
    '  float d = field(p);',
    '  float e = 0.75;',
    '  vec2 g = vec2(field(p + vec2(e, 0.0)) - d, field(p + vec2(0.0, e)) - d) / e;',
    '  float a = 1.0 - smoothstep(-0.75, 0.75, d);',
    '  vec3 col = mix(uDark, uBlood, clamp(-d / 6.0, 0.0, 1.0));',
    '  // wet highlight on the side facing the light',
    '  float lit = clamp(-g.x, 0.0, 1.0) * (1.0 - smoothstep(-1.0, 0.0, d)) * smoothstep(-6.5, -1.5, d);',
    '  col += vec3(1.0, 0.6, 0.55) * lit * 0.5;',
    '  // a darker meniscus at the very edge',
    '  col = mix(col, uDark * 0.6, smoothstep(-1.6, 0.0, d) * 0.55);',
    '  gl_FragColor = vec4(col * a, a);',
    '}',
  ].join('\n');

  /* ------------------------------------------------------------------ *
   * one shared WebGL surface; every eye and drip blits from it
   * ------------------------------------------------------------------ */

  function createRenderer() {
    var canvas = document.createElement('canvas');
    // one fixed size for everything: resizing a WebGL canvas reallocates its buffer, and a
    // drawImage straight after a resize can pick up the previous frame instead of the new one
    canvas.width = SURF_W;
    canvas.height = SURF_H;
    var opts = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    };
    var gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) return null;

    var programs = {};
    var buffer = null;
    var lost = false;

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('creepy: shader compile failed — ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    }

    function setup() {
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      programs = {};
    }

    function program(name, frag) {
      var p = programs[name];
      if (p) return p;
      var prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error('creepy: program link failed — ' + gl.getProgramInfoLog(prog));
      }
      p = programs[name] = { prog: prog, aPos: gl.getAttribLocation(prog, 'aPos'), uniforms: {} };
      return p;
    }

    function uniform(p, name) {
      var loc = p.uniforms[name];
      if (loc === undefined) loc = p.uniforms[name] = gl.getUniformLocation(p.prog, name);
      return loc;
    }

    function draw(name, frag, w, h, set) {
      if (lost) return false;
      w = Math.min(w, SURF_W);
      h = Math.min(h, SURF_H);
      var p = program(name, frag);
      gl.viewport(0, 0, w, h);
      gl.useProgram(p.prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(p.aPos);
      gl.vertexAttribPointer(p.aPos, 2, gl.FLOAT, false, 0, 0);
      set(p, uniform);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }

    /* copy what was just drawn (the bottom-left w×h block, in GL space) onto a 2D canvas */
    function blit(ctx, w, h, dw, dh) {
      w = Math.min(w, SURF_W);
      h = Math.min(h, SURF_H);
      // resizing a 2D canvas resets its context, so this cannot be set once at construction:
      // each frame replaces the last, never stacks on it
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(canvas, 0, SURF_H - h, w, h, 0, 0, dw, dh);
    }

    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      lost = true;
    });
    canvas.addEventListener('webglcontextrestored', function () {
      lost = false;
      setup();
      wake();
    });

    setup();
    return { canvas: canvas, gl: gl, draw: draw, blit: blit, get lost() { return lost; } };
  }

  /* ------------------------------------------------------------------ *
   * shared state + the frame loop
   * ------------------------------------------------------------------ */

  var renderer = null;
  var eyes = [];
  var drips = [];
  var roots = [];
  var seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var state = { curse: 0.35 };
  var pointer = { x: 0, y: 0, t: -1e9 };
  var raf = 0;
  var timer = 0;
  var last = 0;
  var lastDrip = 0;

  function wake() {
    if (raf) return;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    last = now();
    raf = requestAnimationFrame(frame);
  }

  function frame(t) {
    raf = 0;
    var dt = clamp((t - last) / 1000, 0.001, 0.25);
    last = t;
    var next = Infinity;
    var i;

    for (i = 0; i < eyes.length; i++) {
      if (!eyes[i].visible) continue;
      var n = eyes[i].update(dt, t);
      if (eyes[i].frames > 0) eyes[i].render(t);
      if (n < next) next = n;
    }

    if (drips.length && t - lastDrip >= 30) {
      lastDrip = t;
      for (i = 0; i < drips.length; i++) {
        if (!drips[i].visible) continue;
        drips[i].update(dt, t);
        drips[i].render();
      }
    }
    if (drips.length) next = 0;

    if (next <= 0) {
      raf = requestAnimationFrame(frame);
    } else if (next < 1e8) {
      timer = setTimeout(function () {
        timer = 0;
        raf = requestAnimationFrame(frame);
      }, Math.max(0, next - 16));
    }
  }

  function spring(s, x, v, target, k, c, dt) {
    var steps = Math.max(1, Math.ceil(dt / 0.008));
    var h = dt / steps;
    for (var i = 0; i < steps; i++) {
      s[v] += (k * (target - s[x]) - c * s[v]) * h;
      s[x] += s[v] * h;
    }
  }
  function moving(s, x, v, target, eps) {
    return Math.abs(target - s[x]) > eps || Math.abs(s[v]) > eps * 12;
  }

  function observe(el, obj) {
    if (!global.IntersectionObserver) return;
    var io = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          obj.visible = entries[i].isIntersecting;
        }
        wake();
      },
      { rootMargin: '80px' }
    );
    io.observe(el);
    obj.observer = io;
  }

  function onResize(el, fn) {
    if (global.ResizeObserver) {
      var ro = new ResizeObserver(fn);
      ro.observe(el);
      return ro;
    }
    global.addEventListener('resize', fn);
    return null;
  }

  /* ------------------------------------------------------------------ *
   * the eye
   * ------------------------------------------------------------------ */

  function Eye(opts) {
    this.input = opts.input || null;
    this.label = opts.label || null;
    this.canvas = opts.canvas || document.createElement('canvas');
    this.canvas.className = 'creepy-eye';
    this.canvas.setAttribute('aria-hidden', 'true');
    if (this.label) {
      this.label.insertBefore(this.canvas, this.label.firstChild);
      this.label.classList.add('creepy-eye-host');
    }
    this.ctx = this.canvas.getContext('2d');
    this.seed = Math.random() * 100;
    this.s = { open: 0, openV: 0, pupil: 0.2, pupilV: 0, gx: 0, gxV: 0, gy: 0, gyV: 0 };
    this.checked = false;
    this.force = opts.open ? true : null;
    this.gxT = 0;
    this.gyT = 0;
    this.hover = false;
    this.blink = 0;
    this.blinkStart = -1;
    this.nextBlink = 0;
    this.nextSaccade = 0;
    this.frames = 4;
    this.visible = true;
    this.manualGaze = null;
    this.curse = opts.curse;

    var self = this;
    if (this.input) {
      this.input.addEventListener('change', wake);
    }
    if (this.label) {
      this.label.addEventListener('pointerenter', function () {
        self.hover = true;
        wake();
      });
      this.label.addEventListener('pointerleave', function () {
        self.hover = false;
        wake();
      });
    }
    observe(this.canvas, this);
    onResize(this.canvas, function () {
      self.frames = 4;
      wake();
    });
  }

  Eye.prototype.isOpen = function () {
    if (this.force !== null) return this.force;
    return !!(this.input && this.input.checked);
  };

  /* returns the number of ms until this eye wants another frame */
  Eye.prototype.update = function (dt, t) {
    var s = this.s;
    var open = this.isOpen();
    var calm = reducedMotion();

    if (open !== this.checked) {
      this.checked = open;
      this.frames = 4;
      if (open) {
        s.pupil = 0.05; // a pinpoint, then it adjusts
        this.nextBlink = t + rand(2200, 6000);
      } else {
        this.blinkStart = -1;
        this.blink = 0;
      }
    }

    var k = calm ? 140 : open ? 240 : 320;
    var c = calm ? 24 : open ? 13 : 34;
    spring(s, 'open', 'openV', open ? 1 : 0, k, c, dt);
    var busy = moving(s, 'open', 'openV', open ? 1 : 0, 0.002);

    if (open) {
      if (this.manualGaze) {
        this.gxT = this.manualGaze[0];
        this.gyT = this.manualGaze[1];
      } else if (t - pointer.t < 2500) {
        var rect = this.canvas.getBoundingClientRect();
        var reach = Math.max(rect.width * 2.5, 120);
        var gx = (pointer.x - (rect.left + rect.width / 2)) / reach;
        var gy = -(pointer.y - (rect.top + rect.height / 2)) / reach;
        var m = Math.hypot(gx, gy);
        if (m > 1) {
          gx /= m;
          gy /= m;
        }
        this.gxT = gx;
        this.gyT = gy;
        this.nextSaccade = t + rand(1200, 3500);
      } else if (!calm && t > this.nextSaccade) {
        this.gxT = rand(-0.7, 0.7);
        this.gyT = rand(-0.5, 0.5);
        this.nextSaccade = t + rand(900, 3800);
        this.frames = 3;
      }
    } else {
      this.gxT = 0;
      this.gyT = 0;
    }
    spring(s, 'gx', 'gxV', this.gxT, 180, 22, dt);
    spring(s, 'gy', 'gyV', this.gyT, 180, 22, dt);
    busy = moving(s, 'gx', 'gxV', this.gxT, 0.004) || moving(s, 'gy', 'gyV', this.gyT, 0.004) || busy;

    var base = lerp(0.36, 0.17, this.curse === undefined ? state.curse : this.curse) * (this.hover ? 1.3 : 1);
    spring(s, 'pupil', 'pupilV', open ? base : 0.2, 34, 9, dt);
    busy = moving(s, 'pupil', 'pupilV', open ? base : 0.2, 0.003) || busy;

    if (open && !calm && s.open > 0.9 && this.blinkStart < 0 && t > this.nextBlink) {
      this.blinkStart = t;
      this.nextBlink = t + rand(3000, 9000);
    }
    if (this.blinkStart >= 0) {
      var u = (t - this.blinkStart) / 170;
      if (u >= 1) {
        this.blinkStart = -1;
        this.blink = 0;
      } else {
        this.blink = Math.sin(Math.PI * u);
        busy = true;
      }
    }

    if (busy) this.frames = 3;
    if (busy || this.frames > 0) return 0;
    if (!open) {
      this.frames = 1; // the sealed slit keeps breathing, so it has to be drawn again
      return 200;
    }
    var next = this.nextBlink;
    if (!calm) next = Math.min(next, this.nextSaccade);
    if (t - pointer.t < 2500) next = Math.min(next, pointer.t + 2500);
    return Math.max(0, next - t);
  };

  Eye.prototype.render = function (t) {
    if (this.frames > 0) this.frames--;
    var cv = this.canvas;
    var cssW = cv.clientWidth;
    if (!cssW || !renderer || renderer.lost) return;
    var cssH = cv.clientHeight || cssW * 0.625;
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var dw = Math.round(cssW * dpr);
    var dh = Math.round(cssH * dpr);
    if (cv.width !== dw || cv.height !== dh) {
      cv.width = dw;
      cv.height = dh;
    }
    // small eyes are drawn at twice their size and scaled down: cleaner lashes and veins
    var w = clamp(Math.round(cssW * dpr * (cssW < 160 ? 2 : 1)), 48, 1280);
    var h = Math.max(2, Math.round((w * cssH) / cssW));
    if (h > SURF_H) {
      // taller than the shared surface: shrink it instead of squashing the eye
      w = Math.max(2, Math.round((w * SURF_H) / h));
      h = SURF_H;
    }
    var s = this.s;
    var curse = this.curse === undefined ? state.curse : this.curse;
    var ok = renderer.draw('eye', EYE_FRAG, w, h, function (p, u) {
      var gl = renderer.gl;
      gl.uniform2f(u(p, 'uRes'), w, h);
      gl.uniform1f(u(p, 'uTime'), t / 1000);
      gl.uniform1f(u(p, 'uOpen'), s.open);
      gl.uniform2f(u(p, 'uGaze'), s.gx, s.gy);
      gl.uniform1f(u(p, 'uPupil'), s.pupil);
      gl.uniform1f(u(p, 'uCurse'), curse);
      gl.uniform1f(u(p, 'uBlink'), this.blink);
      gl.uniform1f(u(p, 'uSeed'), this.seed);
    }.bind(this));
    if (ok) renderer.blit(this.ctx, w, h, dw, dh);
  };

  Eye.prototype.setOpen = function (open) {
    this.force = !!open;
    wake();
  };
  Eye.prototype.setGaze = function (x, y) {
    this.manualGaze = x === null ? null : [x, y];
    wake();
  };
  Eye.prototype.destroy = function () {
    if (this.observer) this.observer.disconnect();
    if (this.label) this.label.classList.remove('creepy-eye-host');
    this.canvas.remove();
    var i = eyes.indexOf(this);
    if (i >= 0) eyes.splice(i, 1);
  };

  function eyeFor(input) {
    if (seen && seen.has(input)) return null;
    if (seen) seen.add(input);
    var label =
      (input.labels && input.labels[0]) ||
      (input.nextElementSibling && input.nextElementSibling.tagName === 'LABEL' ? input.nextElementSibling : null);
    if (!label) return null;
    var eye = new Eye({ input: input, label: label });
    eyes.push(eye);
    return eye;
  }

  /* ------------------------------------------------------------------ *
   * the drip
   * ------------------------------------------------------------------ */

  function Drip(box) {
    var self = this;
    this.box = box;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'creepy-drip';
    this.canvas.setAttribute('aria-hidden', 'true');
    box.appendChild(this.canvas);
    box.classList.add('creepy-drip-host');
    this.ctx = this.canvas.getContext('2d');
    this.seed = Math.random() * 100;
    this.drops = [];
    this.surge = 0;
    this.nextSpawn = rand(0.2, 1.5);
    this.w = 0;
    this.h = 0;
    this.visible = true;
    this.a = new Float32Array(MAX_DROPS * 4);
    this.b = new Float32Array(MAX_DROPS);
    this.lastScroll = 0;

    var blood = hexToRgb(getComputedStyle(box).getPropertyValue('--creepy-blood'), [0.686, 0.067, 0.11]);
    this.blood = blood;
    this.dark = [blood[0] * 0.42, blood[1] * 0.1, blood[2] * 0.25];

    this.measure();
    for (var i = 0; i < 6; i++) this.spawn();
    for (i = 0; i < this.drops.length; i++) this.drops[i].len = this.drops[i].target * rand(0.2, 1);

    box.addEventListener('pointerdown', function (e) {
      var rect = box.getBoundingClientRect();
      self.spawn(e.clientX - rect.left, true);
      self.spawn(e.clientX - rect.left + rand(-24, 24), true);
      self.surge = 1;
      wake();
    });
    observe(this.canvas, this);
    onResize(box, function () {
      self.measure();
      wake();
    });
  }

  Drip.prototype.measure = function () {
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var cssW = this.box.clientWidth;
    var cssH = this.canvas.clientHeight || 96;
    if (!cssW) return;
    this.w = cssW;
    this.h = cssH;
    var w = clamp(Math.round(cssW * dpr), 2, 1600);
    var h = Math.max(2, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  };

  Drip.prototype.spawn = function (x, boost) {
    if (this.drops.length >= 12 || !this.w) return;
    var d = {
      x: x === undefined ? rand(6, this.w - 6) : clamp(x, 4, this.w - 4),
      len: 0,
      v: boost ? rand(70, 160) : 0,
      target: rand(0.2, 0.75) * this.h * (boost ? 1 : 0.75),
      r0: rand(1.8, 3.6),
      fall: false,
      y: 0,
      vy: 0,
      r: 0,
      detach: 0,
    };
    d.detach = Math.random() < 0.5 ? d.target * rand(0.75, 1) : 0;
    this.drops.push(d);
  };

  Drip.prototype.update = function (dt) {
    var i, d;
    var calm = reducedMotion();
    this.surge *= Math.exp(-dt * 1.8);
    this.nextSpawn -= dt;
    if (this.nextSpawn <= 0) {
      this.spawn();
      this.nextSpawn = (rand(0.7, 3) / (1 + state.curse * 1.5)) * (calm ? 3 : 1);
    }
    for (i = 0; i < this.drops.length; i++) {
      d = this.drops[i];
      if (d.fall) {
        d.vy += 1500 * dt;
        d.y += d.vy * dt;
        if (d.y - d.r > this.h + 12) {
          d.fall = false;
          d.len = 0;
          d.v = 0;
          d.target = rand(0.2, 0.75) * this.h;
          d.detach = Math.random() < 0.5 ? d.target * rand(0.75, 1) : 0;
        }
      } else {
        d.v += ((d.target - d.len) * 5 - d.v * 4.5) * dt;
        d.len += d.v * dt;
        if (d.detach && d.len >= d.detach) {
          d.fall = true;
          d.y = d.len;
          d.vy = d.v + 40;
          d.r = d.r0 + Math.min(d.len, 40) * 0.11;
        }
      }
    }
  };

  Drip.prototype.render = function () {
    if (!this.w || !renderer || renderer.lost) return;
    var a = this.a;
    var b = this.b;
    var n = Math.min(this.drops.length, MAX_DROPS);
    for (var i = 0; i < n; i++) {
      var d = this.drops[i];
      if (d.fall) {
        a[i * 4] = d.x;
        a[i * 4 + 1] = d.y - d.r * 1.6;
        a[i * 4 + 2] = d.y;
        a[i * 4 + 3] = d.r * 0.55;
        b[i] = d.r;
      } else {
        a[i * 4] = d.x;
        a[i * 4 + 1] = -d.r0;
        a[i * 4 + 2] = d.len;
        a[i * 4 + 3] = d.r0;
        b[i] = d.r0 + Math.min(d.len, 40) * 0.11;
      }
    }
    var w = Math.min(this.canvas.width, SURF_W);
    var h = Math.min(this.canvas.height, SURF_H);
    var self = this;
    var ok = renderer.draw('drip', DRIP_FRAG, w, h, function (p, u) {
      var gl = renderer.gl;
      gl.uniform2f(u(p, 'uRes'), self.w, self.h);
      gl.uniform1f(u(p, 'uDpr'), w / self.w);
      gl.uniform1f(u(p, 'uSeed'), self.seed);
      gl.uniform1f(u(p, 'uBase'), 4 + self.surge * 5);
      gl.uniform1f(u(p, 'uGoo'), 5);
      gl.uniform3fv(u(p, 'uBlood'), self.blood);
      gl.uniform3fv(u(p, 'uDark'), self.dark);
      gl.uniform1i(u(p, 'uCount'), n);
      gl.uniform4fv(u(p, 'uDrops[0]'), a);
      gl.uniform1fv(u(p, 'uRad[0]'), b);
    });
    if (ok) renderer.blit(this.ctx, w, h, w, h);
  };

  /* ------------------------------------------------------------------ *
   * sound: a short, nasty sting synthesised on the spot (no asset)
   * ------------------------------------------------------------------ */

  var audio = null;
  function screech(dur) {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    dur = dur || 0.7;
    try {
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume();
      var t0 = audio.currentTime;
      var master = audio.createGain();
      master.gain.setValueAtTime(0.0001, t0);
      master.gain.exponentialRampToValueAtTime(0.45, t0 + 0.012);
      master.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      master.connect(audio.destination);

      var len = Math.floor(audio.sampleRate * dur);
      var buf = audio.createBuffer(1, len, audio.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      var noise = audio.createBufferSource();
      noise.buffer = buf;
      var bp = audio.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.5;
      bp.frequency.setValueAtTime(700, t0);
      bp.frequency.exponentialRampToValueAtTime(3200, t0 + dur * 0.6);
      var ng = audio.createGain();
      ng.gain.value = 0.8;
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(master);
      noise.start(t0);

      [233, 247, 349, 370].forEach(function (f, j) {
        var o = audio.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * 2, t0);
        o.frequency.exponentialRampToValueAtTime(f * 2.6, t0 + dur);
        var lfo = audio.createOscillator();
        lfo.frequency.value = 9 + j * 2;
        var lg = audio.createGain();
        lg.gain.value = 14;
        lfo.connect(lg);
        lg.connect(o.frequency);
        var g = audio.createGain();
        g.gain.value = 0.12;
        o.connect(g);
        g.connect(master);
        o.start(t0);
        lfo.start(t0);
        o.stop(t0 + dur);
        lfo.stop(t0 + dur);
      });
    } catch (err) {
      /* sound is a bonus */
    }
  }

  /* ------------------------------------------------------------------ *
   * jumpscare
   * ------------------------------------------------------------------ */

  function jumpScare(src, opts) {
    opts = opts || {};
    var el = document.createElement('div');
    el.className = 'creepy-jumpscare';
    el.setAttribute('role', 'alert');
    var eye = null;
    var cv = null;
    if (src) {
      var img = new Image();
      img.alt = '';
      img.src = src;
      el.appendChild(img);
    } else {
      cv = document.createElement('canvas');
      cv.style.cssText = 'inline-size:100vw;block-size:100vh';
      el.appendChild(cv);
    }
    document.body.appendChild(el);

    /* the eye needs the renderer, which may not exist yet when this is called */
    function ensureEye() {
      if (eye || !cv) return;
      if (!renderer) {
        try {
          renderer = createRenderer();
        } catch (err) {
          renderer = null;
        }
      }
      if (!renderer) return;
      eye = new Eye({ canvas: cv, curse: 1 });
      eyes.push(eye);
    }
    ensureEye();

    var hideTimer = 0;
    var loopTimer = 0;

    function show(during) {
      ensureEye();
      clearTimeout(hideTimer);
      el.classList.add('is-on');
      if (eye) {
        eye.setGaze(0, 0);
        eye.setOpen(true);
      }
      if (opts.sound !== false) screech(opts.soundDuration);
      hideTimer = setTimeout(hide, during || 1000);
    }
    function hide() {
      clearTimeout(hideTimer);
      el.classList.remove('is-on');
      if (eye) eye.setOpen(false);
    }
    function loop(interval, during) {
      cancelLoop();
      loopTimer = setInterval(function () {
        show(during);
      }, interval || 60000);
    }
    function cancelLoop() {
      clearInterval(loopTimer);
      loopTimer = 0;
    }
    function destroy() {
      cancelLoop();
      clearTimeout(hideTimer);
      if (eye) eye.destroy();
      el.remove();
    }
    return { el: el, show: show, hide: hide, loop: loop, cancelLoop: cancelLoop, destroy: destroy };
  }

  /* ------------------------------------------------------------------ *
   * init
   * ------------------------------------------------------------------ */

  function setPct(range) {
    var min = +range.min || 0;
    var max = +range.max || 100;
    range.style.setProperty('--creepy-pct', (((+range.value - min) / (max - min)) * 100).toFixed(1) + '%');
  }

  function setCurse(v) {
    var n = clamp(+v || 0, 0, 1);
    state.curse = n;
    var targets = roots.length ? roots : [document.documentElement];
    for (var i = 0; i < targets.length; i++) {
      targets[i].style.setProperty('--creepy-curse', n.toFixed(3));
    }
    for (i = 0; i < eyes.length; i++) eyes[i].frames = Math.max(eyes[i].frames, 2);
    wake();
  }

  function init(root) {
    var list = root ? [root] : Array.prototype.slice.call(document.querySelectorAll('.creepy'));
    if (!list.length && document.body) list = [document.body];
    if (!renderer) {
      try {
        renderer = createRenderer();
      } catch (err) {
        renderer = null;
        if (global.console) console.warn(err.message);
      }
    }
    list.forEach(function (r) {
      if (roots.indexOf(r) < 0) roots.push(r);
    });

    var i, el, nodes;
    if (renderer) {
      nodes = document.querySelectorAll('.creepy input[type="checkbox"]:not([role="switch"]), .creepy .creepy-check > input[type="checkbox"]:not([role="switch"])');
      for (i = 0; i < nodes.length; i++) eyeFor(nodes[i]);
      nodes = document.querySelectorAll('.creepy-box');
      for (i = 0; i < nodes.length; i++) {
        el = nodes[i];
        if (seen && seen.has(el)) continue;
        if (seen) seen.add(el);
        drips.push(new Drip(el));
      }
    }

    nodes = document.querySelectorAll('.creepy input[type="range"]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      if (seen && seen.has(el)) continue;
      if (seen) seen.add(el);
      setPct(el);
      el.addEventListener('input', function () {
        setPct(this);
        if (this.hasAttribute('data-creepy-curse')) setCurse(this.value);
      });
      if (el.hasAttribute('data-creepy-curse')) setCurse(el.value);
    }

    wake();
    return creepy;
  }

  var creepy = {
    version: VERSION,
    init: init,
    setCurse: setCurse,
    jumpScare: jumpScare,
    screech: screech,
    refresh: function () {
      return init();
    },
    /* a free-standing eye on a canvas you provide */
    eye: function (canvas, opts) {
      if (!renderer) return null;
      opts = opts || {};
      opts.canvas = canvas;
      var eye = new Eye(opts);
      eyes.push(eye);
      wake();
      return eye;
    },
    get gl() {
      return renderer ? renderer.gl : null;
    },
    /* live instances, for the curious */
    eyes: eyes,
    drips: drips,
  };

  global.creepy = creepy;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      init();
    });
  } else {
    init();
  }

  global.addEventListener(
    'pointermove',
    function (e) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.t = now();
      if (eyes.length) wake();
    },
    { passive: true }
  );
  global.addEventListener(
    'scroll',
    function () {
      var t = now();
      if (t - lastDrip < 260) return;
      lastDrip = t;
      for (var i = 0; i < drips.length; i++) {
        drips[i].surge = Math.min(1, drips[i].surge + 0.5);
        drips[i].spawn(undefined, true);
      }
      wake();
    },
    { passive: true }
  );
  document.addEventListener('change', wake, true);
  document.addEventListener('focusin', wake, true);
})(window);
