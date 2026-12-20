"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Activity, ArrowRight, ArrowUpRight,
  Check, Clock3, CloudFog, Footprints,
  RadioTower, RefreshCw, ShieldCheck,
  SlidersHorizontal, TrainFront, TriangleAlert, Wind, X, Settings2
} from "lucide-react";
import localConfig from "@/data/routes.json";
import {
  createTrip, getRoutes, getTrip, isApiConfigured, simulateTrip,
  type RoutesConfig, type SimulationPayload, type TripState
} from "@/lib/api";
import {
  backendRiskToUi, calculateRisk, formatTime, localDateValue, stationFogLabel,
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

const SECTIONS: { id: string; label: string; icon: typeof ShieldCheck }[] = [
  { id: "overview", label: "Overview", icon: ShieldCheck },
  { id: "timeline", label: "Timeline", icon: Clock3 },
  { id: "alternatives", label: "Alternatives", icon: ArrowUpRight },
  { id: "simulator", label: "Simulator", icon: SlidersHorizontal },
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

interface JourneyDetails {
  routeId: string;
  travelDate: string;
  pace: Pace;
  contact: string;
  trip: TripState | null;
}

export default function FogDashboard() {
  const api = isApiConfigured();
  const [config, setConfig] = useState<RoutesConfig | null>(api ? null : FALLBACK_CONFIG);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [details, setDetails] = useState<JourneyDetails | null>(null);

  useEffect(() => {
    if (!api) return;
    let alive = true;
    setConfig(null);
    setError(null);
    getRoutes().then((result) => {
      if (!alive) return;
      if (!result || !result.stations || !Array.isArray(result.corridors) || !result.corridors.length) {
        throw new Error("The API returned invalid route data.");
      }
      setConfig(result);
    }).catch((failure: unknown) => {
      if (!alive) return;
      setError(failure instanceof Error ? failure.message : "Could not reach the backend.");
    });
    return () => { alive = false; };
  }, [api, attempt]);

  if (!config) {
    if (!error) return <main className="fm-dashboard" aria-busy="true" />;
    return (
      <main className="fm-dashboard fm-loading-screen">
        <div className="fm-loading-box">
          <span className="fm-kicker">FOG MODE</span>
          <h1>Could not load routes</h1>
          <p>{error}</p>
          <button type="button" className="fm-primary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      </main>
    );
  }

  const source = api ? "api" as const : "local" as const;

  if (!details) {
    return <JourneySetup config={config} source={source} onStart={setDetails} />;
  }

  return <FogDashboardView config={config} source={source} details={details} onRestart={() => setDetails(null)} />;
}

function JourneySetup({ config, source, onStart }: { config: RoutesConfig; source: "api" | "local"; onStart: (details: JourneyDetails) => void }) {
  const journeys = useMemo(() => toJourneyRoutes(config), [config]);
  const [routeId, setRouteId] = useState(() => (journeys.find((item) => item.id === "lkoKaifiyaat") || journeys[0]).id);
  const [travelDate, setTravelDate] = useState(localDateValue);
  const [pace, setPace] = useState<Pace>("solo");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const route = journeys.find((item) => item.id === routeId) || journeys[0];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !route) return;
    setBusy(true);
    setError(null);
    if (source === "api") {
      try {
        const created = await createTrip({
          leg1Train: route.train1.number,
          leg1Name: route.train1.name,
          leg1Arr: route.train1.arrival,
          stnCode: route.stationCode,
          leg2Train: route.train2.number,
          leg2Name: route.train2.name,
          leg2Dep: route.train2.departure,
          email: contact.trim() || undefined,
          pace,
          delayMin: 0,
          staleMin: 4,
          platDelta: 0,
        });
        onStart({ routeId: route.id, travelDate, pace, contact, trip: created });
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not start monitoring. Check the backend and try again.");
        setBusy(false);
      }
      return;
    }
    onStart({ routeId: route.id, travelDate, pace, contact, trip: null });
  };

  if (!route) {
    return <main className="fm-dashboard"><div className="fm-empty">No route configuration is available. Check `data/routes.json`.</div></main>;
  }

  return (
    <motion.main className="fm-dashboard fm-setup-screen" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6, ease: "easeOut" }}>
      <div className="fm-content fm-setup-content" id="top">
        <section className="fm-setup-card">
          <div className="fm-setup-head">
            <span className="fm-kicker">JOURNEY DETAILS</span>
            <h1>Tell us about your trip</h1>
            <p>Choose your corridor and travel details. We'll start monitoring, fetch the station conditions and then open your dashboard.</p>
          </div>
          <form className="fm-setup-form" onSubmit={submit}>
            <div className="fm-form-grid">
              <label className="fm-field fm-field-route"><span>Corridor</span><select value={route.id} onChange={(event) => setRouteId(event.target.value)}>{journeys.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
              <label className="fm-field"><span>Travel date</span><input type="date" value={travelDate} onChange={(event) => setTravelDate(event.target.value)}/></label>
              <label className="fm-field"><span>Walking pace</span><select value={pace} onChange={(event) => setPace(event.target.value as Pace)}><option value="solo">Solo traveller</option><option value="family">Family / luggage</option></select></label>
              <label className="fm-field"><span>Email alerts <small>(optional)</small></span><input type="email" value={contact} onChange={(event) => setContact(event.target.value)} placeholder="you@example.com"/></label>
            </div>
            <div className="fm-setup-foot">
              <p><Footprints size={16}/> Estimated platform transfer <b>{Math.round(route.baseWalkMin * (pace === "family" ? 1.6 : 1))} min</b><span>·</span> {route.train1.number} → {route.train2.number}</p>
              <button type="submit" className="fm-primary-button" disabled={busy}>{busy ? "Starting monitoring…" : "Start monitoring"}<ArrowRight size={16}/></button>
            </div>
            {error && <div className="fm-setup-error"><TriangleAlert size={16}/><span>{error}</span></div>}
            <p className="fm-form-footnote">Train times come from {source === "api" ? "the backend routes file" : "the bundled routes.json"}. They are examples, not a live timetable.</p>
          </form>
        </section>
      </div>
    </motion.main>
  );
}

function FogDashboardView({ config, source, details, onRestart }: { config: RoutesConfig; source: "api" | "local"; details: JourneyDetails; onRestart: () => void }) {
  const journeys = useMemo(() => toJourneyRoutes(config), [config]);
  const route: JourneyRoute = useMemo(
    () => journeys.find((item) => item.id === details.routeId) || journeys[0],
    [journeys, details.routeId]
  );
  const initialTrip = details.trip;
  const [pace, setPace] = useState<Pace>(initialTrip?.pace ?? details.pace);
  const [delay, setDelay] = useState(initialTrip?.delayMin ?? 0);
  const [gpsAge, setGpsAge] = useState(initialTrip?.staleMin ?? 4);
  const [visibility, setVisibility] = useState(initialTrip?.visM ?? 180);
  const [platformDelta, setPlatformDelta] = useState(initialTrip?.platDelta ?? 0);
  const [secondTrain, setSecondTrain] = useState(initialTrip?.leg2Train ?? route?.train2.number ?? "");
  const [secondDeparture, setSecondDeparture] = useState(initialTrip?.leg2Dep ?? route?.train2.departure ?? "");
  const [trip, setTrip] = useState<TripState | null>(initialTrip);
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);
  const busy = false;
  const [syncBusy, setSyncBusy] = useState(false);
  const [simulationDirty, setSimulationDirty] = useState(false);
  const [notice, setNotice] = useState(() => initialTrip ? `Monitoring started for trip ${initialTrip.tripId}. Station visibility is ${initialTrip.visM}m at ${route.stationCode}.` : "Local preview mode. Start the backend and set NEXT_PUBLIC_API_BASE_URL to save trips.");
  const [noticeKind, setNoticeKind] = useState<"info" | "success" | "warning">(initialTrip ? "success" : "info");
  const [lastUpdated, setLastUpdated] = useState(initialTrip?.updatedAt || new Date().toISOString());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");

  useEffect(() => {
    const onScroll = () => {
      const mark = window.scrollY + window.innerHeight * 0.35;
      let current = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const el = document.getElementById(section.id);
        if (el && el.offsetTop <= mark) current = section.id;
      }
      setActiveSection(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const risk = useMemo(() => {
    if (!route) return null;
    const local = calculateRisk(route, {
      delayMin: delay,
      staleMin: gpsAge,
      visM: visibility,
      platDelta: platformDelta,
      pace,
      leg2Train: secondTrain,
      leg2Dep: secondDeparture,
    });
    if (!trip || simulationDirty) return local;
    return {
      ...local,
      status: backendRiskToUi(trip.status),
      marginMin: trip.marginMin,
      walkMin: trip.walkMin,
      staleBuf: trip.staleBuf,
      fogBuf: trip.fogBuf,
      alternatives: (trip.altTrains || []).map((item) => ({
        ...item,
        marginMin: item.marginMin ?? 0,
        catchable: Boolean(item.catchable),
      })),
    };
  }, [route, delay, gpsAge, visibility, platformDelta, pace, secondTrain, secondDeparture, trip, simulationDirty]);

  const riskLabel = risk?.status || "WATCH";
  const tone = statusTone(riskLabel);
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
        setNotice("Could not refresh the trip. Keeping the last known state.");
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [trip?.tripId, applyServerTrip, simulationDirty]);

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
    }
  };

  const applyPreset = (preset: PresetId) => {
    setActivePreset(preset);
    if (preset === "delay60") patchSimulation({ delay: Math.min(180, delay + 60) });
    if (preset === "gps45") patchSimulation({ gpsAge: 45 });
    if (preset === "visibility80") patchSimulation({ visibility: 80 });
    if (preset === "platformChange") patchSimulation({ platformDelta: 12 });
    const label = PRESETS.find((item) => item.id === preset)?.title || "Simulation scenario";
    setNotice(`${label} applied locally. Review the updated connection margin below.`);
    setNoticeKind("info");
  };

  const scrollToOverview = () => window.scrollTo({ top: 0, behavior: "smooth" });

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
      scrollToOverview();
      return;
    }
    setSyncBusy(true);
    const payload: SimulationPayload = { delayMin: delay, staleMin: gpsAge, visM: visibility, platDelta: platformDelta };
    try {
      const result = await simulateTrip(trip.tripId, payload);
      applyServerTrip(result);
      setNotice("Scenario synced · backend risk calculation returned successfully.");
      setNoticeKind("success");
      scrollToOverview();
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
    }
  };

  const selectBackup = async (trainNo: string, name: string, dep: string) => {
    setSecondTrain(trainNo);
    setSecondDeparture(dep);
    setSimulationDirty(true);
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

  const effectiveRisk = riskLabel;
  const transferRequirement = risk ? risk.walkMin + risk.staleBuf + risk.fogBuf : 0;
  const margin = risk?.marginMin ?? 0;
  const orderedAlternatives = risk?.alternatives.slice().sort((a, b) => a.marginMin - b.marginMin).reverse() || [];
  const dataLabel = trip ? "SAVED TRIP" : "PREVIEW DATA";
  const gpsLabel = gpsAge >= 30 ? "Stale telemetry" : gpsAge >= 10 ? "Aging telemetry" : "Recent sample";

  if (!route || !risk) return <main className="fm-dashboard"><div className="fm-empty">No route configuration is available. Check `data/routes.json`.</div></main>;

  return (
    <motion.main className="fm-dashboard" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.05, ease: "easeOut" }}>
      <div className="fm-content" id="top">
        <button className={`fm-icon-button fm-settings-button${settingsOpen ? " active" : ""}`} type="button" onClick={() => setSettingsOpen((value) => !value)} aria-label="Open settings"><Settings2 size={17}/></button>

        <header className="fm-page-title">
          <div>
            <span className="fm-kicker">YOUR JOURNEY</span>
            <h1>{route.from} to {route.to}</h1>
            <p>Change at {route.interchange} <i>·</i> {details.travelDate} <i>·</i> Train {route.train1.number} → {secondTrain} <i>·</i> {route.platforms} platforms</p>
          </div>
          <button className="fm-quiet-button" type="button" onClick={onRestart}>Change journey<ArrowRight size={15}/></button>
        </header>

        {settingsOpen && <motion.section className="fm-panel fm-settings-panel" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
          <div className="fm-panel-head"><div><span className="fm-kicker">SETTINGS</span><h2>Connection details</h2></div><button className="fm-quiet-button" onClick={() => setSettingsOpen(false)}><X size={15}/> Close</button></div>
          <div className="fm-settings-grid"><div><span>API endpoint</span><b>{isApiConfigured() ? "Configured" : "Not configured"}</b></div><div><span>Routes</span><b>{source === "api" ? "Loaded from /routes" : "Bundled routes.json"}</b></div><div><span>Trip</span><b>{trip ? `Saved · ${trip.tripId}` : "Local preview"}</b></div><div><span>Travel date</span><b>{details.travelDate}</b></div></div>
        </motion.section>}

        <section className="fm-overview fm-system" id="overview">
          <article className={`fm-panel fm-risk-panel ${tone}`}>
            <div className="fm-panel-head"><div><span className="fm-kicker">CONNECTION RISK</span><h2>Can you make the connection?</h2></div><ShieldCheck size={20}/></div>
            <div className="fm-risk-content">
              <div className="fm-risk-ring"><span className="fm-risk-ring-inner">{margin > 0 ? "+" : ""}{margin}<small>MIN</small></span></div>
              <div className="fm-risk-text"><div className={`fm-risk-label ${tone}`}>{effectiveRisk}</div><p>{statusCopy(effectiveRisk)}</p><span className="fm-risk-formula">Effective transfer margin</span></div>
            </div>
            <div className="fm-risk-stats"><div><span>Scheduled gap</span><b>{risk.scheduledGap} min</b></div><div><span>Transfer time</span><b>{transferRequirement} min</b></div><div><span>After delay</span><b>{risk.availableAfterDelay} min</b></div></div>
          </article>

          <div className="fm-input-list">
            <article className="fm-panel fm-input-card">
              <span className="fm-metric-icon"><Clock3 size={18}/></span>
              <div className="fm-input-text">
                <span className="fm-kicker">TRAIN 1 ARRIVAL</span>
                <strong>Scheduled {formatTime(route.train1.arrival)} <i>·</i> +{delay} min delay</strong>
                <small>Train {route.train1.number} <i>·</i> {route.train1.name}</small>
              </div>
              <b className="fm-input-value">{formatTime(risk.estimatedArrival)}</b>
            </article>

            <article className="fm-panel fm-input-card">
              <span className="fm-metric-icon fog"><CloudFog size={18}/></span>
              <div className="fm-input-text">
                <span className="fm-kicker">VISIBILITY</span>
                <strong>{stationFogLabel(visibility)} at {route.stationCode}</strong>
                <small>{risk.fogBuf} min fog buffer <i>·</i> {trip && !simulationDirty ? "backend sample" : "preview input"}</small>
              </div>
              <b className="fm-input-value">{visibility.toLocaleString("en-IN")}<small>m</small></b>
            </article>

            <article className="fm-panel fm-input-card">
              <span className="fm-metric-icon gps"><RadioTower size={18}/></span>
              <div className="fm-input-text">
                <span className="fm-kicker">GPS AGE</span>
                <strong>{gpsLabel}</strong>
                <small>{risk.staleBuf} min staleness buffer added</small>
              </div>
              <b className="fm-input-value">{gpsAge}<small>min</small></b>
            </article>
          </div>
        </section>

        <section className="fm-panel fm-timeline-panel fm-system" id="timeline">
          <div className="fm-panel-head">
            <div><span className="fm-kicker">TIMELINE</span><h2>Connection timeline</h2></div>
            <div className="fm-timeline-meta">
              <span className="fm-source-tag"><i/> {dataLabel}</span>
              <span className="fm-update-tag">Updated {trip ? ageLabel(lastUpdated) : "local preview"}</span>
              <button className="fm-icon-inline" type="button" onClick={refreshTrip} disabled={!trip || busy || simulationDirty} aria-label="Refresh trip status"><RefreshCw size={15}/></button>
            </div>
          </div>
          <div className="fm-timeline">
            <div className="fm-timepoint"><span className="fm-time-icon train"><TrainFront size={17}/></span><div><small>TRAIN 1 ARRIVAL</small><b>{formatTime(route.train1.arrival)}</b><span>{route.train1.number} · {route.train1.name}</span></div></div>
            <div className="fm-timepoint fm-delay-point"><span className="fm-time-icon delay"><Wind size={17}/></span><div><small>DELAY</small><b>+{delay} min</b><span>Estimated arrival {formatTime(risk.estimatedArrival)}</span></div></div>
            <div className="fm-timepoint"><span className="fm-time-icon walk"><Footprints size={17}/></span><div><small>INTERCHANGE WALK</small><b>{risk.walkMin} min</b><span>{route.platforms} platforms · {route.stationCode}</span></div></div>
            <div className="fm-timepoint"><span className="fm-time-icon train"><TrainFront size={17}/></span><div><small>TRAIN 2 DEPARTURE</small><b>{formatTime(secondDeparture)}</b><span>{secondTrain} · {secondTrain === route.train2.number ? route.train2.name : "Selected alternative"}</span></div></div>
          </div>
          <div className={`fm-timeline-conclusion ${tone}`}><span>{effectiveRisk === "SAFE" ? <Check size={17}/> : <TriangleAlert size={17}/>}</span><p>{effectiveRisk === "SAFE" ? `${margin} minutes remain after the transfer buffers.` : effectiveRisk === "WATCH" ? `Only ${margin} minutes remain after transfer, fog and GPS buffers.` : margin >= 0 ? `Only ${margin} minutes remain. This connection is vulnerable to a small change.` : `The connection is overrun by ${Math.abs(margin)} minutes.`}</p></div>
        </section>

        <section className="fm-system" id="alternatives">
          <article className="fm-panel fm-alternatives-panel">
            <div className="fm-panel-head"><div><span className="fm-kicker">BACKUPS</span><h2>Alternative trains</h2></div><span className="fm-alt-count">{orderedAlternatives.filter((item) => item.catchable).length} catchable</span></div>
            <p className="fm-section-description">Checked with the same arrival, walk, fog and GPS buffers.</p>
            <div className="fm-alternative-list">
              {orderedAlternatives.length ? orderedAlternatives.map((item) => (
                <div className={`fm-alternative ${item.catchable ? "catchable" : "unavailable"}`} key={item.trainNo}>
                  <div className="fm-alt-time">{formatTime(item.dep)}</div><div className="fm-alt-info"><b>{item.trainNo} · {item.name}</b><span>{item.catchable ? "Catchable in this scenario" : "Not catchable in this scenario"}</span></div><div className="fm-alt-margin"><b>{item.marginMin > 0 ? "+" : ""}{item.marginMin}m</b><small>margin</small></div>
                  <button type="button" disabled={!item.catchable} className="fm-use-backup" onClick={() => selectBackup(item.trainNo, item.name, item.dep)}>{secondTrain === item.trainNo ? "Selected" : "Use train"}<ArrowUpRight size={14}/></button>
                </div>
              )) : <div className="fm-empty-state">No alternative trains are listed for this corridor.</div>}
            </div>
            <p className="fm-disclaimer">Departures are examples from routes.json, not seat availability or booking results.</p>
          </article>
        </section>

        <section className="fm-system" id="simulator">
          <article className="fm-panel fm-simulator-panel">
            <div className="fm-panel-head"><div><span className="fm-kicker">TEST CONDITIONS</span><h2>Simulator</h2></div><span className="fm-sim-mark"><SlidersHorizontal size={17}/></span></div>
            <p className="fm-section-description">Change the conditions and watch the margin update.</p>
            <div className="fm-sim-grid">
              <div className="fm-slider-field"><div><label htmlFor="delay-slider">Train 1 delay</label><b>+{delay} min</b></div><input id="delay-slider" type="range" min="0" max="180" step="5" value={delay} onChange={(event) => patchSimulation({ delay: Number(event.target.value) })}/><div className="fm-range-labels"><span>On time</span><span>180 min</span></div></div>
              <div className="fm-slider-field"><div><label htmlFor="gps-slider">GPS silence</label><b>{gpsAge} min</b></div><input id="gps-slider" type="range" min="0" max="60" step="1" value={gpsAge} onChange={(event) => patchSimulation({ gpsAge: Number(event.target.value) })}/><div className="fm-range-labels"><span>Fresh</span><span>60 min</span></div></div>
              <div className="fm-slider-field"><div><label htmlFor="visibility-slider">Visibility</label><b>{visibility} m</b></div><input id="visibility-slider" type="range" min="50" max="1200" step="10" value={visibility} onChange={(event) => patchSimulation({ visibility: Number(event.target.value) })}/><div className="fm-range-labels"><span>Dense fog · 50m</span><span>Clear · 1200m</span></div></div>
              <div className="fm-slider-field"><div><label htmlFor="platform-slider">Platform distance penalty</label><b>+{platformDelta}</b></div><input id="platform-slider" type="range" min="0" max="14" step="1" value={platformDelta} onChange={(event) => patchSimulation({ platformDelta: Number(event.target.value) })}/><div className="fm-range-labels"><span>No change</span><span>14 platforms</span></div></div>
            </div>
            <div className="fm-preset-grid">{PRESETS.map((preset) => { const Icon = preset.icon; return <button type="button" key={preset.id} className={`fm-preset ${activePreset === preset.id ? "selected" : ""}`} onClick={() => applyPreset(preset.id)}><Icon size={14}/><span><b>{preset.title}</b><small>{preset.detail}</small></span></button>; })}</div>
            <div className="fm-sim-actions"><button type="button" className="fm-reset-button" disabled={syncBusy} onClick={resetSimulation}><RefreshCw size={14}/> Reset</button><button type="button" className="fm-sync-button" disabled={syncBusy || !simulationDirty} onClick={syncSimulation}>{syncBusy ? "Syncing…" : trip && trip.pace !== pace ? "Create new trip to save pace" : trip ? "Sync with backend" : "Apply preview"}<ArrowRight size={15}/></button></div>
            {simulationDirty && <p className="fm-unsynced-note">Scenario changed locally. Sync to save it to the trip.</p>}
          </article>
        </section>

        <div className={`fm-system-notice ${noticeKind}`}><span className="fm-notice-icon">{noticeKind === "success" ? <Check size={15}/> : noticeKind === "warning" ? <TriangleAlert size={15}/> : <Activity size={15}/>}</span><span>{notice}</span><span className="fm-notice-source">{trip ? `TRIP ${trip.tripId}` : "NO SAVED TRIP"}</span></div>
        <footer className="fm-footer"><span>FOG MODE · CONNECTION PROTECTION</span><span>Train positions and live timetables are not connected. Sample values are labelled.</span></footer>
      </div>

      <nav className="fm-bottom-nav" aria-label="Dashboard sections">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <a key={section.id} href={`#${section.id}`} className={activeSection === section.id ? "active" : ""} onClick={() => setActiveSection(section.id)}>
              <Icon size={16}/><span>{section.label}</span>
            </a>
          );
        })}
      </nav>
    </motion.main>
  );
}
