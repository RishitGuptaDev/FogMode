"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { buildEnvironment } from "./fog/environment";
import { buildTrain } from "./fog/train";

const FOG = 0x0b1730;

const T = {
  text: 1.6,
  moveStart: 7.2,
  arrive: 9.25,
  moveEnd: 10.9,
  dashboard: 11.1,
};
const Z_START = -125;
const Z_STOP = 0;

const P0 = new THREE.Vector3(-3.4, 1.35, 15);
const L0 = new THREE.Vector3(-2.6, 2.3, -30);
const P1 = new THREE.Vector3(-10.5, 2.3, 24);
const L1 = new THREE.Vector3(-2.2, 3.2, -20);
const FOV0 = 42;
const FOV1 = 24;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
const inOut = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

interface Props {
  onPhase: (phase: number) => void;
  skipSignal: number;
  dashboardVisible: boolean;
}

export default function FogScene({
  onPhase,
  skipSignal,
  dashboardVisible,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const onPhaseRef = useRef(onPhase);
  const skipRef = useRef(false);
  onPhaseRef.current = onPhase;

  useEffect(() => {
    if (skipSignal > 0) skipRef.current = true;
  }, [skipSignal]);

  useEffect(() => {
    const mount = mountRef.current!;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const isMobile = window.innerWidth < 760;
    const dbg = new URLSearchParams(window.location.search).get("fogt");
    const debugT =
      dbg !== null && !Number.isNaN(parseFloat(dbg))
        ? parseFloat(dbg)
        : null;
    const staticMode = reduced && debugT === null;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: "high-performance",
        stencil: false,
      });
    } catch {
      mount.classList.add("fog-fallback");
      const id = window.setTimeout(() => onPhaseRef.current(3), 900);
      return () => window.clearTimeout(id);
    }

    let disposed = false;
    let raf = 0;
    let w = mount.clientWidth || window.innerWidth;
    let h = mount.clientHeight || window.innerHeight;
    const dprMax = Math.min(
      window.devicePixelRatio || 1,
      isMobile ? 1.5 : 1.75
    );
    let dpr = dprMax;

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(FOG);
    scene.fog = new THREE.FogExp2(FOG, 0.017);
    const camera = new THREE.PerspectiveCamera(FOV0, w / h, 0.3, 420);

    scene.add(new THREE.HemisphereLight(0x2c4575, 0x04070c, 0.9));
    const moon = new THREE.DirectionalLight(0x4d6fae, 0.55);
    moon.position.set(-30, 40, 25);
    scene.add(moon);

    const env = buildEnvironment(scene, isMobile ? 0.6 : 1);
    const train = buildTrain(6);
    train.group.position.z = Z_START;
    scene.add(train.group);

    const target = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
      type: THREE.HalfFloatType,
      samples: isMobile ? 0 : 4,
    });
    const composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(w / 2, h / 2),
      0.75,
      0.6,
      0.85
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);

    const applySize = () => {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    };

    const _p = new THREE.Vector3();
    const _l = new THREE.Vector3();
    let fovScale = 1;
    let tl = staticMode ? T.moveEnd + 1 : debugT ?? 0;
    let wall = debugT !== null ? debugT + 3 : staticMode ? 8 : 0;
    let timeScale = staticMode || debugT !== null ? 0 : 1;
    let lastBlur = -1;
    let phaseSent = -1;
    let lowPower = false;
    let last = 0;
    let acc = 0;
    let perfN = 0;
    let perfSum = 0;
    let perfDone = false;

    const fireNow = () => {
      const p =
        tl >= T.dashboard
          ? 3
          : tl >= T.moveStart
            ? 2
            : tl >= T.text
              ? 1
              : 0;

      if (p !== phaseSent) {
        phaseSent = p;
        onPhaseRef.current(p);
      }
    };

    const frame = () => {
      const x = clamp01(tl / T.arrive);
      const z = Z_START + (Z_STOP - Z_START) * (1 - Math.pow(1 - x, 3));
      const speed =
        x >= 1
          ? 0
          : ((Z_STOP - Z_START) * 3 * Math.pow(1 - x, 2)) / T.arrive;

      train.group.position.z = z;
      train.update(z - Z_START, speed, wall, camera);
      env.update(0, wall);

      _p.copy(P0);
      _p.z -= Math.min(tl, T.moveStart) * 0.22;
      const k = inOut(
        clamp01((tl - T.moveStart) / (T.moveEnd - T.moveStart))
      );

      camera.position.lerpVectors(_p, P1, k);
      camera.position.y += Math.sin(k * Math.PI) * 0.5;
      _l.lerpVectors(L0, L1, k);

      const calm = 1 - 0.6 * k;
      camera.position.x += Math.sin(wall * 0.55) * 0.05 * calm;
      camera.position.y += Math.sin(wall * 0.9 + 1) * 0.035 * calm;
      _l.x += Math.sin(wall * 0.41) * 0.18 * calm;
      _l.y += Math.sin(wall * 0.63) * 0.1 * calm;

      camera.lookAt(_l);

      const fov = lerp(FOV0, FOV1, k) * fovScale;
      if (Math.abs(fov - camera.fov) > 0.005) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      const b = smooth(clamp01((tl - 6.8) / 3.2));
      const blurPx = b * 5.5;

      if (Math.abs(blurPx - lastBlur) > 0.04) {
        mount.style.filter =
          blurPx < 0.05 ? "none" : `blur(${blurPx.toFixed(2)}px)`;
        lastBlur = blurPx;
      }

      renderer.toneMappingExposure = lerp(1, 0.85, b);
      bloom.strength = lerp(0.75, 0.55, b);

      composer.render();
    };

    const resize = () => {
      w = mount.clientWidth || window.innerWidth;
      h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / h;

      const aspect = w / h;
      fovScale =
        aspect < 1.3 ? 1 + (1.3 - aspect) * 0.55 : 1;

      camera.fov = 0;
      applySize();

      if (staticMode || timeScale === 0) frame();
    };

    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const loop = (now: number) => {
      if (disposed) return;

      acc += now - last;
      last = now;

      if (lowPower && acc < 31) {
        raf = requestAnimationFrame(loop);
        return;
      }

      const dt = Math.min(acc / 1000, 0.05);
      acc = 0;

      if (!staticMode && debugT === null) {
        const goal =
          skipRef.current && tl < T.dashboard + 0.3 ? 4 : 1;
        timeScale += (goal - timeScale) * Math.min(1, dt * 6);
      }

      tl += dt * timeScale;
      if (debugT === null) wall += dt;

      fireNow();
      frame();

      if (!lowPower && debugT === null && tl > T.moveEnd + 0.4) {
        lowPower = true;
        dpr = Math.min(dprMax, 1) * 0.7;
        applySize();
      }

      if (!perfDone && !lowPower && tl > 0.4) {
        perfSum += dt;

        if (++perfN === 150) {
          perfDone = true;

          if (perfSum / perfN > 1 / 38) {
            bloom.enabled = false;
            dpr = Math.max(0.75, dpr * 0.8);
            applySize();
          }
        }
      }

      if (tl < T.dashboard + 2.4) {
        raf = requestAnimationFrame(loop);
      }
    };

    const start = async () => {
      frame();

      try {
        await renderer.compileAsync(scene, camera);
      } catch {}

      if (disposed) return;

      composer.render();
      composer.render();
      mount.classList.add("ready");
      fireNow();

      if (staticMode) {
        frame();
        return;
      }

      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    start();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      env.dispose();
      train.dispose();
      composer.dispose();
      target.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      mount.style.filter = "none";
      mount.classList.remove("ready");
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className={`fog-stage${dashboardVisible ? " is-parked" : ""}`}
      aria-hidden="true"
    />
  );
}