// The koi of the glowing river: real bodies with flowing fins, swimming under
// the surface in small groups. The water itself is drawn solid, so each fish is
// placed where it would be seen through the surface: every corner of it is slid
// along your line of sight up to the waterline (which is also just what bent
// light does, and why a fish looks nearer the top than it is).

import * as THREE from 'three';
import { WATER_Y } from './forestPath';
import { AIR, AIR_GLSL } from './forestKit';
import { NOISE } from './gardenSky';

/** One koi, nose at +x, one unit from middle to nose. `part`: 0 body, 1 fin, 2 the glow it lends the water. */
export function koiShape(low: boolean): { position: number[]; normal: number[]; info: number[]; index: number[] } {
  const position: number[] = []; const normal: number[] = []; const info: number[] = []; const index: number[] = [];
  const v = (p: [number, number, number], n: [number, number, number], part: number, a: number, b: number) => {
    position.push(...p); const l = Math.hypot(...n) || 1; normal.push(n[0] / l, n[1] / l, n[2] / l); info.push(part, a, b);
    return position.length / 3 - 1;
  };
  /** A soft sheet: `at(u, w)` where u runs outward and w across. */
  const fin = (nu: number, nw: number, at: (u: number, w: number) => [number, number, number], up: [number, number, number]) => {
    const start = position.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) v(at(i / nu, j / nw), up, 1, i / nu, j / nw);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) { const k = start + i * (nw + 1) + j; index.push(k, k + 1, k + nw + 1, k + 1, k + nw + 2, k + nw + 1); }
  };
  // the glow, first, so everything else lies over it
  const g = [v([-1.9, -0.05, -1.5], [0, 1, 0], 2, -1, -1), v([1.9, -0.05, -1.5], [0, 1, 0], 2, 1, -1), v([-1.9, -0.05, 1.5], [0, 1, 0], 2, -1, 1), v([1.9, -0.05, 1.5], [0, 1, 0], 2, 1, 1)];
  index.push(g[0], g[2], g[1], g[1], g[2], g[3]);
  // the tail: two long lobes that trail and spread, half on their side the way a koi's look from above
  for (const s of [-1, 1]) fin(low ? 5 : 8, low ? 3 : 5, (u, w) => { const long = 0.74 + 0.36 * Math.sin(w * 3.1416 * 0.9 + 0.2); return [-0.60 - u * long, 0.02 + s * u * (0.10 + 0.10 * w), s * (0.02 + u * (0.10 + 0.42 * w) * (1 - 0.18 * u))]; }, [0, 1, s * 0.3]);
  // the front pair, spread like fans, and a small pair behind
  for (const s of [-1, 1]) {
    fin(low ? 3 : 5, low ? 3 : 5, (u, w) => [0.40 - 0.10 * w - u * (0.10 + 0.34 * w), -0.06 - 0.03 * u, s * (0.17 + u * (0.44 - 0.16 * w * w))], [0, 1, s * 0.25]);
    fin(2, 2, (u, w) => [-0.12 - 0.08 * w - u * (0.10 + 0.14 * w), -0.08 - 0.02 * u, s * (0.12 + u * 0.17)], [0, 1, s * 0.25]);
  }
  // the body: rings from nose to tail, broad across the shoulders, deepest just behind the head
  const rings = low ? 11 : 20; const round = low ? 8 : 14; const start = position.length / 3;
  const wide = (q: number) => 0.205 * Math.pow(Math.max(0, Math.sin(Math.pow(q, 0.62) * 3.1416)), 0.72) + 0.022 * q;
  const ring = (i: number, j: number): [number, number, number] => {
    const q = i / rings; const x = 0.98 - q * 1.62; const w = wide(q); const a = (j / round) * 6.2832;
    // flatter underneath, and it narrows to a tall thin wrist before the tail
    const tall = w * (1.02 + 0.55 * q) * (Math.sin(a) < 0 ? 0.82 : 1);
    return [x, Math.sin(a) * tall, Math.cos(a) * w * (1 - 0.35 * q * q)];
  };
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= round; j++) {
    const [p, along, about] = [ring(i, j), ring(Math.min(rings, i + 1), j), ring(i, j + 1)];
    const back = ring(Math.max(0, i - 1), j);
    const t = [along[0] - back[0], along[1] - back[1], along[2] - back[2]]; const c = [about[0] - p[0], about[1] - p[1], about[2] - p[2]];
    let n: [number, number, number] = [t[1] * c[2] - t[2] * c[1], t[2] * c[0] - t[0] * c[2], t[0] * c[1] - t[1] * c[0]];
    if (n[1] * p[1] + n[2] * p[2] < 0) n = [-n[0], -n[1], -n[2]];
    if (Math.hypot(...n) < 1e-9) n = [i ? -1 : 1, 0, 0];
    v(p, n, 0, i / rings, j / round);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < round; j++) { const k = start + i * (round + 1) + j; index.push(k, k + 1, k + round + 1, k + 1, k + round + 2, k + round + 1); }
  // the back fin, a low sail
  fin(low ? 2 : 4, low ? 4 : 8, (u, w) => [0.30 - w * 0.62 - u * 0.16, 0.17 + u * (0.17 - 0.09 * w) - 0.05 * w, 0], [0, 0.4, 1]);
  return { position, normal, info, index };
}

/** `homes`: where each small group lives (x, z), somewhere deep enough. */
export function buildFish(low: boolean, rand: () => number, home: () => [number, number]): THREE.Mesh {
  const shape = koiShape(low);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normal, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(shape.info, 3));
  g.setIndex(shape.index);
  const a: number[] = []; const b: number[] = [];
  const most = low ? 40 : 78;
  while (a.length / 4 < most) {
    const [x, z] = home(); const round = 0.55 + rand() * 0.75; const start = rand() * 6.283; const way = rand() < 0.5 ? 1 : -1; const pace = 0.16 + rand() * 0.14;
    // two to five together, following one another a little out of line
    for (let n = 2 + Math.floor(rand() * 4); n > 0 && a.length / 4 < most; n--) {
      a.push(x + (rand() - 0.5) * 0.3, z + (rand() - 0.5) * 0.3, round + (rand() - 0.5) * 0.35, start - way * n * (0.42 + rand() * 0.3));
      b.push(rand(), 0.15 + rand() * rand() * 0.24, pace, way);
    }
  }
  g.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
  g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(b), 4));
  g.instanceCount = most;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...AIR },
    vertexShader: /* glsl */ `
      attribute vec3 info; attribute vec4 home; attribute vec4 kind; uniform float t;
      varying vec3 vI; varying vec3 vN; varying vec3 vP; varying vec3 vQ; varying vec4 vK; varying float under;
      void main() {
        vI = info; vQ = position;
        float ph = home.w * 5.0 + kind.x * 40.0;
        // round and round its own patch of water, never quite the same way twice
        float a = home.w + t * kind.w * kind.z / home.z * 1.3 + 0.35 * sin(t * 0.11 + ph);
        float r = home.z * (1.0 + 0.24 * sin(t * 0.13 + home.w * 3.0));
        vec2 c = home.xy + vec2(cos(a), sin(a) * 0.7) * r;
        vec2 d = normalize(vec2(-sin(a), cos(a) * 0.7)) * kind.w;
        // it drives itself with its tail: a wave runs down the body and grows, in bursts, with a glide between
        float push = 0.45 + 0.55 * smoothstep(-0.5, 0.6, sin(t * 0.55 + ph));
        vec3 p = position; float back = clamp(0.62 - p.x, 0.0, 2.2);
        float wave = p.x * 2.6 + t * (3.6 + 1.6 * push) + ph;
        float amp = push * (0.018 + 0.085 * back * back);
        if (info.x < 1.5) {
          p.z += sin(wave) * amp;
          if (info.x > 0.5) {
            // fins ripple at their edges and open and close a little
            float edge = info.y;
            p.y += sin(t * 2.4 + ph + p.x * 5.0 + info.z * 3.0) * 0.05 * edge;
            p.z += sin(t * 2.9 + ph + info.z * 4.0) * 0.035 * edge;
          }
        }
        float turn = cos(wave) * amp * 2.6 * step(info.x, 1.5);
        vec3 n = normal; n = normalize(vec3(n.x + turn * n.z, n.y, n.z - turn * n.x));
        float roll = 0.10 * sin(t * 0.7 + ph); p.yz = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p.yz;
        vec2 s = vec2(-d.y, d.x);
        vec2 flat2 = c + (d * p.x + s * p.z) * kind.y;
        vN = vec3(d.x * n.x + s.x * n.z, n.y, d.y * n.x + s.y * n.z);
        // how deep it swims; bent light lifts it by a quarter
        under = 0.13 + 0.10 * sin(t * 0.21 + ph) + 0.05 * kind.x;
        vec3 w = vec3(flat2.x, ${WATER_Y.toFixed(3)} - under * 0.75 + p.y * kind.y, flat2.y);
        w.y = min(w.y, ${(WATER_Y - 0.012).toFixed(3)});
        // the surface it is seen through is moving
        w.xz += vec2(sin(w.z * 7.0 + t * 1.7), cos(w.x * 6.0 - t * 1.4)) * 0.010 * (0.4 + under * 3.0);
        vP = w; vK = vec4(kind.x, ph, kind.y, 0.0);
        float top = ${(WATER_Y + 0.007).toFixed(3)};
        vec3 seen = cameraPosition + (w - cameraPosition) * ((cameraPosition.y - top) / max(cameraPosition.y - w.y, 0.02));
        gl_Position = projectionMatrix * viewMatrix * vec4(seen, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      varying vec3 vI; varying vec3 vN; varying vec3 vP; varying vec3 vQ; varying vec4 vK; varying float under;
      void main() {
        arrive();
        float hue = vK.x; float ph = vK.y;
        // four kinds: white and coral, river blue, old gold, and violet
        vec3 base = hue < 0.36 ? vec3(0.74, 0.80, 0.86) : hue < 0.64 ? vec3(0.010, 0.060, 0.150) : hue < 0.82 ? vec3(0.62, 0.27, 0.035) : vec3(0.085, 0.030, 0.200);
        vec3 mark = hue < 0.36 ? vec3(1.0, 0.13, 0.02) : hue < 0.64 ? vec3(0.08, 0.80, 1.0) : hue < 0.82 ? vec3(1.0, 0.70, 0.22) : vec3(0.95, 0.22, 0.80);
        vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
        float grazing = 0.05 + 0.80 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
        float far1 = smoothstep(19.0, 9.0, dist);
        if (vI.x > 1.5) {
          // the light it lends the water round it
          float d = length(vI.yz); float a = pow(max(1.0 - d, 0.0), 2.2) * (hue < 0.36 ? 0.10 : 0.17) * (0.8 + 0.2 * sin(t * 0.9 + ph));
          gl_FragColor = vec4(throughAir(mix(base, mark, 0.75) * 0.75, vP, cameraPosition), a * far1 * (1.0 - grazing));
          return;
        }
        vec3 N = normalize(vN); vec3 c; float a;
        // light from the glow above and around, bent by the ripples so it dances along the back
        float dance = vn(vP.xz * 11.0 + vec2(t * 0.9, -t * 0.7)); dance = pow(1.0 - abs(dance * 2.0 - 1.0), 5.0);
        if (vI.x > 0.5) {
          // fins: thin as silk, ribbed, brightest at the root and along the rim
          if (!gl_FrontFacing) N = -N;
          float rib = 0.5 + 0.5 * sin(vI.z * 38.0 + sin(vI.y * 4.0) * 0.6); rib *= rib;
          float rim = smoothstep(0.80, 0.98, vI.y);
          c = mix(base, mark, (hue < 0.36 ? 0.05 : 0.30) + 0.45 * vI.y) * (0.13 + 0.13 * rib) + mark * rim * 0.16 + mark * dance * 0.08;
          a = (0.74 - 0.42 * vI.y + 0.10 * rib) * smoothstep(1.02, 0.90, vI.y) * smoothstep(0.0, 0.06, vI.z) * smoothstep(1.0, 0.94, vI.z);
        } else {
          if (!gl_FrontFacing) discard;
          float q = vI.y; float round1 = vI.z * 6.2832; float top = sin(round1);
          // patches like no other fish's
          vec2 pp = vec2(vQ.x * 2.1 + ph, vQ.z * 4.2 + ph * 0.37);
          float patch1 = smoothstep(0.52, 0.56, fbm(pp) + 0.10 * top - 0.03);
          if (hue >= 0.36 && hue < 0.64) patch1 = smoothstep(0.62, 0.74, vn(pp * vec2(3.2, 2.6))) + smoothstep(0.10, 0.02, abs(top - 0.10)) * 0.8 * smoothstep(0.12, 0.25, q);
          // rows of scales, finer toward the tail
          vec2 sc = vec2(q * 30.0, vI.z * 26.0); sc.y += 0.5 * mod(floor(sc.x), 2.0); vec2 sf = fract(sc) - 0.5;
          float scale1 = smoothstep(0.50, 0.30, length(sf * vec2(1.0, 0.95) + vec2(0.18, 0.0)));
          float head = smoothstep(0.24, 0.16, q); scale1 = mix(scale1, 0.8, head);
          vec3 skin = mix(base, mark, clamp(patch1, 0.0, 1.0)) * mix(0.62, 1.0, scale1);
          skin = mix(skin, mix(base, vec3(0.7), 0.35), smoothstep(-0.1, -0.7, top) * 0.5);
          // round: bright along the back, falling away down its sides
          float day = clamp(0.18 + 0.82 * N.y, 0.0, 1.0); float edge = pow(1.0 - max(dot(N, V), 0.0), 2.5);
          float sheen = pow(max(dot(N, normalize(V + vec3(0.2, 0.9, 0.1))), 0.0), 26.0);
          c = skin * (0.035 + 0.42 * day * day * day) + skin * dance * 0.40 * smoothstep(0.2, 0.8, N.y) + mark * edge * 0.10 + vec3(0.55, 0.75, 0.9) * sheen * (0.06 + 0.20 * scale1);
          // the glowing kinds shine from inside along their markings
          if (hue >= 0.36) c += mark * clamp(patch1, 0.0, 1.0) * (0.26 + 0.06 * sin(t * 1.3 + ph)) * (0.4 + 0.6 * scale1) * (0.45 + 0.55 * day);
          // a dark eye with a pin prick of light, and the line of the gill
          vec2 eye = vec2((q - 0.115) * 1.62, abs(vQ.y - 0.035)); float ed = length(eye); float sideways = smoothstep(0.35, 0.6, abs(cos(round1)));
          c = mix(c, vec3(0.004), smoothstep(0.034, 0.024, ed) * sideways); c += vec3(0.5) * smoothstep(0.010, 0.004, length(eye - vec2(-0.008, 0.010))) * sideways;
          c *= 1.0 - 0.35 * smoothstep(0.012, 0.0, abs(q - 0.225 - 0.02 * cos(round1 * 2.0))) * smoothstep(0.75, 0.3, top);
          a = 1.0;
        }
        // water between you and it takes the red first, then all of it
        float murk = 1.0 - exp(-(under * 2.2) / max(V.y, 0.22) * 0.55);
        c = mix(c, vec3(0.004, 0.022, 0.044) + c * vec3(0.22, 0.52, 0.70), murk);
        gl_FragColor = vec4(throughAir(c, vP, cameraPosition), clamp(a, 0.0, 1.0) * (1.0 - 0.12 * murk) * (1.0 - grazing) * far1);
      }`,
  }));
  mesh.renderOrder = 2;
  return mesh;
}
