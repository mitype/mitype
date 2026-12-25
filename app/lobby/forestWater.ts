// The river and the lagoon.
//
// Everything around the water really is mirrored in it: the scene is drawn a
// second time from below the surface, and moving ripples bend that picture and
// stretch its lights into long streaks, the way they look on real water at
// night. Near the banks you can see down to the stones; further out it drops
// away to deep blue. Glowing plants light the water they stand beside.

import * as THREE from 'three';
import { FALLS, FOREST, RIVER_LINE, UNDERPASSES, WATER_Y, land, shore } from './forestLayout';
import { AIR, AIR_GLSL, FOREST_LAYER, GlowField, MIRROR_LAYER, type Gathered } from './forestKit';
import { NOISE } from './gardenSky';
import { tileNoise } from './gardenTextures';

/** Ripples that tile: slope across, slope along, and height. */
function rippleTexture(): THREE.DataTexture {
  const S = 256;
  const h = new Float32Array(S * S);
  const soft = tileNoise(S, 5, 5, 311);
  const cross = tileNoise(S, 9, 4, 312, 0.45);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    // crests are sharper than troughs
    const a = 1 - Math.abs(soft[p] * 2 - 1);
    const b = 1 - Math.abs(cross[p] * 2 - 1);
    h[p] = a * a * 0.62 + b * b * 0.38;
  }
  const d = new Uint8Array(S * S * 4);
  const at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = (y * S + x) * 4;
    d[p] = Math.min(255, Math.max(0, 128 + (at(x + 1, y) - at(x - 1, y)) * 900));
    d[p + 1] = Math.min(255, Math.max(0, 128 + (at(x, y + 1) - at(x, y - 1)) * 900));
    d[p + 2] = h[y * S + x] * 255;
    d[p + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const COVERED = UNDERPASSES.map((u) => RIVER_LINE.slice(u.from, u.to + 1));
const covered = (x: number, z: number) => COVERED.some((v) => v.some((p) => Math.hypot(p.x - x, p.z - z) < p.w));

/** A map of the whole water: how deep it is, and the light that glowing things pour into it. */
function* bedTexture(field: GlowField, low: boolean): Generator<void, { glow: THREE.DataTexture; depth: THREE.DataTexture }> {
  const W = low ? 192 : 320;
  const H = Math.round((W * (FOREST.z1 - FOREST.z0)) / (FOREST.x1 - FOREST.x0));
  const glow = new Uint16Array(W * H * 4);
  const depth = new Uint8Array(W * H * 4);
  const got: Gathered = { ar: 0, ag: 0, ab: 0, lr: 0, lg: 0, lb: 0, dx: 0, dy: 0, dz: 0 };
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (i === 0 && j % 5 === 4) yield;
    const x = FOREST.x0 + ((i + 0.5) / W) * (FOREST.x1 - FOREST.x0);
    const z = FOREST.z0 + ((j + 0.5) / H) * (FOREST.z1 - FOREST.z0);
    const p = (j * W + i) * 4;
    const s = shore(x, z);
    if (s > 1.5) { glow[p + 3] = half(1); depth[p] = 0; depth[p + 3] = 255; continue; }
    field.at(x, WATER_Y + 0.1, z, got);
    glow[p] = half(got.ar + got.lr * 0.8); glow[p + 1] = half(got.ag + got.lg * 0.8); glow[p + 2] = half(got.ab + got.lb * 0.8); glow[p + 3] = half(1);
    depth[p] = Math.max(0, Math.min(255, ((WATER_Y - land(x, z)) / 1.4) * 255));
    // the way it flows: away from the nearest waterfall
    let foam = 0;
    for (const f of FALLS) foam = Math.max(foam, 1 - Math.hypot(f.x + Math.sin(f.r) * 1.2 - x, f.z + Math.cos(f.r) * 1.2 - z) / (f.w * 1.15));
    depth[p + 1] = Math.max(0, foam) * 255;
    depth[p + 2] = Math.max(0, Math.min(255, (-s / 4) * 255));
    // under rock or roots: no moon reaches the water
    depth[p + 3] = covered(x, z) ? 0 : 255;
  }
  const make = (d: Uint16Array | Uint8Array, type: THREE.TextureDataType) => {
    const t = new THREE.DataTexture(d as unknown as BufferSource & Uint8Array<ArrayBuffer>, W, H, THREE.RGBAFormat, type);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  return { glow: make(glow, THREE.HalfFloatType), depth: make(depth, THREE.UnsignedByteType) };
}

export interface Water { mesh: THREE.Mesh; reflect: (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void; dispose: () => void }

export function* buildWater(field: GlowField, low: boolean): Generator<void, Water> {
  const ripple = rippleTexture();
  yield;
  const bed = yield* bedTexture(field, low);
  const S = low ? 448 : 1024;
  // (on a computer, the same kind of picture as the main one: the graphics card prepares each plant once, not twice)
  const target = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: low ? 0 : 4 });
  const mirror = new THREE.Matrix4();
  const material = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      ...AIR, ripple: { value: ripple }, glowMap: { value: bed.glow }, bedMap: { value: bed.depth }, mirrorMap: { value: target.texture }, mirror: { value: mirror },
      area: { value: new THREE.Vector4(FOREST.x0, FOREST.z0, 1 / (FOREST.x1 - FOREST.x0), 1 / (FOREST.z1 - FOREST.z0)) },
    },
    defines: { TAPS: low ? 3 : 7 },
    vertexShader: /* glsl */ `
      uniform mat4 mirror; varying vec3 vP; varying vec4 vM;
      void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vM = mirror * p; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${AIR_GLSL}
      uniform sampler2D ripple; uniform sampler2D glowMap; uniform sampler2D bedMap; uniform sampler2D mirrorMap; uniform vec4 area;
      varying vec3 vP; varying vec4 vM;
      vec3 slope(vec2 p) {
        vec2 drift = vec2(t * 0.020, t * 0.013);
        vec3 a = texture2D(ripple, p * 0.085 + drift).xyz;
        vec3 b = texture2D(ripple, vec2(-p.y, p.x) * 0.21 - drift * 1.9).xyz;
        vec3 c = texture2D(ripple, p * 0.62 + drift * vec2(-3.1, 3.7)).xyz;
        vec2 s = (a.xy - 0.5) * 0.40 + (vec2(b.y, -b.x) - vec2(0.5, -0.5)) * 0.34 + (c.xy - 0.5) * 0.26;
        return vec3(s, a.z * 0.5 + b.z * 0.3 + c.z * 0.2);
      }
      void main() {
        arrive();
        vec2 uvw = (vP.xz - area.xy) * area.zw;
        vec4 bed = texture2D(bedMap, uvw);
        float deep = bed.r; float foamy = bed.g;
        if (deep < 0.004) discard;
        vec3 eye = cameraPosition - vP;
        float dist = length(eye); vec3 V = eye / dist;
        vec3 w = slope(vP.xz);
        float calm = 1.0 - smoothstep(18.0, 70.0, dist) * 0.72;
        vec2 sl = w.xy * calm * (1.0 + foamy * 3.0);
        vec3 N = normalize(vec3(-sl.x * 0.62, 1.0, -sl.y * 0.62));
        float nv = max(dot(N, V), 0.0);
        float fres = 0.055 + 0.945 * pow(clamp(1.0 - nv, 0.0, 1.0), 4.2);
        // what the surface mirrors: bent by the ripples, smeared toward you
        vec2 m = vM.xy / vM.w;
        vec2 bend = sl * (0.075 + 0.55 / (dist + 5.0));
        vec3 refl = vec3(0.0); float sum = 0.0;
        for (int i = 0; i < TAPS; i++) {
          float k = (float(i) + 0.5) / float(TAPS) - 0.5;
          float wt = 1.0 - abs(k) * 1.5;
          vec2 q = m + bend + vec2(sl.x * 0.012, 0.030) * k * (0.35 + abs(sl.y) * 5.0);
          refl += min(texture2D(mirrorMap, clamp(q, 0.002, 0.998)).rgb, vec3(3.0)) * wt; sum += wt;
        }
        refl /= sum;
        // looking down into it: the bed near the bank, then deep blue
        vec2 bp = vP.xz - V.xz / max(V.y, 0.25) * deep * 0.55 + sl * 0.22;
        vec3 pour = texture2D(glowMap, uvw + sl * 0.004).rgb;
        float stones = vn(bp * 3.1) * 0.5 + vn(bp * 8.0) * 0.35 + vn(bp * 21.0) * 0.15;
        vec3 floorC = mix(vec3(0.030, 0.040, 0.034), vec3(0.150, 0.155, 0.120), smoothstep(0.3, 0.75, stones));
        // light bent by the ripples dances on the bed
        float c1 = texture2D(ripple, bp * 0.33 + t * 0.017).z, c2 = texture2D(ripple, vec2(bp.y, -bp.x) * 0.29 - t * 0.021).z;
        float dance = pow(smoothstep(0.42, 0.95, min(c1, c2) * 1.5), 2.0) * 2.4;
        float clear = exp(-deep * 5.2);
        vec3 water = floorC * (pour * (0.65 + dance) + moon * 0.05 * (0.5 + dance)) * clear;
        // glow scatters in the water itself, mostly toward you where a crest is thin
        vec3 body = vec3(0.0045, 0.018, 0.036) + pour * vec3(0.10, 0.17, 0.19) * (0.35 + 1.5 * w.z * w.z);
        water += body * (1.0 - clear * 0.6);
        vec3 c = mix(water, refl, fres * 0.96);
        // moonlight breaks into points on the crests
        vec3 H = normalize(moonDir + V);
        vec2 fine = (texture2D(ripple, vP.xz * 1.9 + t * vec2(0.05, -0.04)).xy - 0.5) * 0.55 + (texture2D(ripple, vP.zx * 4.3 - t * 0.07).xy - 0.5) * 0.4;
        float glint = pow(max(dot(normalize(vec3(-sl.x * 1.1 - fine.x, 1.0, -sl.y * 1.1 - fine.y)), H), 0.0), 900.0);
        c += bed.a * moon * min(glint * 2.4, 1.0) * smoothstep(70.0, 12.0, dist) * (0.45 + 0.55 * smoothstep(2.0, 9.0, dist));
        // white water under the falls, and a thin bright line where water meets land
        vec2 fp = vP.xz + sl * 0.5; float boil = vn(fp * 3.2 + t * vec2(0.55, 0.4)) * 0.5 + vn(fp * 9.0 - t * vec2(0.8, -0.6)) * 0.3 + vn(fp * 24.0 + t * 1.1) * 0.2;
        // lace: thin foam round dark holes, breaking up as it drifts away
        float lace = 1.0 - smoothstep(0.03, 0.16, abs(boil - 0.5)); 
        float churn = smoothstep(0.62, 1.05, foamy * 1.1 + boil * 0.42 * step(0.01, foamy)) * smoothstep(0.32, 0.72, boil);
        float web = lace * smoothstep(0.05, 0.6, foamy) * (0.4 + 0.6 * smoothstep(0.35, 0.65, vn(fp * 1.4 + t * 0.2)));
        c = mix(c, vec3(0.13, 0.26, 0.37) + pour * 0.25, min(churn * 0.62 + web * 0.26, 0.7));
        float lap = smoothstep(0.075, 0.0, abs(deep - 0.05 - 0.02 * sin(t * 0.8 + vP.x * 1.7 + vP.z * 1.3))) * smoothstep(0.35, 0.8, vn(vP.xz * 7.0 + t * 0.12));
        c += (pour * 0.16 + vec3(0.006, 0.012, 0.022)) * lap;
        c = throughAir(c, vP, cameraPosition);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const geo = new THREE.PlaneGeometry(FOREST.x1 - FOREST.x0, FOREST.z1 - FOREST.z0, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set((FOREST.x0 + FOREST.x1) / 2, WATER_Y, (FOREST.z0 + FOREST.z1) / 2);
  mesh.updateMatrixWorld();

  // the view from below the surface
  const under = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const normal = new THREE.Vector3(0, 1, 0);
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const eyeAt = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const here = new THREE.Vector3();
  under.layers.set(0);
  under.layers.enable(FOREST_LAYER);
  under.layers.enable(MIRROR_LAYER);
  const reflect: Water['reflect'] = (gl, scene, camera) => {
    here.copy(mesh.position);
    eyeAt.setFromMatrixPosition(camera.matrixWorld);
    if (eyeAt.y < WATER_Y) return;
    view.subVectors(here, eyeAt).reflect(normal).negate().add(here);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(eyeAt);
    goal.subVectors(here, look).reflect(normal).negate().add(here);
    under.position.copy(view);
    under.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    under.lookAt(goal);
    under.near = camera.near; under.far = camera.far;
    under.updateMatrixWorld();
    under.projectionMatrix.copy(camera.projectionMatrix);
    mirror.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    // cut away everything under the surface
    plane.setFromNormalAndCoplanarPoint(normal, here).applyMatrix4(under.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = under.projectionMatrix;
    q.x = (Math.sign(clip.x) + p.elements[8]) / p.elements[0];
    q.y = (Math.sign(clip.y) + p.elements[9]) / p.elements[5];
    q.z = -1; q.w = (1 + p.elements[10]) / p.elements[14];
    clip.multiplyScalar(2 / clip.dot(q));
    p.elements[2] = clip.x; p.elements[6] = clip.y; p.elements[10] = clip.z + 1; p.elements[14] = clip.w;
    const before = gl.getRenderTarget();
    const auto = gl.autoClear;
    gl.setRenderTarget(target);
    gl.autoClear = true;
    gl.clear();
    gl.render(scene, under);
    gl.setRenderTarget(before);
    gl.autoClear = auto;
  };
  return { mesh, reflect, dispose: () => { geo.dispose(); material.dispose(); ripple.dispose(); bed.glow.dispose(); bed.depth.dispose(); target.dispose(); } };
}
