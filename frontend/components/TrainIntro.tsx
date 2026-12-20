"use client";

import { motion } from "framer-motion";

export default function TrainIntro({
  phase,
}: {
  phase: number;
}) {
  return (
    <motion.div
      className="cinematic-intro"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.1, ease: [0.22, 0.7, 0.2, 1] }}
      aria-label="FogMode cinematic introduction"
    >
      <div className="intro-vignette" />
      <div className="intro-grain" />

      <motion.div
        className="intro-statement"
        initial={{ opacity: 0, y: 20 }}
        animate={{
          opacity: phase === 1 ? 1 : 0,
          y: phase === 1 ? 0 : 14,
        }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      >
        <span className="intro-brand">FogMode</span>
        <h1>Know if you&apos;ll make your connection.</h1>
      </motion.div>

      <div className="intro-footer">
        <div className="intro-progress-track">
          <motion.span
            initial={{ width: "0%" }}
            animate={{
              width:
                phase < 0
                  ? "0%"
                  : phase === 0
                    ? "20%"
                    : phase === 1
                      ? "55%"
                      : phase === 2
                        ? "85%"
                        : "100%",
            }}
            transition={{ duration: 1.2, ease: "easeOut" }}
          />
        </div>
      </div>

    </motion.div>
  );
}