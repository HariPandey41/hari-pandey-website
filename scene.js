/* Signal field: one set of WebGL points that re-forms for every section.
   Hand-written, no library. Exposes window.SignalField. */
(function (global) {
  'use strict';

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
  }
  function ridged(x, y) {
    let sum = 0, amp = 0.55, f = 1, prev = 1;
    for (let i = 0; i < 5; i++) {
      let n = 1 - Math.abs(vnoise(x * f + i * 17.3, y * f + i * 9.1) * 2 - 1);
      n *= n;
      sum += n * amp * prev; prev = n * 0.7 + 0.3;
      amp *= 0.5; f *= 2.05;
    }
    return sum;
  }

  /* ---------- the ridge line, shared with the static fallback ---------- */
  // xn: -1..1 across the view, t: 0 (near) .. 1 (far)
  function ridge(xn, t, half) {
    const x = xn * half, z = -t * 24;
    const env = smooth(0.1, 0.66, t) * (1 - 0.3 * smooth(0.8, 1, t));
    const peak = 0.3 + 0.95 * Math.exp(-Math.pow((xn - 0.42) / 0.2, 2)) + 0.5 * Math.exp(-Math.pow((xn + 0.5) / 0.2, 2)) + 0.35 * Math.exp(-Math.pow((xn - 0.02) / 0.12, 2));
    const r = ridged(x * 0.17 + 3.1, z * 0.15 + 1.7);
    return env * Math.pow(r, 1.2) * 6.7 * peak + vnoise(x * 0.6, z * 0.6) * 0.45;
  }
  const depthZ = t => -t * 24;
  const halfWidth = (t, asp) => (5.5 + t * 24) * 0.364 * asp * 1.25 + 1.2;

  /* ---------- formations: Float32Array of x, y, z, kind + phase ---------- */
  const F = {
    noise(n, R, C, asp) {
      const o = new Float32Array(n * 4), r = rng(4);
      for (let i = 0; i < n; i++) {
        o[i * 4] = (r() - 0.5) * 14 * asp; o[i * 4 + 1] = (r() - 0.5) * 15 + 2.2;
        o[i * 4 + 2] = -r() * 9; o[i * 4 + 3] = (r() < 0.06 ? 1 : 0) + r() * 0.98;
      }
      return o;
    },
    terrain(n, R, C, asp) {
      const o = new Float32Array(n * 4), rnd = rng(7);
      for (let r = 0, i = 0; r < R; r++) {
        const t = Math.pow(r / (R - 1), 1.15), half = halfWidth(t, asp), off = rnd();
        // walk each contour by its true length, so steep faces stay as solid as flat ground
        const K = 1400, len = new Float32Array(K + 1), ys = new Float32Array(K + 1), dx = 2 * half / K;
        for (let k = 0; k <= K; k++) { ys[k] = ridge(k / K * 2 - 1, t, half); if (k) len[k] = len[k - 1] + Math.hypot(dx, ys[k] - ys[k - 1]); }
        for (let c = 0, k = 0; c < C; c++, i++) {
          const want = c / (C - 1) * len[K]; while (k < K - 1 && len[k + 1] < want) k++;
          const u = clamp((want - len[k]) / (len[k + 1] - len[k]), 0, 1), xn = (k + u) / K * 2 - 1, y = lerp(ys[k], ys[k + 1], u);
          o[i * 4] = xn * half; o[i * 4 + 1] = y; o[i * 4 + 2] = depthZ(t);
          const hot = rnd() < smooth(2.6, 4.6, y + (rnd() - 0.5));
          o[i * 4 + 3] = (hot ? 1 : 0) + ((c / C * 0.98 + off) % 0.98);
        }
      }
      return o;
    },
    calm(n, R, C, asp) {
      const o = new Float32Array(n * 4), rnd = rng(9);
      for (let r = 0, i = 0; r < R; r++) {
        const t = Math.pow(r / (R - 1), 1.15), half = halfWidth(t, asp), off = rnd(), hot = r % 9 === 4;
        for (let c = 0; c < C; c++, i++) {
          const xn = c / (C - 1) * 2 - 1, x = xn * half, z = depthZ(t);
          o[i * 4] = x; o[i * 4 + 1] = Math.sin(x * 0.55 + z * 0.35) * 0.2 - 0.3; o[i * 4 + 2] = z;
          o[i * 4 + 3] = (hot ? 1 : 0) + ((c / C * 0.98 + off) % 0.98);
        }
      }
      return o;
    },
    network(n) {
      // four stations, one for each role, joined by a backbone
      const o = new Float32Array(n * 4), rnd = rng(21), links = [], nodes = [];
      const hubs = [0, 1, 2, 3].map(i => [i % 2 ? 0.5 : -0.4, -i * 8, 0]);
      hubs.forEach((h, s) => {
        nodes.push([h, 0.42, 1]);
        const k = [22, 17, 13, 10][s];
        for (let i = 0; i < k; i++) {
          const a = i / k * 6.2832 + rnd() * 0.25, rad = 1.7 + rnd() * 1.6, z = (rnd() - 0.5) * 2.6;
          const p = [h[0] + Math.cos(a) * rad, h[1] + Math.sin(a) * rad, z];
          nodes.push([p, 0.13, 0]); links.push([h, p, 0.24]);
          if (rnd() > 0.35) {
            const q = [p[0] + Math.cos(a + 0.5) * 0.9, p[1] + Math.sin(a + 0.5) * 0.9, z + (rnd() - 0.5)];
            nodes.push([q, 0.075, 0]); links.push([p, q, 0]);
          }
        }
        if (s < 3) links.push([h, hubs[s + 1], 0]);
      });
      const nodePts = Math.floor(n * 0.4), per = Math.floor(nodePts / nodes.length);
      let i = 0;
      const put = (x, y, z, w) => { o[i * 4] = x; o[i * 4 + 1] = y; o[i * 4 + 2] = z; o[i * 4 + 3] = w; i++; };
      nodes.forEach(([p, r, hub]) => {
        for (let k = 0; k < per && i < n; k++) {
          const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u);
          const rr = hub ? (rnd() < 0.55 ? r : r * (1.7 + 0.03 * rnd())) : r;
          put(p[0] + s * Math.cos(a) * rr, p[1] + u * rr, p[2] + s * Math.sin(a) * rr, (hub ? 1 : 0) + rnd() * 0.98);
        }
      });
      const left = n - i, off = links.map(() => rnd());
      for (let k = 0; k < left; k++) {
        const li = k % links.length, [a, b, bow] = links[li], u = rnd(), w = Math.sin(u * Math.PI) * bow;
        put(lerp(a[0], b[0], u) + w, lerp(a[1], b[1], u) + w, lerp(a[2], b[2], u), (u * 0.98 + off[li]) % 0.98);
      }
      return o;
    },
    lattice(n) {
      const o = new Float32Array(n * 4), rnd = rng(31), G = 4, S = 1.12, h = (G - 1) / 2;
      for (let i = 0; i < n; i++) {
        const g = [0, 0, 0].map(() => Math.floor(rnd() * G));
        let w = rnd() * 0.98;
        const p = g.map(v => (v - h) * S);
        if (rnd() < 0.34) {
          const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), r = 0.13;
          p[0] += s * Math.cos(a) * r; p[1] += u * r; p[2] += s * Math.sin(a) * r;
          if ((g[0] + g[1] * 3 + g[2] * 5) % 7 === 0) w += 1;
        } else {
          const ax = Math.floor(rnd() * 3), u = rnd() * (G - 1);
          p[ax] = (u - h) * S; w = (u / (G - 1) * 0.98 + hash(g[(ax + 1) % 3], g[(ax + 2) % 3] + ax * 7)) % 0.98;
        }
        o.set([p[0], p[1], p[2], w], i * 4);
      }
      return o;
    },
    vault(n) {
      // a protected core inside slatted shells
      const o = new Float32Array(n * 4), rnd = rng(41);
      for (let i = 0; i < n; i++) {
        const q = rnd(); let x, y, z, w = rnd() * 0.98;
        if (q < 0.16) {
          const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), r = 0.62 * Math.cbrt(0.4 + 0.6 * rnd());
          x = s * Math.cos(a) * r; y = u * r; z = s * Math.sin(a) * r; w += 1;
        } else if (q < 0.42) {
          const k = Math.floor(rnd() * 3), a = rnd() * 6.2832, r = 1.25 + k * 0.17, c = Math.cos(a) * r, s = Math.sin(a) * r;
          [x, y, z] = k === 0 ? [c, s, 0] : k === 1 ? [c, 0, s] : [0, c, s]; w = a / 6.2832 * 0.98;
        } else {
          const bands = 15, b = Math.floor(rnd() * bands), lat = ((b + 0.5) / bands - 0.5) * Math.PI * 0.96;
          let a = rnd() * 6.2832; const gap = (b * 1.9) % 6.2832;
          if (((a - gap + 6.2832) % 6.2832) < 0.9) a += 1.1;
          const r = 2.35; x = Math.cos(lat) * Math.cos(a) * r; z = Math.cos(lat) * Math.sin(a) * r; y = Math.sin(lat) * r + (rnd() - 0.5) * 0.05;
          w = (a / 6.2832 * 0.98 + b * 0.13) % 0.98;
        }
        o.set([x, y, z, w], i * 4);
      }
      return o;
    },
    bars(n) {
      const o = new Float32Array(n * 4), rnd = rng(51), G = 5, S = 0.86, b = 0.27, H = []; let tot = 0;
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
        const v = 0.45 + 3.2 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.95 - j * 0.7 + 0.9), 1.5) * (0.6 + 0.4 * (i / (G - 1)));
        H.push([i, j, v]); tot += v + 1;
      }
      let i = 0;
      H.forEach(([gx, gz, v]) => {
        const k = Math.floor((v + 1) / tot * n);
        for (let q = 0; q < k && i < n; q++, i++) {
          const p = rnd(), c = (Math.floor(rnd() * 2) * 2 - 1) * b, d = (Math.floor(rnd() * 2) * 2 - 1) * b, u = (rnd() * 2 - 1) * b; let x, y, z, hot = 0;
          if (p < 0.3) { x = u; z = (rnd() * 2 - 1) * b; y = v; hot = 1; }            // lid
          else if (p < 0.72) { x = c; z = d; y = rnd() * v; }                          // uprights
          else { y = p < 0.86 ? 0 : Math.floor(rnd() * v / 0.4) * 0.4; if (rnd() < 0.5) { x = c; z = u; } else { x = u; z = d; } } // floors
          o.set([(gx - 2) * S + x, y - 1.75, (gz - 2) * S + z, hot + (y / 3.8 * 0.9)], i * 4);
        }
      });
      for (; i < n; i++) o.set([(rnd() * 2 - 1) * 2.3, -1.77, (rnd() * 2 - 1) * 2.3, rnd() * 0.9], i * 4);
      return o;
    },
    plane(n, R, C, asp) {
      const o = new Float32Array(n * 4), rnd = rng(61);
      for (let r = 0, i = 0; r < R; r++) {
        const t = r / (R - 1), half = halfWidth(t, asp);
        for (let c = 0; c < C; c++, i++) {
          const xn = c / (C - 1) * 2 - 1, d = c % 2;
          o[i * 4] = xn * half; o[i * 4 + 1] = d ? -1.2 : 7.2; o[i * 4 + 2] = depthZ(t); o[i * 4 + 3] = rnd() * 0.98;
        }
      }
      return o;
    },
    trails(n) {
      // long-exposure stars turning around the pole
      const o = new Float32Array(n * 4), rnd = rng(71), A = 300, per = Math.ceil(n / A);
      let r = 0, a0 = 0, len = 0, hot = 0, z = 0, off = 0;
      for (let i = 0; i < n; i++) {
        if (i % per === 0) { r = 0.35 + Math.pow(rnd(), 0.72) * 10.5; a0 = rnd() * 6.2832; len = 0.35 + rnd() * 0.75; hot = rnd() < 0.16 ? 1 : 0; z = (rnd() - 0.5) * 1.5; off = rnd(); }
        const u = (i % per) / per, a = a0 + u * len;
        o.set([Math.cos(a) * r, Math.sin(a) * r, z, hot + (u * 0.98 + off) % 0.98], i * 4);
      }
      return o;
    },
    word(n, R, C, asp, mask) {
      const o = new Float32Array(n * 4), rnd = rng(81);
      if (!mask || !mask.pts.length) return F.trails(n);
      const m = mask.pts.length / 2;
      for (let i = 0; i < n; i++) {
        const k = Math.floor(rnd() * m);
        const x = mask.pts[k * 2] + (rnd() - 0.5) * mask.step, y = mask.pts[k * 2 + 1] + (rnd() - 0.5) * mask.step;
        o.set([x, y, (rnd() - 0.5) * 0.3, (rnd() < 0.05 ? 1 : 0) + ((x / 6 + 1) * 0.49) % 0.98], i * 4);
      }
      return o;
    }
  };

  /* ---------- per-scene cameras and behaviour ---------- */
  const land = { eye: [0, 2.7, 6], at: [0, 2.35, -8] };
  const object = { eye: [0, 0, 11], at: [0, 0, 0] };
  const SCENES = [
    { form: 'terrain', cam: land, alpha: 1, fog: [7, 34, 0.62], size: 1.7, bob: 0.03, storm: 1 },
    { form: 'calm', cam: { eye: [0, 2.3, 6], at: [0, 2.9, -8] }, alpha: 0.7, fog: [5, 30, 0.12], size: 1.6, bob: 0.2, storm: 1 },
    { form: 'network', cam: object, alpha: 1, fog: [9, 15, 0.6], size: 2.5, bob: 0.03, storm: 0.6 },
    { form: 'lattice', cam: object, alpha: 0.95, fog: [8.5, 14, 0.25], size: 2.1, bob: 0, storm: 0.6 },
    { form: 'vault', cam: object, alpha: 0.95, fog: [8.5, 14, 0.2], size: 2.1, bob: 0, storm: 0.6 },
    { form: 'bars', cam: object, alpha: 0.95, fog: [8.5, 14, 0.4], size: 2.1, bob: 0.02, storm: 0.6 },
    { form: 'plane', cam: land, alpha: 0.4, fog: [5, 30, 0.2], size: 1.5, bob: 0.25, storm: 1 },
    { form: 'trails', cam: object, alpha: 0.8, fog: [8, 20, 1], size: 1.9, bob: 0, storm: 0.6 },
    { form: 'word', cam: object, alpha: 1, fog: [8, 20, 1], size: 3.5, bob: 0.02, storm: 0.5 }
  ];

  /* ---------- matrices (column-major) ---------- */
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function perspective(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o;
  }
  function lookAt(e, a) {
    let zx = e[0] - a[0], zy = e[1] - a[1], zz = e[2] - a[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = zz, xz = -zx; l = Math.hypot(xx, xz); xx /= l; xz /= l;
    const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
    return new Float32Array([xx, yx, zx, 0, 0, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  }
  function model(m) { // scale, rotate y, rotate x, rotate z, translate
    const s = m.s, cy = Math.cos(m.ry), sy = Math.sin(m.ry), cx = Math.cos(m.rx), sx = Math.sin(m.rx), cz = Math.cos(m.rz), sz = Math.sin(m.rz);
    const X = new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]);
    const Y = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
    const Z = new Float32Array([cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const o = mul(X, mul(Y, Z));
    for (let i = 0; i < 12; i++) o[i] *= s;
    o[12] = m.x; o[13] = m.y; o[14] = m.z; return o;
  }

  /* ---------- shaders ---------- */
  const COMMON = `
  uniform float uTime,uStorm,uStormAmp,uAspect;
  uniform vec4 uPtr,uShock;
  uniform mat4 uVP;
  float spike(vec3 p){
    return pow(abs(sin(p.x*3.1+p.z*7.7+uTime*9.)*sin(p.x*8.3-uTime*13.+p.z*3.1)),3.);
  }
  vec3 disturb(vec3 p){
    vec4 c=uVP*vec4(p,1.);
    vec2 n=c.xy/max(c.w,.01);
    vec2 d=(n-uPtr.xy)*vec2(uAspect,1.);
    float near=exp(-dot(d,d)*9.)*uPtr.z;
    vec2 e=(n-uShock.xy)*vec2(uAspect,1.);
    float ring=length(e)-uShock.z;
    float hit=exp(-ring*ring*60.)*uShock.w;
    p.y+=(uStorm*1.9+near*1.1)*spike(p)*uStormAmp+hit*.7*uStormAmp;
    return p;
  }`;
  const VS = `
  precision highp float;
  attribute vec4 aA,aB; attribute vec3 aS;
  uniform mat4 uMA,uMB;
  uniform float uMix,uSize,uAlpha,uPers,uArc;
  uniform vec2 uShift,uBob; uniform vec3 uFog;
  varying float vK,vP,vA;
  ${COMMON}
  void main(){
    float m=clamp((uMix-aS.x*.42)/.58,0.,1.); m=m*m*(3.-2.*m);
    vec3 a=(uMA*vec4(aA.xyz,1.)).xyz, b=(uMB*vec4(aB.xyz,1.)).xyz;
    vec3 p=mix(a,b,m);
    float arc=sin(m*3.14159)*uArc;
    p+=(aS-.5)*arc*vec3(2.6,2.6,2.2);
    p.y+=sin(p.x*.8+p.z*.5+uTime*.9)*mix(uBob.x,uBob.y,m);
    p=disturb(p);
    vec3 j=(aS-.5)*sin(uTime*vec3(31.,27.,23.)+aS.yzx*40.); j.y=abs(j.y); p+=j*uStorm*uStormAmp*.45;
    vec4 c=uVP*vec4(p,1.);
    c.xy+=uShift*c.w;
    vec2 d=(c.xy/max(c.w,.01)-uPtr.xy-uShift)*vec2(uAspect,1.);
    c.xy+=d*exp(-dot(d,d)*16.)*uPtr.w*c.w/vec2(uAspect,1.);
    float w=mix(aA.w,aB.w,step(.5,m)), f=fract(w);
    vK=mix(floor(aA.w),floor(aB.w),m);
    float t=fract(uTime*.11-f);
    vP=pow(1.-t,26.)*(1.-arc*.7);
    float fog=mix(1.,uFog.z,clamp((c.w-uFog.x)/(uFog.y-uFog.x),0.,1.));
    vA=uAlpha*fog*(.62+aS.y*.38);
    gl_Position=c;
    gl_PointSize=uSize*(.75+aS.z*.5)*clamp(uPers/c.w,.8,1.9)*(1.+vP*1.25);
  }`;
  const FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec3 uC[9]; uniform vec2 uEdge;
  varying float vK,vP,vA;
  void main(){
    vec2 q=gl_PointCoord-.5;
    float a=smoothstep(.5,.28,length(q));
    vec3 b,k,p;
    if(gl_FragCoord.y>uEdge.x){b=uC[0];k=uC[1];p=uC[2];}
    else if(gl_FragCoord.y>uEdge.y){b=uC[3];k=uC[4];p=uC[5];}
    else{b=uC[6];k=uC[7];p=uC[8];}
    vec3 c=mix(mix(b,k,vK),p,clamp(vP*1.5,0.,1.));
    a*=min(1.,vA+vP*.7);
    gl_FragColor=vec4(c*a,a);
  }`;
  const OVS = `
  precision highp float;
  attribute vec4 aA; uniform float uSink; varying float vH,vD; uniform vec2 uShift,uBob;
  ${COMMON}
  void main(){
    vec3 p=aA.xyz;
    p.y+=sin(p.x*.8+p.z*.5+uTime*.9)*uBob.x;
    p=disturb(p); p.y-=.05+uSink+uStorm*.4;
    vH=aA.y; vec4 c=uVP*vec4(p,1.); c.xy+=uShift*c.w; vD=c.w; gl_Position=c;
  }`;
  // the mountain body: a faint wash that warms towards the summits
  const OFS = `precision mediump float; uniform vec3 uBase,uHot; uniform float uBody; varying float vH,vD;
  void main(){
    float h=smoothstep(.3,4.4,vH), a=(.035+.4*h*h)*smoothstep(9.,17.,vD)*uBody;
    vec3 c=mix(uBase,uHot,smoothstep(1.3,3.6,vH));
    gl_FragColor=vec4(c*a,a);
  }`;

  function create(canvas, options) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: true, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    const lite = options.lite, R = lite ? 46 : 74, C = lite ? 520 : 860, N = R * C;
    let W = 1, H = 1, dpr = 1, maxDpr = lite ? 1.75 : 2, aspect = 1, bucket = 0, mask = null, lost = false;
    let P, O, seedBuf, idxBuf, idxCount, bufs = {};

    function program(vs, fs) {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      });
      gl.bindAttribLocation(p, 0, 'aA'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, a = {};
      for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < k; i++) { const nme = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nme] = gl.getUniformLocation(p, nme); }
      ['aA', 'aB', 'aS'].forEach(nme => { a[nme] = gl.getAttribLocation(p, nme); });
      return { p, u, a };
    }
    function init() {
      P = program(VS, FS); O = program(OVS, OFS); bufs = {};
      const s = new Float32Array(N * 3), rnd = rng(3); for (let i = 0; i < s.length; i++) s[i] = rnd();
      seedBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf); gl.bufferData(gl.ARRAY_BUFFER, s, gl.STATIC_DRAW);
      const id = [], st = 2;
      for (let r = 0; r < R - 1; r++) for (let c = 0; c + st < C; c += st) {
        const a = r * C + c, b = a + st, d = a + C, e = d + st; id.push(a, b, d, b, e, d);
      }
      idxCount = id.length; idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(id), gl.STATIC_DRAW);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    }
    function buffer(name) {
      if (bufs[name]) return bufs[name];
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, F[name](N, R, C, bucket, mask), gl.STATIC_DRAW);
      return (bufs[name] = b);
    }
    function resize(w, h, ratio) {
      W = w; H = h; dpr = Math.min(ratio, maxDpr); aspect = w / h;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const nb = aspect < 0.8 ? 0.8 : aspect < 1.35 ? 1.35 : aspect < 1.9 ? 1.9 : 2.6;
      if (nb !== bucket) { bucket = nb; ['terrain', 'calm', 'plane', 'noise'].forEach(k => { if (bufs[k]) { gl.deleteBuffer(bufs[k]); delete bufs[k]; } }); }
    }
    function setMask(m) { mask = m; if (bufs.word) { gl.deleteBuffer(bufs.word); delete bufs.word; } }

    const FOV = 0.698; // 40 degrees
    /* frame: { sp, intro, time, storm, ptr[x,y,energy,push], shock[], edges[], colors[], models[], shifts[], alpha } */
    function render(f) {
      if (lost) return;
      let i = clamp(Math.floor(f.sp), 0, SCENES.length - 1), mix = f.sp - i, A = SCENES[i], B = SCENES[Math.min(i + 1, SCENES.length - 1)];
      let fa = A.form, ia = i, ib = Math.min(i + 1, SCENES.length - 1);
      if (f.intro < 1) { B = A; ib = ia; fa = 'noise'; mix = f.intro; }
      const e = smooth(0, 1, mix), L = (k) => lerp(A[k], B[k], e);
      const ba = buffer(fa), bb = buffer(B.form);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const v3 = (a, b) => [lerp(a[0], b[0], e), lerp(a[1], b[1], e), lerp(a[2], b[2], e)];
      const eye = v3(A.cam.eye, B.cam.eye), at = v3(A.cam.at, B.cam.at);
      eye[0] += f.sway[0]; eye[1] += f.sway[1];
      const vp = mul(perspective(FOV, aspect, 0.5, 80), lookAt(eye, at));
      const sa = f.shifts[ia], sb = f.shifts[ib], sx = lerp(sa[0], sb[0], e), sy = lerp(sa[1], sb[1], e);
      const bob = [A.bob, B.bob];
      const common = (Q) => {
        gl.uniformMatrix4fv(Q.u.uVP, false, vp); gl.uniform1f(Q.u.uTime, f.time); gl.uniform1f(Q.u.uStorm, f.storm);
        gl.uniform1f(Q.u.uStormAmp, L('storm')); gl.uniform1f(Q.u.uAspect, aspect);
        gl.uniform4f(Q.u.uPtr, f.ptr[0] - sx, f.ptr[1] - sy, f.ptr[2], f.ptr[3]); gl.uniform4f(Q.u.uShock, f.shock[0] - sx, f.shock[1] - sy, f.shock[2], f.shock[3]);
        gl.uniform2f(Q.u.uShift, sx, sy); gl.uniform2f(Q.u.uBob, bob[0], bob[1]);
      };
      // Hidden-line pass: near ridges hide the ones behind them.
      const solid = ia === 0 && mix < 0.98 && f.intro >= 0.0;
      if (solid) {
        const sink = f.intro < 1 ? (1 - smooth(0.55, 1, f.intro)) * 9 : smooth(0, 0.7, mix) * 9;
        gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
        gl.useProgram(O.p); common(O); gl.uniform1f(O.u.uSink, sink);
        gl.uniform3fv(O.u.uBase, f.colors.subarray(0, 3)); gl.uniform3fv(O.u.uHot, f.colors.subarray(3, 6)); gl.uniform1f(O.u.uBody, f.alpha * (1 - smooth(0, 5, sink)));
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer('terrain')); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.drawElements(gl.TRIANGLES, idxCount, gl.UNSIGNED_SHORT, 0);
        gl.enable(gl.BLEND); gl.depthMask(false);
      } else gl.disable(gl.DEPTH_TEST);

      gl.useProgram(P.p); common(P);
      gl.uniformMatrix4fv(P.u.uMA, false, model(f.models[f.intro < 1 ? 1 : ia])); gl.uniformMatrix4fv(P.u.uMB, false, model(f.models[ib]));
      gl.uniform1f(P.u.uMix, mix); gl.uniform1f(P.u.uArc, f.intro < 1 ? 0.4 : 1);
      gl.uniform1f(P.u.uSize, L('size') * dpr * (W < 700 ? 0.92 : clamp(W / 1440, 0.95, 1.35)));
      gl.uniform1f(P.u.uAlpha, L('alpha') * f.alpha); gl.uniform1f(P.u.uPers, 11);
      gl.uniform3f(P.u.uFog, lerp(A.fog[0], B.fog[0], e), lerp(A.fog[1], B.fog[1], e), lerp(A.fog[2], B.fog[2], e));
      gl.uniform3fv(P.u.uC, f.colors); gl.uniform2f(P.u.uEdge, (H - f.edges[0]) * dpr, (H - f.edges[1]) * dpr);
      const at2 = (loc, buf, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
      at2(P.a.aA, ba, 4); at2(P.a.aB, bb, 4); at2(P.a.aS, seedBuf, 3);
      gl.drawArrays(gl.POINTS, 0, N);
      gl.disableVertexAttribArray(P.a.aB); gl.disableVertexAttribArray(P.a.aS);
    }
    canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { init(); lost = false; });
    try { init(); } catch (err) { console.warn('Signal field unavailable:', err.message); return null; }
    return {
      render, resize, setMask, scenes: SCENES, count: N,
      warm(k) { if (!lost && SCENES[k]) buffer(SCENES[k].form); },
      lower() { if (maxDpr <= 1) return false; maxDpr = maxDpr > 1.5 ? 1.35 : 1; return true; },
      get dpr() { return dpr; },
      // world width visible at the object distance, for sizing objects to page slots
      worldWidth: () => 2 * 11 * Math.tan(FOV / 2) * aspect
    };
  }

  global.SignalField = { create, ridge, halfWidth, depthZ, smooth };
  if (typeof module !== 'undefined') module.exports = global.SignalField;
})(typeof window !== 'undefined' ? window : globalThis);
