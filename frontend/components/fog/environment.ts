import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundTexture, mistTexture, mulberry32, puffTexture } from "./textures";

type Uniform = { value: number };

function swayMaterial(
  color: THREE.ColorRepresentation,
  uTime: Uniform,
  strength: number,
  speed: number,
  side: THREE.Side = THREE.FrontSide
) {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.95,
    metalness: 0,
    side,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uStrength = { value: strength };
    shader.uniforms.uSpeed = { value: speed };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nuniform float uStrength;\nuniform float uSpeed;"
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float swH = max(position.y, 0.0);
        float swPh = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
        float swGust = 0.65 + 0.35 * sin(uTime * 0.4 + swPh * 0.15);
        float swW = sin(uTime * uSpeed + swPh) + 0.5 * sin(uTime * uSpeed * 2.3 + swPh * 1.7);
        float swK = swH * swH * uStrength * swGust;
        transformed.x += swW * swK;
        transformed.z += cos(uTime * uSpeed * 0.85 + swPh) * swK * 0.5;`
      );
  };

  return mat;
}

function pineGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.28, 12, 6);

  trunk.translate(0, 6, 0);
  parts.push(trunk);

  const tiers = 9;

  for (let i = 0; i < tiers; i++) {
    const k = i / (tiers - 1);
    const r = 2.5 * (1 - k * 0.86);
    const h = 3.6 - k * 1.5;
    const y = 2.2 + k * 8.4;

    const cone = new THREE.ConeGeometry(r, h, 11, 2);
    const p = cone.attributes.position;

    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        yy = p.getY(j),
        z = p.getZ(j);

      const rad = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const rag =
        1 +
        0.22 * Math.sin(ang * 5 + i * 1.7) +
        0.12 * Math.sin(ang * 11 + i * 3.1);

      const droop = (rad / r) * 0.35;

      p.setXYZ(j, x * rag, yy - droop, z * rag);
    }

    cone.computeVertexNormals();
    cone.translate(0, y + h / 2, 0);
    parts.push(cone);
  }

  return mergeGeometries(parts)!;
}

function bareTreeGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(11);

  const trunk = new THREE.CylinderGeometry(0.07, 0.3, 9, 5);
  trunk.translate(0, 4.5, 0);
  parts.push(trunk);

  for (let i = 0; i < 8; i++) {
    const len = 2.2 + rnd() * 2.6;
    const b = new THREE.CylinderGeometry(0.02, 0.07, len, 4);

    b.translate(0, len / 2, 0);
    b.rotateZ(0.6 + rnd() * 0.7);
    b.rotateY(rnd() * Math.PI * 2);
    b.translate(0, 3 + rnd() * 5.4, 0);

    parts.push(b);
  }

  return mergeGeometries(parts)!;
}

function bushGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(5);

  for (let i = 0; i < 7; i++) {
    const g = new THREE.IcosahedronGeometry(0.3 + rnd() * 0.28, 2);
    const p = g.attributes.position;

    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j);

      const d =
        1 +
        0.28 *
          Math.sin(x * 9 + z * 7 + i) *
          Math.cos(y * 8 + i * 2);

      p.setXYZ(j, x * d, y * d, z * d);
    }

    g.computeVertexNormals();
    g.scale(1, 0.8, 1);

    const ang = rnd() * Math.PI * 2,
      rr = rnd() * 0.55;

    g.translate(
      Math.cos(ang) * rr,
      0.3 + rnd() * 0.45,
      Math.sin(ang) * rr
    );

    parts.push(g);
  }

  return mergeGeometries(parts)!;
}

function grassGeometry() {
  const rnd = mulberry32(3);
  const pos: number[] = [];
  const nor: number[] = [];

  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.3;
    const h = 0.35 + rnd() * 0.5;
    const lean = (rnd() - 0.5) * 0.4;

    const bx = Math.cos(a) * r,
      bz = Math.sin(a) * r;

    const dx = Math.cos(a + 1.57) * 0.018,
      dz = Math.sin(a + 1.57) * 0.018;

    pos.push(
      bx - dx,
      0,
      bz - dz,
      bx + dx,
      0,
      bz + dz,
      bx + Math.cos(a) * lean,
      h,
      bz + Math.sin(a) * lean
    );

    for (let k = 0; k < 3; k++) {
      nor.push(0, 1, 0);
    }
  }

  const g = new THREE.BufferGeometry();

  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));

  return g;
}

export interface Environment {
  update(dt: number, t: number): void;
  dispose(): void;
}

export function buildEnvironment(
  scene: THREE.Scene,
  q: number
): Environment {
  const uTime: Uniform = { value: 0 };
  const rnd = mulberry32(42);

  const root = new THREE.Group();
  scene.add(root);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => (
    disposables.push(d),
    d
  );

  const blocked = (x: number, z: number) =>
    x < -2.5 && x > -17 && z > 5 && z < 36;

  const sightLine = (x: number, z: number) =>
    x > -6 && x < -1.5 && z > -45 && z < 18;

  const gTex = keep(groundTexture());
  gTex.repeat.set(36, 70);

  const ground = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(320, 620)),
    keep(
      new THREE.MeshStandardMaterial({
        map: gTex,
        color: 0x121c2a,
        roughness: 1,
        metalness: 0,
      })
    )
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -200);
  root.add(ground);

  const trackLen = 560,
    trackZ = -210;

  const ballast = new THREE.Mesh(
    keep(new THREE.BoxGeometry(3.4, 0.22, trackLen)),
    keep(
      new THREE.MeshStandardMaterial({
        color: 0x0d141d,
        roughness: 1,
      })
    )
  );

  ballast.position.set(0, 0.11, trackZ);
  root.add(ballast);

  const railMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x4a5566,
      roughness: 0.3,
      metalness: 0.85,
    })
  );

  const railGeo = keep(new THREE.BoxGeometry(0.11, 0.16, trackLen));

  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, railMat);

    rail.position.set(sx * 0.7175, 0.3, trackZ);
    root.add(rail);
  }

  const sleeperCount = Math.floor(trackLen / 0.62);

  const sleepers = new THREE.InstancedMesh(
    keep(new THREE.BoxGeometry(2.5, 0.12, 0.26)),
    keep(
      new THREE.MeshStandardMaterial({
        color: 0x17120e,
        roughness: 1,
      })
    ),
    sleeperCount
  );

  const dummy = new THREE.Object3D();

  for (let i = 0; i < sleeperCount; i++) {
    dummy.position.set(
      0,
      0.2,
      trackZ + trackLen / 2 - i * 0.62
    );

    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }

  sleepers.frustumCulled = false;
  root.add(sleepers);

  const col = new THREE.Color();

  const scatter = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    place: () =>
      | {
          x: number;
          z: number;
          s: number;
          sy?: number;
          low?: boolean;
        }
      | null,
    hue: [number, number, number]
  ) => {
    const mesh = new THREE.InstancedMesh(
      keep(geo),
      keep(mat),
      count
    );

    let n = 0;

    for (let i = 0; i < count * 3 && n < count; i++) {
      const p = place();

      if (!p || blocked(p.x, p.z) || (p.low && sightLine(p.x, p.z))) {
        continue;
      }

      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(p.s, p.sy ?? p.s, p.s);
      dummy.updateMatrix();

      mesh.setMatrixAt(n, dummy.matrix);

      mesh.setColorAt(
        n,
        col.setHSL(
          hue[0] + (rnd() - 0.5) * 0.04,
          hue[1],
          hue[2] + rnd() * 0.03
        )
      );

      n++;
    }

    mesh.count = n;
    mesh.frustumCulled = false;
    root.add(mesh);
  };

  const side = () => (rnd() < 0.5 ? -1 : 1);

  scatter(
    pineGeometry(),
    swayMaterial(0xffffff, uTime, 0.0032, 0.9),
    Math.round(230 * q),
    () => ({
      x: side() * (9 + Math.pow(rnd(), 1.6) * 70),
      z: 50 - rnd() * 330,
      s: 0.8 + rnd() * 0.7,
    }),
    [0.58, 0.3, 0.014]
  );

  scatter(
    bareTreeGeometry(),
    swayMaterial(0xffffff, uTime, 0.0055, 0.75),
    Math.round(70 * q),
    () => ({
      x: side() * (8 + rnd() * 50),
      z: 40 - rnd() * 280,
      s: 0.8 + rnd() * 0.7,
    }),
    [0.6, 0.25, 0.03]
  );

  scatter(
    bushGeometry(),
    swayMaterial(0xffffff, uTime, 0.22, 1.5),
    Math.round(200 * q),
    () => ({
      x: side() * (4.2 + Math.pow(rnd(), 1.4) * 22),
      z: 40 - rnd() * 260,
      s: 0.6 + rnd() * 0.8,
      low: true,
    }),
    [0.56, 0.28, 0.02]
  );

  scatter(
    grassGeometry(),
    swayMaterial(0xffffff, uTime, 0.55, 2.0, THREE.DoubleSide),
    Math.round(2600 * q),
    () => ({
      x: side() * (2.3 + rnd() * 11),
      z: 40 - rnd() * 150,
      s: 0.8 + rnd() * 0.7,
      low: true,
    }),
    [0.55, 0.25, 0.035]
  );

  const mists: THREE.Texture[] = [];

  [0, 1].forEach((i) => {
    const tex = keep(mistTexture(7 + i * 13));

    tex.repeat.set(5 + i * 2, 9 + i * 3);
    mists.push(tex);

    const plane = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(240, 460)),
      keep(
        new THREE.MeshBasicMaterial({
          map: tex,
          color: 0x4d6b99,
          transparent: true,
          opacity: 0.2 - i * 0.04,
          depthWrite: false,
        })
      )
    );

    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, 0.9 + i * 1.1, -150);
    plane.renderOrder = 2;

    root.add(plane);
  });

  const puffTex = keep(puffTexture());

  const puffs: {
    s: THREE.Sprite;
    x0: number;
    sp: number;
    ph: number;
  }[] = [];

  for (let i = 0; i < Math.round(11 * q + 2); i++) {
    const s = new THREE.Sprite(
      keep(
        new THREE.SpriteMaterial({
          map: puffTex,
          color: 0x3a5886,
          transparent: true,
          opacity: 0.1 + rnd() * 0.07,
          depthWrite: false,
          fog: false,
        })
      )
    );

    const sc = 26 + rnd() * 26;

    s.scale.set(sc, sc * 0.55, 1);

    const x0 = (rnd() - 0.5) * 40;

    s.position.set(
      x0,
      1.2 + rnd() * 4,
      20 - rnd() * 150
    );

    s.renderOrder = 3;
    root.add(s);

    puffs.push({
      s,
      x0,
      sp: 0.05 + rnd() * 0.08,
      ph: rnd() * 6.28,
    });
  }

  return {
    update(_dt, t) {
      uTime.value = t;

      mists[0].offset.set(t * 0.004, t * 0.006);
      mists[1].offset.set(-t * 0.003, t * 0.0045);

      for (const p of puffs) {
        p.s.position.x =
          p.x0 + Math.sin(t * p.sp + p.ph) * 7;
      }
    },

    dispose() {
      scene.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}