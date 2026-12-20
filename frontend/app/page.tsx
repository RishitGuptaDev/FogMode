"use client";

import { useCallback, useState } from "react";
import { AnimatePresence } from "framer-motion";
import TrainIntro from "@/components/TrainIntro";
import FogVideoScene from "@/components/FogVideoScene";
import FogDashboard from "@/components/FogDashboard";

export default function Home() {
  const [phase, setPhase] = useState(-1);
  const handlePhase = useCallback((nextPhase: number) => setPhase(nextPhase), []);
  const dashboardVisible = phase >= 3;

  return (
    <>
      <FogVideoScene
        onPhase={handlePhase}
        dashboardVisible={dashboardVisible}
      />
      <div className={`dashboard-backdrop${dashboardVisible ? " is-visible" : ""}`} aria-hidden="true" />
      <div className={`scene-scrim${dashboardVisible ? " on" : ""}`} aria-hidden="true" />
      <AnimatePresence>
        {!dashboardVisible && (
          <TrainIntro
            key="intro"
            phase={phase}
          />
        )}
      </AnimatePresence>
      {dashboardVisible && <FogDashboard />}
    </>
  );
}
