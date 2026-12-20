import * as THREE from "three";

export function mulberry32(seed: number) {
  let a = seed >>> 0;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;

    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h = w) {
  const c = document.createElement("canvas");

  c.width = w;
  c.height = h;

  return c;
}

function toTexture(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);

  t.colorSpace = THREE.SRGBColorSpace;

  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }

  return t;
}

export function glowTexture() {
  const c = makeCanvas(128);
  const g = c.getContext("2d")!;

  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);

  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.1, "rgba(255,246,220,0.9)");
  grad.addColorStop(0.3, "rgba(255,228,168,0.32)");
  grad.addColorStop(0.65, "rgba(255,214,140,0.07)");
  grad.addColorStop(1, "rgba(255,210,130,0)");

  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);

  return toTexture(c);
}

export function streakTexture() {
  const c = makeCanvas(256, 32);
  const g = c.getContext("2d")!;

  const h = g.createLinearGradient(0, 0, 256, 0);

  h.addColorStop(0, "rgba(255,230,170,0)");
  h.addColorStop(0.5, "rgba(255,240,200,1)");
  h.addColorStop(1, "rgba(255,230,170,0)");

  g.fillStyle = h;
  g.fillRect(0, 0, 256, 32);

  g.globalCompositeOperation = "destination-in";

  const v = g.createLinearGradient(0, 0, 0, 32);

  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(0.5, "rgba(0,0,0,1)");
  v.addColorStop(1, "rgba(0,0,0,0)");

  g.fillStyle = v;
  g.fillRect(0, 0, 256, 32);

  return toTexture(c);
}

export function puffTexture() {
  const c = makeCanvas(256);
  const g = c.getContext("2d")!;

  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);

  grad.addColorStop(0, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");

  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  return toTexture(c);
}

export function mistTexture(seed: number, size = 512, blobs = 90) {
  const c = makeCanvas(size);
  const g = c.getContext("2d")!;
  const rnd = mulberry32(seed);

  for (let i = 0; i < blobs; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = size * (0.07 + rnd() * 0.17);
    const a = 0.05 + rnd() * 0.12;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cx = x + dx * size;
        const cy = y + dy * size;

        if (
          cx + r < 0 ||
          cx - r > size ||
          cy + r < 0 ||
          cy - r > size
        ) {
          continue;
        }

        const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);

        grad.addColorStop(0, `rgba(255,255,255,${a})`);
        grad.addColorStop(1, "rgba(255,255,255,0)");

        g.fillStyle = grad;
        g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }

  return toTexture(c, true);
}

export function groundTexture() {
  const size = 256;
  const c = makeCanvas(size);
  const g = c.getContext("2d")!;

  g.fillStyle = "#7a7a7a";
  g.fillRect(0, 0, size, size);

  const rnd = mulberry32(99);

  for (let i = 0; i < 2600; i++) {
    const v = Math.floor(70 + rnd() * 110);

    g.fillStyle = `rgba(${v},${v},${v},${0.25 + rnd() * 0.4})`;

    const s = 1 + rnd() * 3;

    g.fillRect(
      rnd() * size,
      rnd() * size,
      s,
      s * (0.6 + rnd())
    );
  }

  return toTexture(c, true);
}