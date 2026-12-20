"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, TrainFront } from "lucide-react";

export default function TrainIntro({
  phase,
  onSkip,
}: {
  phase: number;
  onSkip: () => void;
}) {
  return (
    <motion.div
      className="cinematic-intro"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1.1, ease: [0.22, 0.7, 0.2, 1] }}
      aria-label="Fog Mode cinematic introduction"
    >
      <div className="intro-vignette" />
      <div className="intro-grain" />

      <motion.div
        className="intro-wordmark"
        initial={{ opacity: 0, y: 14 }}
        animate={{
          opacity: phase < 0 ? 0 : phase >= 2 ? 0 : 1,
          y: phase >= 2 ? -12 : 0,
        }}
        transition={{ duration: 0.9 }}
      >
        <span className="intro-mark">
          <TrainFront size={20} strokeWidth={1.6} />
        </span>
        <span>
          <b>FOG MODE</b>
          <small>TRACK. ALERT. TRAVEL SAFE.</small>
        </span>
      </motion.div>

      <motion.div
        className="intro-statement"
        initial={{ opacity: 0, y: 20 }}
        animate={{
          opacity: phase === 1 ? 1 : 0,
          y: phase === 1 ? 0 : 14,
        }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      >
        <span className="intro-kicker">
          WINTER JOURNEYS, REIMAGINED
        </span>
        <h1>
          Even in the fog,
          <br />
          <em>stay one step ahead.</em>
        </h1>
        <p>Every connection matters. Every minute counts.</p>
      </motion.div>

      <motion.div
        className="intro-transition-label"
        animate={{ opacity: phase >= 2 ? 1 : 0 }}
        transition={{ duration: 0.6 }}
      >
        ENTERING JOURNEY CONTROL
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

        <button
          type="button"
          onClick={onSkip}
          className="intro-skip"
        >
          SKIP INTRO <ArrowUpRight size={13} />
        </button>
      </div>

      <div className="intro-scene-caption">
        A NORTH INDIAN WINTER NIGHT <i /> VISIBILITY IS NEVER GUARANTEED
      </div>
    </motion.div>
  );
}