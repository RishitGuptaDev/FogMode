import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { glowTexture, mulberry32, streakTexture } from "./textures";

type Bucket = "body" | "trim" | "dark" | "glass";

export interface Train {
  group: THREE.Group;
  update(
    distance: number,
    speed: number,
    t: number,
    camera: THREE.Camera
  ): void;
  dispose(): void;
}

const WHEEL_R = 0.48;
const GAUGE_HALF = 0.7175;

function makeBeam(
  length: number,
  halfAngle: number,
  mat: THREE.ShaderMaterial
) {
  const geo = new THREE.ConeGeometry(
    Math.tan(halfAngle) * length,
    length,
    28,
    1,
    true
  );

  geo.translate(0, -length / 2, 0);
  geo.rotateX(-Math.PI / 2);

  const m = new THREE.Mesh(geo, mat);

  m.renderOrder = 4;
  m.frustumCulled = false;

  return m;
}

export function buildTrain(coachCount = 6): Train {
  const group = new THREE.Group();

  const disposables: { dispose(): void }[] = [];

  const keep = <T extends { dispose(): void }>(d: T) => (
    disposables.push(d),
    d
  );

  const buckets: Record<Bucket, THREE.BufferGeometry[]> = {
    body: [],
    trim: [],
    dark: [],
    glass: [],
  };

  const wheelPos: THREE.Vector3[] = [];
  const windows: THREE.Matrix4[] = [];

  const add = (
    k: Bucket,
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number
  ) => {
    g.translate(x, y, z);
    buckets[k].push(g);
  };

  const box = (
    k: Bucket,
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number
  ) => add(k, new THREE.BoxGeometry(w, h, l), x, y, z);

  const rod = (
    k: Bucket,
    r: number,
    len: number,
    x: number,
    y: number,
    z: number
  ) => add(k, new THREE.CylinderGeometry(r, r, len, 8), x, y, z);

  const bogie = (
    zc: number,
    axles: number[],
    half: number
  ) => {
    for (const sx of [-1, 1]) {
      box("dark", 0.14, 0.32, half * 2, sx * 1.0, 0.8, zc);
    }

    box("dark", 2.1, 0.26, 1.0, 0, 0.9, zc);

    for (const dz of axles) {
      const ax = new THREE.CylinderGeometry(0.06, 0.06, 1.7, 6);

      ax.rotateZ(Math.PI / 2);
      add("dark", ax, 0, WHEEL_R, zc + dz);

      box("dark", 0.9, 0.5, 0.7, 0, 0.62, zc + dz);

      for (const sx of [-1, 1]) {
        wheelPos.push(
          new THREE.Vector3(
            sx * GAUGE_HALF,
            WHEEL_R,
            zc + dz
          )
        );
      }
    }
  };

  box("dark", 3.1, 0.55, 20, 0, 1.15, -10);
  box("dark", 3.0, 0.85, 0.9, 0, 0.95, -0.45);
  box("body", 3.0, 2.3, 3.2, 0, 2.45, -1.6);
  box("body", 3.1, 3.3, 4.0, 0, 2.95, -5.2);
  box("body", 2.9, 3.0, 12.6, 0, 2.8, -13.5);
  box("dark", 3.3, 0.18, 4.4, 0, 4.67, -5.2);
  box("dark", 2.5, 0.5, 4.2, 0, 4.55, -17.6);

  for (let i = 0; i < 3; i++) {
    add(
      "dark",
      new THREE.CylinderGeometry(0.8, 0.8, 0.18, 14),
      0,
      4.88,
      -16.1 - i * 1.4
    );
  }

  rod("dark", 0.2, 0.8, 0.6, 4.7, -9.2);
  box("trim", 3.12, 0.2, 19.95, 0, 3.1, -10);
  box("dark", 1.4, 0.6, 0.08, 0, 1.9, 0.03);
  box("trim", 0.7, 0.28, 0.06, 0, 3.4, 0.04);

  for (const sx of [-1, 1]) {
    rod("trim", 0.03, 2.1, sx * 1.2, 2.5, 0.1);

    box("glass", 0.06, 0.9, 1.4, sx * 1.56, 3.95, -4.6);
    box("glass", 0.06, 0.9, 1.0, sx * 1.56, 3.95, -6.4);
    box("glass", 1.25, 0.85, 0.06, sx * 0.8, 4.05, -3.2);

    for (let i = 0; i < 8; i++) {
      box(
        "dark",
        0.05,
        1.7,
        1.0,
        sx * 1.465,
        2.9,
        -8.3 - i * 1.4
      );
    }
  }

  box("dark", 2.4, 0.6, 5.6, 0, 0.62, -10);

  bogie(-4.8, [-1.6, 0, 1.6], 2.4);
  bogie(-15.2, [-1.6, 0, 1.6], 2.4);

  const coachLen = 24;
  const gap = 0.9;

  let z0 = -20 - gap;

  for (let c = 0; c < coachCount; c++) {
    box(
      "body",
      3.1,
      3.4,
      coachLen,
      0,
      2.9,
      z0 - coachLen / 2
    );

    const roof = new THREE.CylinderGeometry(
      1,
      1,
      coachLen,
      18
    );

    roof.rotateX(Math.PI / 2);
    roof.scale(1.55, 0.5, 1);

    add("body", roof, 0, 4.6, z0 - coachLen / 2);

    box(
      "trim",
      3.14,
      0.14,
      coachLen,
      0,
      2.0,
      z0 - coachLen / 2
    );

    box(
      "dark",
      2.7,
      0.5,
      19,
      0,
      1.1,
      z0 - coachLen / 2
    );

    box(
      "dark",
      2.5,
      3.1,
      gap,
      0,
      2.75,
      z0 + gap / 2
    );

    bogie(z0 - 3.5, [-1.25, 1.25], 2.0);
    bogie(z0 - coachLen + 3.5, [-1.25, 1.25], 2.0);

    for (const sx of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Matrix4().makeRotationY(
          sx * Math.PI / 2
        );

        m.setPosition(
          sx * 1.56,
          3.35,
          z0 - 2.1 - i * 1.75
        );

        windows.push(m);
      }
    }

    z0 -= coachLen + gap;
  }

  const length = -z0;

  const mats: Record<Bucket, THREE.MeshStandardMaterial> = {
    body: keep(
      new THREE.MeshStandardMaterial({
        color: 0x142544,
        roughness: 0.46,
        metalness: 0.35,
      })
    ),

    trim: keep(
      new THREE.MeshStandardMaterial({
        color: 0x8a8670,
        roughness: 0.6,
        metalness: 0.2,
      })
    ),

    dark: keep(
      new THREE.MeshStandardMaterial({
        color: 0x080c13,
        roughness: 0.75,
        metalness: 0.4,
      })
    ),

    glass: keep(
      new THREE.MeshStandardMaterial({
        color: 0x03060b,
        roughness: 0.12,
        metalness: 0.9,
        emissive: 0x3a2e12,
        emissiveIntensity: 0.7,
      })
    ),
  };

  (Object.keys(buckets) as Bucket[]).forEach((k) => {
    const merged = keep(mergeGeometries(buckets[k], false)!);

    buckets[k].forEach((g) => g.dispose());

    group.add(new THREE.Mesh(merged, mats[k]));
  });

  const rnd = mulberry32(21);

  const winMesh = new THREE.InstancedMesh(
    keep(new THREE.PlaneGeometry(1.1, 0.8)),
    keep(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    windows.length
  );

  const tint = new THREE.Color();

  windows.forEach((m, i) => {
    winMesh.setMatrixAt(i, m);

    const r = rnd();
    const b =
      r < 0.12 ? 0 :
      r < 0.32 ? 0.25 :
      r < 0.72 ? 0.85 : 1.35;

    winMesh.setColorAt(
      i,
      tint.setRGB(1.0 * b, 0.78 * b, 0.42 * b)
    );
  });

  winMesh.frustumCulled = false;
  group.add(winMesh);

  const wheelGeo = keep(
    mergeGeometries(
      (() => {
        const disc = new THREE.CylinderGeometry(
          WHEEL_R,
          WHEEL_R,
          0.14,
          16
        );

        disc.rotateZ(Math.PI / 2);

        const weight = new THREE.BoxGeometry(
          0.17,
          0.3,
          0.55
        );

        weight.translate(0, 0.2, 0);

        return [disc, weight];
      })()
    )!
  );

  const wheels = new THREE.InstancedMesh(
    wheelGeo,
    keep(
      new THREE.MeshStandardMaterial({
        color: 0x10151d,
        roughness: 0.4,
        metalness: 0.8,
      })
    ),
    wheelPos.length
  );

  wheels.frustumCulled = false;

  const phase = wheelPos.map(() => rnd() * Math.PI * 2);

  group.add(wheels);

  const lensMat = keep(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 0.93, 0.72).multiplyScalar(6),
    })
  );

  const housingMat = mats.dark;

  const lensGeo = keep(new THREE.SphereGeometry(0.17, 12, 8));
  const housingGeo = keep(
    new THREE.CylinderGeometry(0.25, 0.25, 0.14, 14)
  );

  const lamps: [number, number, number][] = [
    [-0.32, 4.33, -3.12],
    [0.32, 4.33, -3.12],
    [-1.22, 1.95, 0.0],
    [1.22, 1.95, 0.0],
  ];

  const glow = keep(glowTexture());
  const flares: THREE.Sprite[] = [];

  for (const [x, y, z] of lamps) {
    const h = new THREE.Mesh(housingGeo, housingMat);

    h.rotation.x = Math.PI / 2;
    h.position.set(x, y, z);

    const l = new THREE.Mesh(lensGeo, lensMat);

    l.scale.z = 0.5;
    l.position.set(x, y, z + 0.08);

    const f = new THREE.Sprite(
      keep(
        new THREE.SpriteMaterial({
          map: glow,
          color: 0xffe3a6,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          fog: false,
          opacity: 0.9,
        })
      )
    );

    f.position.set(x, y, z + 0.22);

    flares.push(f);
    group.add(h, l, f);
  }

  const streak = new THREE.Sprite(
    keep(
      new THREE.SpriteMaterial({
        map: keep(streakTexture()),
        color: 0xffe0a0,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: false,
        opacity: 0.4,
      })
    )
  );

  streak.position.set(0, 4.33, -3.0);
  group.add(streak);

  const main = new THREE.SpotLight(
    0xffe7b0,
    2600,
    0,
    0.26,
    0.85,
    2
  );

  main.position.set(0, 4.3, -3.0);
  main.target.position.set(0, 1.2, 60);

  const low = new THREE.SpotLight(
    0xffdc9a,
    520,
    0,
    0.55,
    1,
    2
  );

  low.position.set(0, 2.0, 0.3);
  low.target.position.set(0, 0.3, 30);

  const noseFill = new THREE.PointLight(
    0xffd7a0,
    9,
    20,
    2
  );

  noseFill.position.set(0, 2.7, 3.4);

  group.add(main, main.target, low, low.target, noseFill);

  const beamMat = keep(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      fog: false,

      uniforms: {
        uColor: { value: new THREE.Color(0xffdf9c) },
        uIntensity: { value: 0.22 },
      },

      vertexShader: `
        varying vec3 vN;
        varying vec3 vV;
        varying float vT;

        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vT = 1.0 - uv.y;
          gl_Position = projectionMatrix * mv;
        }
      `,

      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vN;
        varying vec3 vV;
        varying float vT;

        void main() {
          float fres = pow(
            abs(dot(normalize(vN), normalize(vV))),
            1.6
          );

          float fade =
            smoothstep(0.0, 0.1, vT) *
            pow(clamp(1.0 - vT, 0.0, 1.0), 1.5);

          gl_FragColor = vec4(
            uColor,
            fres * fade * uIntensity
          );
        }
      `,
    })
  );

  const mainBeam = keep(
    makeBeam(120, 0.09, beamMat).geometry
  );

  const beamA = new THREE.Mesh(mainBeam, beamMat);

  beamA.position.set(0, 4.3, -3.0);
  beamA.renderOrder = 4;
  beamA.frustumCulled = false;

  group.add(beamA);

  const lowGeo = keep(
    makeBeam(55, 0.17, beamMat).geometry
  );

  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(lowGeo, beamMat);

    b.position.set(sx * 1.22, 1.95, 0.1);
    b.rotation.y = sx * 0.07;
    b.renderOrder = 4;
    b.frustumCulled = false;

    group.add(b);
  }

  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  const ONE = new THREE.Vector3(1, 1, 1);
  const X = new THREE.Vector3(1, 0, 0);
  const wp = new THREE.Vector3();

  const mainBase = main.intensity;
  const lowBase = low.intensity;

  return {
    group,

    update(distance, speed, t, camera) {
      const ang = distance / WHEEL_R;

      for (let i = 0; i < wheelPos.length; i++) {
        q.setFromAxisAngle(X, ang + phase[i]);
        m.compose(wheelPos[i], q, ONE);
        wheels.setMatrixAt(i, m);
      }

      wheels.instanceMatrix.needsUpdate = true;

      const sp = Math.min(speed / 25, 1);

      group.rotation.z = Math.sin(t * 8.3) * 0.0022 * sp;
      group.position.y = Math.sin(t * 17) * 0.012 * sp;

      const flick =
        1 +
        Math.sin(t * 23) * 0.012 +
        Math.sin(t * 7.3) * 0.01;

      main.intensity = mainBase * flick;
      low.intensity = lowBase * flick;

      for (const f of flares) {
        f.getWorldPosition(wp);

        const d = camera.position.distanceTo(wp);

        const s = THREE.MathUtils.clamp(
          0.9 + d * 0.045,
          0.9,
          6.5
        );

        f.scale.set(s, s, 1);
      }

      streak.getWorldPosition(wp);

      const sd = camera.position.distanceTo(wp);

      const ss = THREE.MathUtils.clamp(
        3 + sd * 0.12,
        3,
        16
      );

      streak.scale.set(ss, ss * 0.09, 1);
    },

    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}