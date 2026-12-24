// The sky over the terrace: dusk colours, thin cloud, a faint Milky Way, a
// crescent moon, and stars.
//
// The bright stars are the real ones, at their real places in the sky with
// their real brightness and colour, turned the way they stand over Las Vegas
// on a December evening. Orion rises ahead of you as you step outside, with
// Sirius below, the Pleiades above and Cassiopeia high to the left. Thousands
// of faint stars fill in between, thicker along the Milky Way.

import * as THREE from 'three';
import { seededRandom } from './lobbyMath';

/** Right ascension (hours), declination (degrees), magnitude, colour (B minus V). */
const BRIGHT: ReadonlyArray<readonly [number, number, number, number]> = [
  // Orion
  [5.919, 7.41, 0.45, 1.85], [5.242, -8.2, 0.13, -0.03], [5.419, 6.35, 1.64, -0.21], [5.533, -0.3, 2.23, -0.2], [5.604, -1.2, 1.69, -0.18],
  [5.679, -1.94, 1.77, -0.2], [5.796, -9.67, 2.06, -0.17], [5.585, 9.93, 3.4, -0.18], [5.59, -5.91, 2.77, -0.24], [4.83, 6.96, 3.19, 0.45],
  // Canis Major, Lepus, Canis Minor, Gemini
  [6.752, -16.72, -1.46, 0.0], [6.378, -17.96, 1.98, -0.24], [6.977, -28.97, 1.5, -0.21], [7.14, -26.39, 1.83, 0.67], [5.545, -17.82, 2.58, 0.21], [5.471, -20.76, 2.84, 0.82],
  [7.655, 5.22, 0.34, 0.42], [7.453, 8.29, 2.89, -0.1], [7.755, 28.03, 1.14, 1.0], [7.577, 31.89, 1.58, 0.03], [6.629, 16.4, 1.93, 0.0], [6.383, 22.51, 2.87, 1.64], [6.732, 25.13, 3.06, 1.4],
  // Taurus, the Hyades and the Pleiades
  [4.599, 16.51, 0.85, 1.54], [5.438, 28.61, 1.65, -0.13], [5.627, 21.14, 3.0, -0.19], [4.33, 15.63, 3.65, 0.98], [4.382, 17.54, 3.77, 0.98], [4.477, 19.18, 3.53, 1.01], [4.478, 15.87, 3.4, 0.18],
  [3.791, 24.11, 2.87, -0.09], [3.819, 24.05, 3.62, -0.09], [3.748, 24.11, 3.7, -0.11], [3.763, 24.37, 3.87, -0.07], [3.772, 23.95, 4.14, -0.06], [3.753, 24.47, 4.3, -0.11],
  // Auriga, Perseus
  [5.278, 46.0, 0.08, 0.8], [5.992, 44.95, 1.9, 0.03], [5.995, 37.21, 2.62, -0.08], [4.95, 33.17, 2.69, 1.53], [3.405, 49.86, 1.79, 0.48], [3.136, 40.96, 2.12, -0.05], [3.902, 31.88, 2.85, 0.12], [3.964, 40.01, 2.89, -0.18],
  // Cassiopeia, Andromeda, Pegasus, Aries, Cetus
  [0.675, 56.54, 2.24, 1.17], [0.153, 59.15, 2.27, 0.34], [0.945, 60.72, 2.47, -0.15], [1.43, 60.24, 2.68, 0.13], [1.907, 63.67, 3.37, -0.15],
  [0.14, 29.09, 2.06, -0.11], [1.162, 35.62, 2.05, 1.58], [2.065, 42.33, 2.1, 1.37], [23.079, 15.21, 2.49, -0.04], [23.063, 28.08, 2.42, 1.67], [0.221, 15.18, 2.83, -0.23], [21.736, 9.88, 2.39, 1.52],
  [2.12, 23.46, 2.0, 1.15], [1.911, 20.81, 2.64, 0.13], [3.038, 4.09, 2.53, 1.64], [0.727, -17.99, 2.04, 1.02], [22.961, -29.62, 1.16, 0.09], [5.131, -5.09, 2.79, 0.13],
  // the north: Ursa Minor, Ursa Major, and the summer stars going down
  [2.53, 89.26, 1.98, 0.6], [14.845, 74.16, 2.08, 1.47], [11.062, 61.75, 1.79, 1.07], [11.031, 56.38, 2.37, -0.02], [11.897, 53.69, 2.44, 0.0], [12.257, 57.03, 3.31, 0.08], [12.9, 55.96, 1.77, -0.02], [13.399, 54.93, 2.23, 0.02], [13.792, 49.31, 1.86, -0.19],
  [20.69, 45.28, 1.25, 0.09], [20.37, 40.26, 2.23, 0.68], [18.616, 38.78, 0.03, 0.0], [10.139, 11.97, 1.35, -0.11], [9.46, -8.66, 1.98, 1.44],
];

const LAT = (36.17 * Math.PI) / 180;
/** Local star time (hours): a December evening, Orion well up in the east. */
const STAR_TIME = 2.5;
/** The compass bearing you face as you step out of the door. */
const DOOR_BEARING = (116 * Math.PI) / 180;

/** Where a star stands in the club's own directions (+x is straight out of the door). */
export function starDirection(ra: number, dec: number): [number, number, number] {
  const h = ((STAR_TIME - ra) * Math.PI) / 12;
  const d = (dec * Math.PI) / 180;
  const up = Math.sin(d) * Math.sin(LAT) + Math.cos(d) * Math.cos(LAT) * Math.cos(h);
  const north = Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.sin(LAT) * Math.cos(h);
  const east = -Math.cos(d) * Math.sin(h);
  const bearing = Math.atan2(east, north) - DOOR_BEARING;
  const flat = Math.hypot(north, east);
  return [Math.cos(bearing) * flat, up, Math.sin(bearing) * flat];
}

/** Star colours, from blue white through sunlight yellow to deep orange. */
function starColour(bv: number, out: THREE.Color): THREE.Color {
  const t = Math.min(1, Math.max(0, (bv + 0.25) / 2));
  if (t < 0.3) return out.setRGB(0.7 + t, 0.82 + t * 0.6, 1.0);
  if (t < 0.6) return out.setRGB(1.0, 1.0 - (t - 0.3) * 0.45, 1.0 - (t - 0.3) * 1.25);
  return out.setRGB(1.0, 0.865 - (t - 0.6) * 0.75, 0.625 - (t - 0.6) * 1.05);
}

const POLE = starDirection(12.857, 27.13);
const CENTRE = starDirection(17.761, -28.94);

export function starField(low: boolean): THREE.BufferGeometry {
  const rand = seededRandom(1977);
  const pos: number[] = [];
  const col: number[] = [];
  const info: number[] = [];
  const c = new THREE.Color();
  const add = (d: readonly [number, number, number], mag: number, bv: number) => {
    if (d[1] < 0.01) return;
    starColour(bv, c);
    pos.push(d[0] * 90, d[1] * 90, d[2] * 90);
    col.push(c.r, c.g, c.b);
    info.push(mag, rand());
  };
  for (const [ra, dec, mag, bv] of BRIGHT) add(starDirection(ra, dec), mag, bv);
  const want = low ? 1500 : 4200;
  let made = 0;
  while (made < want) {
    const y = rand();
    const a = rand() * Math.PI * 2;
    const f = Math.sqrt(1 - y * y);
    const d: [number, number, number] = [Math.cos(a) * f, y, Math.sin(a) * f];
    // far more of them along the Milky Way
    const lat = Math.asin(d[0] * POLE[0] + d[1] * POLE[1] + d[2] * POLE[2]);
    if (rand() > 0.3 + 0.7 * Math.exp(-(lat * lat) / 0.05)) continue;
    // each step fainter has about three times as many stars
    const mag = 3.3 + 3.1 * Math.pow(rand(), 0.36);
    add(d, mag, -0.2 + 1.7 * Math.pow(rand(), 1.4));
    made++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  return g;
}

export function starMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 }, dpr: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute vec2 info; uniform float t; uniform float dpr;
      varying vec3 vC; varying float vB; varying float vS;
      void main() {
        float flux = pow(10.0, -0.4 * (info.x - 2.0));
        float high = clamp(normalize(position).y, 0.0, 1.0);
        // air near the horizon dims stars, warms them and makes them shimmer
        float air = smoothstep(0.03, 0.42, high);
        float s = info.y * 100.0;
        float shimmer = 1.0 + (0.10 + 0.30 * (1.0 - air)) * (sin(t * (3.1 + info.y * 4.0) + s) * 0.6 + sin(t * (7.7 + info.y * 5.0) + s * 1.7) * 0.4);
        float core = 1.6 + 1.5 * pow(flux, 0.30);
        float size = (info.x < 2.7 ? core * 3.6 : core * 1.55) * dpr;
        vS = size / (core * dpr);
        vB = min(pow(flux, 0.52) * 2.1, 6.5) * shimmer * (0.10 + 0.90 * air);
        vC = mix(color * vec3(1.0, 0.86, 0.70), color, air);
        gl_PointSize = size;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC; varying float vB; varying float vS;
      void main() {
        float r = length(gl_PointCoord - 0.5) * vS;
        float core = exp(-r * r * 7.5);
        // only bright stars have a glow round them
        float glow = vS > 2.0 ? 0.09 * exp(-r * r * 0.9) * smoothstep(1.8, 0.9, r) : 0.0;
        float a = core + glow;
        // a bright star's heart burns white; its colour shows at the edge
        vec3 c = mix(vC, vec3(1.0), core * core * clamp(vB * 0.3, 0.0, 0.6));
        gl_FragColor = vec4(c * vB * a, a);
      }`,
  });
}

export const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
`;

export function skyMaterial(): THREE.ShaderMaterial {
  const n = new THREE.Vector3(...POLE).normalize();
  // measured from the side away from the galaxy's centre, so the join is below the horizon
  const x = new THREE.Vector3(...CENTRE).normalize().negate();
  const y = new THREE.Vector3().crossVectors(n, x).normalize();
  const moon = new THREE.Vector3(-0.42, 0.52, -0.66).normalize();
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      t: { value: 0 }, shoot: { value: -1 },
      gx: { value: x }, gy: { value: y }, gn: { value: n }, moon: { value: moon },
    },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float t; uniform float shoot; uniform vec3 gx; uniform vec3 gy; uniform vec3 gn; uniform vec3 moon; varying vec3 d;
      ${NOISE}
      void main() {
        vec3 r = normalize(d);
        float y = r.y;
        // the last light, low ahead and to the right, past the fence
        float sun = dot(normalize(vec2(r.x, r.z)), normalize(vec2(1.0, 0.42)));
        float warm = pow(max(sun * 0.5 + 0.5, 0.0), 3.4);
        vec3 zenith = vec3(0.0065, 0.012, 0.048);
        vec3 mid = vec3(0.026, 0.034, 0.135);
        vec3 band = mix(vec3(0.085, 0.075, 0.215), vec3(0.46, 0.16, 0.265), warm);
        vec3 low = mix(vec3(0.12, 0.105, 0.23), vec3(1.10, 0.44, 0.175), warm);
        vec3 c = mix(low, band, smoothstep(0.03, 0.17, y));
        c = mix(c, mid, smoothstep(0.12, 0.36, y));
        c = mix(c, zenith, smoothstep(0.24, 0.8, y));

        // the Milky Way: a soft uneven band, split by dark dust
        float lat = asin(clamp(dot(r, gn), -1.0, 1.0));
        float lon = atan(dot(r, gy), dot(r, gx));
        float cloud = fbm(vec2(lon * 2.4, lat * 5.0) + 20.0);
        float knots = fbm(vec2(lon * 6.5, lat * 13.0) + 41.0);
        float dust = smoothstep(0.42, 0.72, fbm(vec2(lon * 4.2, lat * 15.0) + 63.0)) * exp(-lat * lat / 0.006);
        float way = exp(-lat * lat / (0.022 + 0.03 * cloud)) * (0.35 + 1.1 * cloud * knots * 1.6) * (1.0 - 0.72 * dust);
        c += way * smoothstep(0.10, 0.5, y) * vec3(0.060, 0.062, 0.088);

        // long thin clouds that catch the last light
        vec2 cp = r.xz / (max(y, 0.0) + 0.16);
        float cl = smoothstep(0.55, 0.9, fbm(cp * vec2(0.62, 1.9) + vec2(t * 0.005, 0.0)));
        cl *= smoothstep(0.03, 0.12, y) * (1.0 - smoothstep(0.2, 0.42, y));
        c = mix(c, mix(vec3(0.055, 0.05, 0.13), vec3(0.72, 0.25, 0.27), warm), cl * 0.5);

        // a crescent moon, with earthshine on its dark side and a little haze round it
        float R = 0.034;
        vec3 mr = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
        vec3 mu = cross(mr, moon);
        vec2 q = vec2(dot(r, mr), dot(r, mu)) / R;
        float front = step(0.0, dot(r, moon));
        float q2 = dot(q, q);
        if (q2 < 1.1 && front > 0.5) {
          vec3 n3 = vec3(q, sqrt(max(1.0 - q2, 0.0)));
          float lit = smoothstep(-0.02, 0.22, dot(n3, normalize(vec3(0.80, -0.36, -0.48))));
          float sea = 0.72 + 0.42 * fbm(q * 2.3 + 3.0) - 0.22 * smoothstep(0.5, 0.75, fbm(q * 1.4 + 8.0));
          float edge = smoothstep(1.0, 0.93, sqrt(q2));
          c = mix(c, vec3(0.030, 0.036, 0.062) * sea + lit * sea * vec3(2.3, 2.15, 1.8), edge);
        }
        c += front * exp(-length(q) * 0.62) * vec3(0.10, 0.105, 0.135) + front * exp(-length(q) * 0.16) * vec3(0.012, 0.014, 0.024);

        // now and then, a shooting star
        if (shoot >= 0.0 && shoot < 1.0) {
          vec3 a = normalize(vec3(0.55, 0.62, -0.5)), b = normalize(vec3(0.9, 0.34, 0.1));
          vec3 head = normalize(mix(a, b, shoot));
          vec3 dir = normalize(b - a);
          vec3 s = r - head;
          float back = dot(s, -dir);
          float side = length(s + dir * back);
          float tail = smoothstep(0.24, 0.0, back) * step(0.0, back);
          c += smoothstep(0.0030 * (0.3 + tail), 0.0, side) * tail * tail * sin(shoot * 3.14) * vec3(2.4, 2.5, 2.7);
        }

        // desert mountains on the horizon
        float a2 = atan(-r.z, -r.x);
        float ridge = 0.030 + 0.045 * fbm(vec2(a2 * 3.0 + 14.0, 0.5)) + 0.018 * fbm(vec2(a2 * 14.0 + 50.0, 3.0));
        c = mix(vec3(0.022, 0.02, 0.055), c, smoothstep(ridge - 0.002, ridge + 0.002, y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
