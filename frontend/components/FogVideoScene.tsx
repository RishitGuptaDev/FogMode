"use client";

import { useEffect, useRef } from "react";

interface Props {
  onPhase: (phase: number) => void;
  skipSignal: number;
  dashboardVisible: boolean;
}

const INTRO_VIDEO = "/videos/fog-train-approach.mp4";
const HEADLINE_AT = 1.6;
const STOP_HOLD_AT = 7.7;
const DASHBOARD_REVEAL_DELAY = 900;

export default function FogVideoScene({
  onPhase,
  skipSignal,
  dashboardVisible,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onPhaseRef = useRef(onPhase);
  const revealTimerRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  onPhaseRef.current = onPhase;

  const finishIntro = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    const video = videoRef.current;

    if (video) {
      video.pause();
      if (Number.isFinite(video.duration)) {
        video.currentTime = video.duration;
      }
    }

    onPhaseRef.current(2);

    revealTimerRef.current = window.setTimeout(
      () => onPhaseRef.current(3),
      DASHBOARD_REVEAL_DELAY
    );
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const updatePhase = () => {
      if (finishedRef.current) return;

      const time = video.currentTime;

      if (time >= STOP_HOLD_AT) onPhaseRef.current(2);
      else if (time >= HEADLINE_AT) onPhaseRef.current(1);
      else onPhaseRef.current(0);
    };

    const onEnded = () => finishIntro();

    const onError = () => {
      onPhaseRef.current(2);

      revealTimerRef.current = window.setTimeout(
        () => onPhaseRef.current(3),
        500
      );
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reducedMotion) {
      video.pause();
      onPhaseRef.current(3);
      return;
    }

    video.addEventListener("timeupdate", updatePhase);
    video.addEventListener("ended", onEnded);
    video.addEventListener("error", onError);

    onPhaseRef.current(0);

    video.play().catch(() => {
      onError();
    });

    return () => {
      video.removeEventListener("timeupdate", updatePhase);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("error", onError);

      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (skipSignal > 0) finishIntro();
  }, [skipSignal]);

  return (
    <div
      className={`fog-video-stage${dashboardVisible ? " is-parked" : ""}`}
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        className="fog-intro-video"
        src={INTRO_VIDEO}
        poster="/images/fog-train-intro-poster.webp"
        autoPlay
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        tabIndex={-1}
      />
      <div className="fog-video-grade" />
    </div>
  );
}