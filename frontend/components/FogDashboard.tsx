"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Bell,
  CalendarDays, Check, ChevronDown, Clock3, CloudFog, Footprints,
  LocateFixed, MapPin, RadioTower, RefreshCw, Route as RouteIcon, ShieldCheck,
  SlidersHorizontal, TrainFront, TriangleAlert, Wind, X, Settings2
} from "lucide-react";
import localConfig from "@/data/routes.json";
import {
  createTrip, getRoutes, getTrip, isApiConfigured, simulateTrip,
  type RoutesConfig, type SimulationPayload, type TripAlert, type TripState
} from "@/lib/api";
import {
  calculateRisk, formatTime, localDateValue, stationFogLabel,
  toJourneyRoutes, type JourneyRoute, type UiRisk
} from "@/lib/risk";

const FALLBACK_CONFIG = localConfig as RoutesConfig;
type Pace = "solo" | "family";
type PresetId = "delay60" | "gps45" | "visibility80" | "platformChange";

const PRESETS: { id: PresetId; title: string; detail: string; icon: typeof Clock3 }[] = [
  { id: "delay60", title: "+60 min delay", detail: "Train 1 arrives an hour later", icon: Clock3 },
  { id: "gps45", title: "GPS silent · 45m", detail: "Stale location telemetry", icon: RadioTower },
  { id: "visibility80", title: "Visibility · 80m", detail: "Dense fog at interchange", icon: CloudFog },
  { id: "platformChange", title: "Platform 2 → 14", detail: "Longer cross-station transfer", icon: Footprints },
];

function ageLabel(iso?: string): string {
  if (!iso) return "Just now";
  const age = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (!Number.isFinite(age)) return "Recently";
  if (age < 1) return "Just now";
  if (age === 1) return "1 min ago";
  return `${age} min ago`;
}

function statusTone(status: UiRisk): string {
  if (status === "SAFE") return "safe";
  if (status === "WATCH") return "watch";
  return "risk";
}

function statusCopy(status: UiRisk): string {
  if (status === "SAFE") return "Your interchange has a workable buffer.";
  if (status === "WATCH") return "The buffer is getting tight. Keep the backup plan close.";
  if (status === "AT RISK") return "A small additional delay could put this connection out of reach.";
  return "The estimated arrival is too late for this connection. Review the alternatives.";
}

function dateLabel(value: string): string {
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function FogDashboard() {
  const [config, setConfig] = useState<RoutesConfig>(FALLBACK_CONFIG);
  const [routeId, setRouteId] = useState("lkoKaifiyaat");
  const [travelDate, setTravelDate] = useState(localDateValue);
  const [pace, setPace] = useState<Pace>("solo");
  const [contact, setContact] = useState("");
  const [delay, setDelay] = useState(0);
  const [gpsAge, setGpsAge] = useState(4);
  const [visibility, setVisibility] = useState(180);
  const [platformDelta, setPlatformDelta] = useState(0);
  const [secondTrain, setSecondTrain] = useState("12004");
  const [secondDeparture, setSecondDeparture] = useState("06:55");
  const [trip, setTrip] = useState<TripState | null>(null);
  const [localAlerts, setLocalAlerts] = useState<TripAlert[]>([]);
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);
  const [setupOpen, setSetupOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [simulationDirty, setSimulationDirty] = useState(false);
  const [notice, setNotice] = useState("Preview mode · connect the Fog Mode API to save trips and receive server-side fog updates.");
  const [noticeKind, setNoticeKind] = useState<"info" | "success" | "warning">("info");
  const [lastUpdated, setLastUpdated] = useState(new Date().toISOString());
  const [routesSource, setRoutesSource] = useState<"local" | "api">("local");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const journeys = useMemo(() => toJourneyRoutes(config), [config]);
  const route: JourneyRoute = useMemo(
    () => journeys.find((item) => item.id === routeId) || journeys[0],
    [journeys, routeId]
  );

  useEffect(() => {
    let alive = true;
    if (!isApiConfigured()) return;
    getRoutes().then((result) => {
      if (!alive || !result?.stations || !Array.isArray(result.corridors)) return;
      setConfig(result);
      setRoutesSource("api");
      setNotice("Fog Mode API connected · route and station configuration loaded.");
      setNoticeKind("success");
    }).catch((error: unknown) => {
      if (!alive) return;
      setNotice(`API unavailable · using the backend's bundled route configuration. ${error instanceof Error ? error.message : ""}`.trim());
      setNoticeKind("warning");
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!route) return;
    setSecondTrain(route.train2.number);
    setSecondDeparture(route.train2.departure);
    setTrip(null);
    setSimulationDirty(false);
    setDelay(0);
    setGpsAge(4);
    setVisibility(180);
    setPlatformDelta(0);
    setActivePreset(null);
    setLocalAlerts([]);
  }, [route?.id]);

  const risk = useMemo(() => route ? calculateRisk(route, {
    delayMin: delay,
    staleMin: gpsAge,
    visM: visibility,
    platDelta: platformDelta,
    pace,
    leg2Train: secondTrain,
    leg2Dep: secondDeparture,
  }) : null, [route, delay, gpsAge, visibility, platformDelta, pace, secondTrain, secondDeparture]);

  const riskLabel = risk?.status || "WATCH";
  const tone = statusTone(riskLabel);
  const alertItems = useMemo(() => {
    const serverAlerts = trip?.alerts || [];
    return [...localAlerts, ...serverAlerts]
      .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
      .slice(0, 6);
  }, [localAlerts, trip?.alerts]);

  const addLocalAlert = useCallback((status: string, msg: string) => {
    setLocalAlerts((current) => [{
      id: `local-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      status,
      msg,
      ts: new Date().toISOString(),
    }, ...current].slice(0, 8));
  }, []);

  const applyServerTrip = useCallback((value: TripState) => {
    setTrip(value);
    setDelay(value.delayMin ?? 0);
    setGpsAge(value.staleMin ?? 0);
    setVisibility(value.visM ?? 1200);
    setPlatformDelta(value.platDelta ?? 0);
    setPace(value.pace);
    setSecondTrain(value.leg2Train);
    setSecondDeparture(value.leg2Dep);
    setSimulationDirty(false);
    setLastUpdated(value.updatedAt || new Date().toISOString());
  }, []);

  const refreshTrip = useCallback(async () => {
    if (!trip?.tripId) return;
    try {
      const latest = await getTrip(trip.tripId);
      applyServerTrip(latest);
      setNotice("Trip refreshed from the Fog Mode backend.");
      setNoticeKind("success");
    } catch (error) {
      setNotice(`Refresh failed · keeping the last received trip snapshot. ${error instanceof Error ? error.message : ""}`.trim());
      setNoticeKind("warning");
    }
  }, [trip?.tripId, applyServerTrip]);

  useEffect(() => {
    if (!trip?.tripId || simulationDirty) return;
    const tripId = trip.tripId;
    const timer = window.setInterval(async () => {
      try {
        const latest = await getTrip(tripId);
        applyServerTrip(latest);
      } catch {
        // Keep last known state visible; the freshness label makes its age explicit.
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [trip?.tripId, applyServerTrip, simulationDirty]);

  const startMonitoring = async () => {
    if (!route || busy) return;
    setBusy(true);
    const payload = {
      leg1Train: route.train1.number,
      leg1Name: route.train1.name,
      leg1Arr: route.train1.arrival,
      stnCode: route.stationCode,
      leg2Train: secondTrain,
      leg2Name: secondTrain === route.train2.number ? route.train2.name : (route.backups.find((item) => item.trainNo === secondTrain)?.name || `Train ${secondTrain}`),
      leg2Dep: secondDeparture,
      email: contact.trim() || undefined,
      pace,
      delayMin: delay,
      staleMin: gpsAge,
      platDelta: platformDelta,
    } as const;

    if (isApiConfigured()) {
      try {
        const created = await createTrip(payload);
        applyServerTrip(created);
        setNotice(`Monitoring session ${created.tripId} created. Station visibility is sampled by the backend.`);
        setNoticeKind("success");
        addLocalAlert("MONITORING", `Monitoring started for ${route.label}.`);
      } catch (error) {
        setTrip(null);
        setNotice(`Backend could not create this trip · running an explicitly labelled local preview. ${error instanceof Error ? error.message : ""}`.trim());
        setNoticeKind("warning");
      }
    } else {
      setTrip(null);
      setNotice("Local demo only · no trip was sent to a server. Add NEXT_PUBLIC_API_BASE_URL to enable saved monitoring and server fog refreshes.");
      setNoticeKind("info");
      addLocalAlert("DEMO", `Preview monitoring started for ${route.label}.`);
    }
    setSetupOpen(false);
    setLastUpdated(new Date().toISOString());
    setBusy(false);
  };

  const patchSimulation = (patch: Partial<{ delay: number; gpsAge: number; visibility: number; platformDelta: number }>) => {
    const nextDelay = patch.delay ?? delay;
    const nextGpsAge = patch.gpsAge ?? gpsAge;
    const nextVisibility = patch.visibility ?? visibility;
    const nextPlatformDelta = patch.platformDelta ?? platformDelta;
    if (patch.delay !== undefined) setDelay(patch.delay);
    if (patch.gpsAge !== undefined) setGpsAge(patch.gpsAge);
    if (patch.visibility !== undefined) setVisibility(patch.visibility);
    if (patch.platformDelta !== undefined) setPlatformDelta(patch.platformDelta);
    setSimulationDirty(true);

    if (route && risk) {
      const nextRisk = calculateRisk(route, {
        delayMin: nextDelay,
        staleMin: nextGpsAge,
        visM: nextVisibility,
        platDelta: nextPlatformDelta,
        pace,
        leg2Train: secondTrain,
        leg2Dep: secondDeparture,
      });
      if (nextRisk.status !== risk.status) {
        addLocalAlert(nextRisk.status, `Connection risk moved from ${risk.status} to ${nextRisk.status}; effective transfer margin is ${nextRisk.marginMin} minutes.`);
      }
    }
  };

  const applyPreset = (preset: PresetId) => {
    setActivePreset(preset);
    if (preset === "delay60") patchSimulation({ delay: Math.min(180, delay + 60) });
    if (preset === "gps45") patchSimulation({ gpsAge: 45 });
    if (preset === "visibility80") patchSimulation({ visibility: 80 });
    if (preset === "platformChange") patchSimulation({ platformDelta: 12 });
    const label = PRESETS.find((item) => item.id === preset)?.title || "Simulation scenario";
    addLocalAlert("SIMULATION", `${label} applied to the journey preview.`);
    setNotice(`${label} applied locally. Review the updated connection margin below.`);
    setNoticeKind("info");
  };

  const syncSimulation = async () => {
    if (trip?.tripId && trip.pace !== pace) {
      setNotice("Walking pace is stored when a trip is created; the current backend simulation endpoint cannot change it. Create a new monitoring trip to save this pace.");
      setNoticeKind("warning");
      return;
    }
    if (!trip?.tripId || !isApiConfigured()) {
      setNotice("Simulation is active in the local preview. Start a backend monitoring session to sync it to the risk engine.");
      setNoticeKind("info");
      setSimulationDirty(false);
      return;
    }
    setSyncBusy(true);
    const payload: SimulationPayload = { delayMin: delay, staleMin: gpsAge, visM: visibility, platDelta: platformDelta };
    try {
      const result = await simulateTrip(trip.tripId, payload);
      applyServerTrip(result);
      setNotice("Scenario synced · backend risk calculation returned successfully.");
      setNoticeKind("success");
    } catch (error) {
      setNotice(`Could not sync the simulation; your local preview remains active. ${error instanceof Error ? error.message : ""}`.trim());
      setNoticeKind("warning");
    } finally {
      setSyncBusy(false);
    }
  };

  const resetSimulation = async () => {
    setActivePreset(null);
    const paceMismatch = Boolean(trip && trip.pace !== pace);
    if (trip?.tripId && isApiConfigured() && !paceMismatch) {
      setSyncBusy(true);
      try {
        const result = await simulateTrip(trip.tripId, { reset: true });
        applyServerTrip(result);
        setNotice("Backend simulation reset · delay, GPS staleness and platform penalty cleared.");
        setNoticeKind("success");
      } catch (error) {
        setDelay(0); setGpsAge(4); setVisibility(180); setPlatformDelta(0); setSimulationDirty(true);
        setNotice(`Backend reset failed; local preview has been reset. ${error instanceof Error ? error.message : ""}`.trim());
        setNoticeKind("warning");
      } finally {
        setSyncBusy(false);
      }
    } else {
      setDelay(0); setGpsAge(4); setVisibility(180); setPlatformDelta(0);
      setSimulationDirty(paceMismatch);
      setNotice(paceMismatch ? "Local conditions reset. The changed walking pace is still preview-only; create a new trip to save it." : "Demo conditions reset · no server data was changed.");
      setNoticeKind(paceMismatch ? "warning" : "info");
      addLocalAlert("RESET", "Delay, GPS and visibility preview controls were reset.");
    }
  };

  const selectBackup = async (trainNo: string, name: string, dep: string) => {
    setSecondTrain(trainNo);
    setSecondDeparture(dep);
    setSimulationDirty(true);
    addLocalAlert("ROUTE CHANGE", `Backup connection selected: ${trainNo} ${name} at ${formatTime(dep)}.`);
    setNotice(`Backup train ${trainNo} selected. The interchange margin has been recalculated.`);
    setNoticeKind("info");
    if (trip?.tripId && isApiConfigured() && trip.pace === pace) {
      try {
        const updated = await simulateTrip(trip.tripId, { leg2Train: trainNo, leg2Dep: dep });
        applyServerTrip(updated);
        setNotice(`Backup train ${trainNo} saved to the monitored trip.`);
        setNoticeKind("success");
      } catch (error) {
        setNotice(`Backup selected in preview but not saved to backend. ${error instanceof Error ? error.message : ""}`.trim());
        setNoticeKind("warning");
      }
    }
  };

  const showAlerts = () => document.getElementById("fm-alerts")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const nowDate = dateLabel(travelDate);
  const effectiveRisk = riskLabel;
  const transferRequirement = risk ? risk.walkMin + risk.staleBuf + risk.fogBuf : 0;
  const margin = risk?.marginMin ?? 0;
  const orderedAlternatives = risk?.alternatives.slice().sort((a, b) => a.marginMin - b.marginMin).reverse() || [];
  const dataLabel = trip ? "BACKEND SESSION" : "DEMO DATA";
  const connectionLabel = trip ? (simulationDirty ? "LOCAL SCENARIO PREVIEW" : "BACKEND CONNECTED") : (isApiConfigured() ? "PREVIEW · API NOT CONNECTED" : "LOCAL PREVIEW ONLY");
  const gpsLabel = gpsAge >= 30 ? "Stale telemetry" : gpsAge >= 10 ? "Aging telemetry" : "Recent sample";

  if (!route || !risk) return <main className="fm-dashboard"><div className="fm-empty">No route configuration is available. Check `data/routes.json`.</div></main>;

  return (
    <motion.main className="fm-dashboard" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.05, ease: "easeOut" }}>
      <header className="fm-topbar">
        <a className="fm-brand" href="#top" aria-label="Fog Mode home">
          <span className="fm-brand-mark"><TrainFront size={20} /></span>
          <span><b>fog mode</b><small>CONNECTION PROTECTION</small></span>
        </a>
        <nav className="fm-nav" aria-label="Dashboard sections">
          <a className="active" href="#overview">Overview</a>
          <a href="#live-status">Train status</a>
          <a href="#alternatives">Alternatives</a>
          <a href="#simulator">Simulator</a>
        </nav>
        <div className="fm-top-actions">
          <span className={`fm-mode-pill ${trip ? "connected" : "demo"}`}><i />{trip ? "MONITORING" : "DEMO PREVIEW"}</span>
          <button className="fm-icon-button" type="button" aria-label={`View ${alertItems.length} alerts`} onClick={showAlerts}><Bell size={17}/><em>{alertItems.length}</em></button>
          <button className="fm-icon-button" type="button" aria-label="Open settings" onClick={() => setSettingsOpen((value) => !value)}><Settings2 size={17}/></button>
          <span className="fm-avatar">FM</span>
        </div>
      </header>

      <div className="fm-content" id="top">
        <section className="fm-hero" id="overview">
          <div>
            <div className="fm-eyebrow"><span className="fm-eyebrow-line" /> WINTER JOURNEY CONTROL <span className="fm-date"><CalendarDays size={13}/>{nowDate}</span></div>
            <h1>Stay ahead of<br/><i>the missed connection.</i></h1>
            <p>One journey, two trains. Fog Mode watches the minutes between them.</p>
          </div>
          <div className="fm-hero-state">
            <div className="fm-state-label">CURRENT PROTECTION STATE</div>
            <div className={`fm-hero-risk ${tone}`}><span className="fm-risk-dot" />{effectiveRisk}</div>
            <div className="fm-state-sub">{trip ? `Trip ${trip.tripId}` : "No server trip saved"} <span>·</span> {connectionLabel}</div>
          </div>
        </section>

        {settingsOpen && <motion.section className="fm-panel fm-settings-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
          <div className="fm-panel-head"><div><span className="fm-kicker">SYSTEM SETTINGS</span><h2>Monitoring connection</h2></div><button className="fm-quiet-button" onClick={() => setSettingsOpen(false)}><X size={15}/> Close</button></div>
          <div className="fm-settings-grid"><div><span>API endpoint</span><b>{isApiConfigured() ? "NEXT_PUBLIC_API_BASE_URL is set" : "Not configured"}</b></div><div><span>Route configuration</span><b>{routesSource === "api" ? "Loaded from backend /routes" : "Bundled backend routesTesting.json"}</b></div><div><span>Trip state</span><b>{trip ? `Saved · ${trip.tripId}` : "Local browser preview"}</b></div><div><span>Refresh cadence</span><b>{trip ? "45 seconds" : "Manual / local"}</b></div></div>
        </motion.section>}

        <section className="fm-panel fm-route-panel">
          <div className="fm-route-heading"><div><span className="fm-kicker">JOURNEY OVERVIEW</span><h2>Your two-leg journey</h2></div><button className="fm-quiet-button" onClick={() => setSetupOpen((value) => !value)}>{setupOpen ? "Hide planner" : "Edit journey"}<ChevronDown size={15} className={setupOpen ? "rotated" : ""}/></button></div>
          <div className="fm-route-track">
            <div className="fm-route-stop"><span className="fm-stop-overline">ORIGIN</span><b>{route.from}</b><small>Train {route.train1.number}</small></div>
            <div className="fm-route-connector"><span className="fm-track-line"/><span className="fm-track-pin"><MapPin size={15}/></span><span className="fm-via-label">CHANGE AT <b>{route.interchange}</b></span><span className="fm-track-line"/></div>
            <div className="fm-route-stop right"><span className="fm-stop-overline">DESTINATION</span><b>{route.to}</b><small>Train {secondTrain}</small></div>
          </div>
          <div className="fm-route-foot"><span><RouteIcon size={13}/> {route.label}</span><span>{route.platforms} platforms <i>·</i> {route.baseWalkMin} min base transfer</span><span className="fm-sample-label">SCHEDULE EXAMPLE</span></div>
          <AnimatePresence initial={false}>
            {setupOpen && <motion.div className="fm-planner" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: .24 }}>
              <div className="fm-planner-title"><div><span className="fm-kicker">TRIP CONFIGURATION</span><h3>Set up connection monitoring</h3></div><span className="fm-step-count">01 <i>/</i> 01</span></div>
              <div className="fm-form-grid">
                <label className="fm-field fm-field-route"><span>Sample corridor</span><select value={routeId} onChange={(event) => setRouteId(event.target.value)}>{journeys.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
                <label className="fm-field"><span>Travel date <small>(planner only)</small></span><input type="date" value={travelDate} onChange={(event) => setTravelDate(event.target.value)}/></label>
                <label className="fm-field"><span>Walking pace</span><select value={pace} onChange={(event) => { setPace(event.target.value as Pace); setSimulationDirty(true); setNotice("Walking pace changed in the local preview. Create a new monitoring trip to save this setting."); setNoticeKind("info"); }}><option value="solo">Solo traveller</option><option value="family">Family / luggage</option></select></label>
                <label className="fm-field"><span>Email alerts <small>(optional)</small></span><input type="email" value={contact} onChange={(event) => setContact(event.target.value)} placeholder="you@example.com"/></label>
              </div>
              <div className="fm-planner-bottom"><p><Footprints size={15}/> Estimated platform transfer <b>{Math.round(route.baseWalkMin * (pace === "family" ? 1.6 : 1))} min</b><span>·</span> {route.train1.number} → {secondTrain}</p><button className="fm-primary-button" type="button" disabled={busy} onClick={startMonitoring}>{busy ? "Starting monitor…" : trip ? "Create new monitoring trip" : "Start monitoring"}<ArrowRight size={15}/></button></div>
              <p className="fm-form-footnote">The API's trip schema does not store a journey date. Train schedules below come from the backend's bundled corridor examples; they are not a live timetable feed.</p>
            </motion.div>}
          </AnimatePresence>
        </section>

        <section className="fm-insight-grid">
          <article className={`fm-panel fm-risk-panel ${tone}`}>
            <div className="fm-panel-head"><div><span className="fm-kicker">CONNECTION RISK</span><h2>Can you make the change?</h2></div><ShieldCheck size={19}/></div>
            <div className="fm-risk-content">
              <div className="fm-risk-ring"><span className="fm-risk-ring-inner">{margin > 0 ? "+" : ""}{margin}<small>MIN</small></span></div>
              <div className="fm-risk-text"><div className={`fm-risk-label ${tone}`}>{effectiveRisk}</div><p>{statusCopy(effectiveRisk)}</p><span className="fm-risk-formula">Effective transfer margin</span></div>
            </div>
            <div className="fm-risk-stats"><div><span>Scheduled gap</span><b>{risk.scheduledGap} min</b></div><div><span>Transfer requirement</span><b>{transferRequirement} min</b></div><div><span>After Train 1 delay</span><b>{risk.availableAfterDelay} min</b></div></div>
          </article>

          <article className="fm-panel fm-metric-panel">
            <div className="fm-metric-icon"><Clock3 size={17}/></div><span className="fm-kicker">TRAIN 1 · ESTIMATED ARRIVAL</span>
            <b className="fm-metric-value">{formatTime(risk.estimatedArrival)}</b><span className="fm-metric-caption">Scheduled {formatTime(route.train1.arrival)} <i>·</i> +{delay} min scenario delay</span>
            <div className="fm-metric-divider"/><div className="fm-metric-foot"><span>Train {route.train1.number}</span><strong>{route.train1.name}</strong></div>
          </article>

          <article className="fm-panel fm-metric-panel">
            <div className="fm-metric-icon fog"><CloudFog size={17}/></div><span className="fm-kicker">STATION VISIBILITY</span>
            <b className="fm-metric-value">{visibility.toLocaleString("en-IN")}<small>m</small></b><span className="fm-metric-caption">{stationFogLabel(visibility)} at {route.stationCode}</span>
            <div className="fm-metric-divider"/><div className="fm-metric-foot"><span>{trip && !simulationDirty ? "Backend sample" : "Demo input"}</span><strong>{risk.fogBuf} min fog buffer</strong></div>
          </article>

          <article className="fm-panel fm-metric-panel">
            <div className="fm-metric-icon gps"><RadioTower size={17}/></div><span className="fm-kicker">GPS FRESHNESS INPUT</span>
            <b className="fm-metric-value">{gpsAge}<small>min</small></b><span className="fm-metric-caption">{gpsLabel} · not a live train location</span>
            <div className="fm-metric-divider"/><div className="fm-metric-foot"><span>Staleness buffer</span><strong>{risk.staleBuf} min added</strong></div>
          </article>
        </section>

        <section className="fm-two-column" id="live-status">
          <article className="fm-panel fm-timeline-panel">
            <div className="fm-panel-head"><div><span className="fm-kicker">THE CRITICAL WINDOW</span><h2>Connection timeline</h2></div><span className="fm-source-tag"><i/> {dataLabel}</span></div>
            <div className="fm-timeline">
              <div className="fm-timepoint"><span className="fm-time-icon train"><TrainFront size={16}/></span><div><small>TRAIN 1 · ARRIVAL</small><b>{formatTime(route.train1.arrival)}</b><span>{route.train1.number} · {route.train1.name}</span></div></div>
              <div className="fm-timepoint fm-delay-point"><span className="fm-time-icon delay"><Wind size={16}/></span><div><small>DELAY APPLIED</small><b>+{delay} min</b><span>Estimated arrival {formatTime(risk.estimatedArrival)}</span></div></div>
              <div className="fm-timepoint"><span className="fm-time-icon walk"><Footprints size={16}/></span><div><small>INTERCHANGE WALK</small><b>{risk.walkMin} min</b><span>{route.platforms} platforms · {route.stationCode}</span></div></div>
              <div className="fm-timepoint"><span className="fm-time-icon train"><TrainFront size={16}/></span><div><small>TRAIN 2 · DEPARTURE</small><b>{formatTime(secondDeparture)}</b><span>{secondTrain} · {secondTrain === route.train2.number ? route.train2.name : "Selected alternative"}</span></div></div>
            </div>
            <div className={`fm-timeline-conclusion ${tone}`}><span>{effectiveRisk === "SAFE" ? <Check size={16}/> : <TriangleAlert size={16}/>}</span><p>{effectiveRisk === "SAFE" ? `${margin} minutes remain after the calculated transfer buffers.` : effectiveRisk === "WATCH" ? `Only ${margin} minutes remain after transfer, fog and telemetry buffers.` : margin >= 0 ? `Only ${margin} minutes remain. This connection is vulnerable to a small change.` : `The connection is overrun by ${Math.abs(margin)} minutes in this scenario.`}</p></div>
          </article>

          <article className="fm-panel fm-live-panel">
            <div className="fm-panel-head"><div><span className="fm-kicker">TRAIN & STATION FEEDS</span><h2>Live status</h2></div><button className="fm-icon-inline" onClick={refreshTrip} disabled={!trip || busy || simulationDirty} aria-label="Refresh trip status"><RefreshCw size={15}/></button></div>
            <div className="fm-feed-card">
              <div className="fm-feed-symbol"><TrainFront size={17}/></div><div className="fm-feed-info"><b>{route.train1.number} · {route.train1.name}</b><span>First leg · interchange arrival</span></div><span className="fm-not-live">SCHEDULE + MODEL</span>
              <div className="fm-feed-detail"><span>ETA estimate</span><b>{formatTime(risk.estimatedArrival)}</b><span>Delay input</span><b>{delay} min</b></div>
            </div>
            <div className="fm-feed-card">
              <div className="fm-feed-symbol next"><TrainFront size={17}/></div><div className="fm-feed-info"><b>{secondTrain} · {secondTrain === route.train2.number ? route.train2.name : "Backup train"}</b><span>Second leg · scheduled departure</span></div><span className="fm-not-live">TIMETABLE SAMPLE</span>
              <div className="fm-feed-detail"><span>Departure</span><b>{formatTime(secondDeparture)}</b><span>Connection state</span><b className={`fm-inline-risk ${tone}`}>{effectiveRisk}</b></div>
            </div>
            <div className="fm-feed-foot"><span><LocateFixed size={13}/> GPS position: not supplied by current backend</span><span>Last risk update · {trip ? ageLabel(lastUpdated) : "local preview"}</span></div>
          </article>
        </section>

        <section className="fm-two-column fm-lower-grid">
          <article className="fm-panel fm-alternatives-panel" id="alternatives">
            <div className="fm-panel-head"><div><span className="fm-kicker">PLAN B · LEG 02</span><h2>Alternative connections</h2></div><span className="fm-alt-count">{orderedAlternatives.filter((item) => item.catchable).length} catchable</span></div>
            <p className="fm-section-description">Backups evaluated against the same estimated arrival, walk, fog and GPS buffers.</p>
            <div className="fm-alternative-list">
              {orderedAlternatives.length ? orderedAlternatives.map((item) => (
                <div className={`fm-alternative ${item.catchable ? "catchable" : "unavailable"}`} key={item.trainNo}>
                  <div className="fm-alt-time">{formatTime(item.dep)}</div><div className="fm-alt-info"><b>{item.trainNo} · {item.name}</b><span>{item.catchable ? "Transfer margin available" : "Not catchable in this scenario"}</span></div><div className="fm-alt-margin"><b>{item.marginMin > 0 ? "+" : ""}{item.marginMin}m</b><small>margin</small></div>
                  <button type="button" disabled={!item.catchable} className="fm-use-backup" onClick={() => selectBackup(item.trainNo, item.name, item.dep)}>{secondTrain === item.trainNo ? "Selected" : "Use train"}<ArrowUpRight size={13}/></button>
                </div>
              )) : <div className="fm-empty-state">No alternate trains are listed for this corridor in the backend route configuration.</div>}
            </div>
            <p className="fm-disclaimer">Alternative departures are corridor examples from `routesTesting.json`, not live seat availability or booking results.</p>
          </article>

          <article className="fm-panel fm-simulator-panel" id="simulator">
            <div className="fm-panel-head"><div><span className="fm-kicker">CONTROLLED SCENARIOS</span><h2>Journey simulator</h2></div><span className="fm-sim-mark"><SlidersHorizontal size={16}/></span></div>
            <p className="fm-section-description">Move the conditions and watch the effective transfer margin recalculate using the backend risk formula.</p>
            <div className="fm-slider-field"><div><label htmlFor="delay-slider">Train 1 delay</label><b>+{delay} min</b></div><input id="delay-slider" type="range" min="0" max="180" step="5" value={delay} onChange={(event) => patchSimulation({ delay: Number(event.target.value) })}/><div className="fm-range-labels"><span>On time</span><span>180 min</span></div></div>
            <div className="fm-slider-field"><div><label htmlFor="gps-slider">GPS silence</label><b>{gpsAge} min</b></div><input id="gps-slider" type="range" min="0" max="60" step="1" value={gpsAge} onChange={(event) => patchSimulation({ gpsAge: Number(event.target.value) })}/><div className="fm-range-labels"><span>Fresh</span><span>60 min</span></div></div>
            <div className="fm-slider-field"><div><label htmlFor="visibility-slider">Visibility</label><b>{visibility} m</b></div><input id="visibility-slider" type="range" min="50" max="1200" step="10" value={visibility} onChange={(event) => patchSimulation({ visibility: Number(event.target.value) })}/><div className="fm-range-labels"><span>Dense fog · 50m</span><span>Clear · 1200m</span></div></div>
            <div className="fm-slider-field"><div><label htmlFor="platform-slider">Platform distance penalty</label><b>+{platformDelta}</b></div><input id="platform-slider" type="range" min="0" max="14" step="1" value={platformDelta} onChange={(event) => patchSimulation({ platformDelta: Number(event.target.value) })}/><div className="fm-range-labels"><span>No change</span><span>14 platforms</span></div></div>
            <div className="fm-preset-grid">{PRESETS.map((preset) => { const Icon = preset.icon; return <button type="button" key={preset.id} className={`fm-preset ${activePreset === preset.id ? "selected" : ""}`} onClick={() => applyPreset(preset.id)}><Icon size={14}/><span><b>{preset.title}</b><small>{preset.detail}</small></span></button>; })}</div>
            <div className="fm-sim-actions"><button type="button" className="fm-reset-button" disabled={syncBusy} onClick={resetSimulation}><RefreshCw size={13}/> Reset</button><button type="button" className="fm-sync-button" disabled={syncBusy || !simulationDirty} onClick={syncSimulation}>{syncBusy ? "Syncing…" : trip && trip.pace !== pace ? "Create new trip to save pace" : trip ? "Sync with backend" : "Apply preview"}<ArrowRight size={14}/></button></div>
            {simulationDirty && <p className="fm-unsynced-note">Scenario changed locally. Sync it to write these inputs to the active backend trip.</p>}
          </article>
        </section>

        <section className="fm-panel fm-alerts-panel" id="fm-alerts">
          <div className="fm-panel-head"><div><span className="fm-kicker">JOURNEY EVENT LOG</span><h2>Alerts & notifications</h2></div><span className="fm-alert-total"><Bell size={14}/>{alertItems.length} updates</span></div>
          {alertItems.length ? <div className="fm-alert-list">{alertItems.map((item) => <div className="fm-alert-row" key={item.id}><span className={`fm-alert-symbol ${item.status.toLowerCase().replace(/[^a-z]+/g, "-")}`}><AlertTriangle size={15}/></span><div><b>{item.status.replaceAll("_", " ")}</b><p>{item.msg}</p></div><time>{new Date(item.ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</time></div>)}</div> : <div className="fm-empty-state">No journey alerts yet. Start monitoring or apply a simulator scenario to populate the event log.</div>}
        </section>

        <div className={`fm-system-notice ${noticeKind}`}><span className="fm-notice-icon">{noticeKind === "success" ? <Check size={14}/> : noticeKind === "warning" ? <TriangleAlert size={14}/> : <Activity size={14}/>}</span><span>{notice}</span><span className="fm-notice-source">{trip ? `TRIP ${trip.tripId}` : "NO SERVER TRIP"}</span></div>
        <footer className="fm-footer"><span>FOG MODE <i>·</i> TRACK. ALERT. TRAVEL SAFER.</span><span>Train running position and timetable integrations are not present in the supplied backend; sample and simulated values are labelled.</span></footer>
      </div>
    </motion.main>
  );
}
