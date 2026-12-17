**Fog Mode** protects passengers taking two-train winter journeys across fog-prone corridors in India. Instead of relying on naive arrival-minus-departure math, it combines **patchy GPS staleness**, **live station fog visibility**, and **variable platform transfer times** to warn passengers *before* they miss their connection and immediately surfaces catchable backup trains.

Built by **Team Scovillain** (`@rishitguptadev` & `@hiyapatwal`) for **WeMakeDevs × AWS WinterHacks 2026**.

---

## Why Naive Delay Trackers Fail in Winter

A basic tracker sees a **55-minute connection** and a **20-minute train delay** and says you have **35 minutes to spare**. In real North India winter fog, that connection is often already lost:

1. **Patchy Telemetry:** Train tracking frequently goes silent for 30–45 minutes between stations in dense fog.
2. **Platform Friction:** Switching from Platform 2 to Platform 14 at a major junction (`NDLS`, `CNB`, `LKO`) with family and winter luggage takes significantly longer than a solo sprint.
3. **Worsening Visibility:** Sub-150m fog at the interchange station causes cascading approach delays.

---

## How the Connection Risk Engine Works

Every monitored trip continuously evaluates **Effective Transfer Margin**:

```text
effectiveMargin = scheduledGap - leg1Delay - walkTime - staleGpsBuffer - fogBuffer
