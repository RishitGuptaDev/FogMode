# Fog Mode — frontend

Fog Mode is a dark, cinematic railway connection-protection dashboard. The opening scene plays the original user-supplied train clip, then crossfades to the supplied foggy railway image behind the monitoring interface.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Backend connection

The frontend can run without a deployed API. Without `NEXT_PUBLIC_API_BASE_URL`, it uses the bundled copy of the backend's `routesTesting.json` and keeps all changes in a clearly labelled local preview. It does not represent preview values as live railway data.

To connect a deployed API Gateway URL, create `.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=https://YOUR_API_ID.execute-api.YOUR_REGION.amazonaws.com/Prod
```

Restart the dev server after changing environment variables. The API URL is the `ApiBaseUrl` output produced by deploying the supplied AWS SAM backend template.

### API contract used by this frontend

The frontend matches the current backend implementation:

- `GET /routes` — returns `stations` and `corridors` from `routesTesting.json`.
- `POST /trips` — sends `leg1Train`, `leg1Name`, `leg1Arr`, `stnCode`, `leg2Train`, `leg2Name`, `leg2Dep`, optional `email`, `pace`, `delayMin`, `staleMin`, and `platDelta`. `visM` is omitted at trip creation so the backend can sample station visibility from Open-Meteo.
- `GET /trips/{tripId}` — refreshes the saved trip and risk state.
- `POST /trips/{tripId}/simulate` — sends the backend's numeric simulation fields (`delayMin`, `staleMin`, `visM`, `platDelta`), optional alternative-train fields, or `{ "reset": true }`.

The backend calculates the effective transfer margin as:

```text
scheduled gap - Train 1 delay - walk time - stale-GPS buffer - fog buffer
```

Its status thresholds are SAFE (20+ min), WATCH (8–19 min), AT_RISK (0–7 min), and LIKELY_MISSED (below 0 min). The browser preview implements the same formula locally.

## Data limitations

The supplied backend does not currently expose a live train-running-status feed, train GPS coordinates, a live train delay provider, or live timetable/seat availability. The dashboard therefore labels train ETA and GPS staleness as schedule/model or simulator inputs. Station visibility is obtained server-side from Open-Meteo when the backend creates/refreshes a trip; without a backend connection, visibility is demo input. Alternative departures are corridor examples from `routesTesting.json`, not bookable inventory.

The travel date in the planner is a UI planning field; the supplied backend's current trip schema does not persist it.

## Main frontend modules

- `app/page.tsx` — intro-to-dashboard composition.
- `components/FogVideoScene.tsx` — plays the supplied MP4 and reveals the dashboard after its final frame.
- `components/FogDashboard.tsx` — journey planner, connection monitoring, status/conditions, alternatives, alerts and simulator.
- `lib/api.ts` — typed API client matching the AWS Lambda contract.
- `lib/risk.ts` — local implementation of the backend connection-risk calculation.
- `data/routes.json` — bundled copy of `backend/src/routesTesting.json` for offline preview.
- `public/videos/fog-train-approach.mp4` — original user-provided `trainagain(1).mp4`.
- `public/images/fog-mode-dashboard-bg.webp` — the supplied still used as the dashboard background.

## Build

```bash
npm run build
```
