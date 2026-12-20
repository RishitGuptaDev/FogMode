import type { AlternativeTrain, Corridor, RoutesConfig, Station } from "./api";

export type UiRisk = "SAFE" | "WATCH" | "AT RISK" | "LIKELY MISSED";

export interface JourneyRoute {
  id: string;
  label: string;
  from: string;
  to: string;
  interchange: string;
  stationCode: string;
  platforms: number;
  baseWalkMin: number;
  train1: { number: string; name: string; arrival: string };
  train2: { number: string; name: string; departure: string };
  backups: AlternativeTrain[];
}

export interface RiskInputs {
  delayMin: number;
  staleMin: number;
  visM: number;
  platDelta: number;
  pace: "solo" | "family";
  leg2Train: string;
  leg2Dep: string;
}

export interface RiskResult {
  status: UiRisk;
  scheduledGap: number;
  estimatedArrival: string;
  availableAfterDelay: number;
  walkMin: number;
  staleBuf: number;
  fogBuf: number;
  marginMin: number;
  alternatives: (AlternativeTrain & { marginMin: number; catchable: boolean })[];
}

export function toJourneyRoutes(config: RoutesConfig): JourneyRoute[] {
  return config.corridors.map((corridor: Corridor) => {
    const station: Station = config.stations[corridor.stnCode];
    const via = corridor.label.split(" via ");
    const endpoints = (via[0] || "Journey to destination").split(" to ");
    return {
      id: corridor.id,
      label: corridor.label,
      from: endpoints[0] || "Origin",
      to: endpoints[1] || "Destination",
      interchange: station?.name || corridor.stnCode,
      stationCode: corridor.stnCode,
      platforms: station?.platforms || 0,
      baseWalkMin: station?.baseWalkMin || 10,
      train1: { number: corridor.leg1Train, name: corridor.leg1Name, arrival: corridor.leg1Arr },
      train2: { number: corridor.leg2Train, name: corridor.leg2Name, departure: corridor.leg2Dep },
      backups: corridor.altTrains || [],
    };
  });
}

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function gapMinutes(arrival: string, departure: string): number {
  let gap = toMinutes(departure) - toMinutes(arrival);
  if (gap < 0) gap += 24 * 60;
  return gap;
}

export function addMinutes(time: string, amount: number): string {
  const total = (toMinutes(time) + amount + 24 * 60) % (24 * 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function formatDuration(value: number): string {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value} min`;
}

export function calculateRisk(route: JourneyRoute, inputs: RiskInputs): RiskResult {
  const scheduledGap = gapMinutes(route.train1.arrival, inputs.leg2Dep);
  const walkMin = Math.round((route.baseWalkMin + Math.max(0, inputs.platDelta) * 1.1) * (inputs.pace === "family" ? 1.6 : 1));
  const staleBuf = Math.round(Math.min(30, inputs.staleMin * 0.35));
  const fogBuf = inputs.visM < 150 ? 18 : inputs.visM < 400 ? 10 : inputs.visM < 800 ? 4 : 0;
  const marginMin = scheduledGap - inputs.delayMin - walkMin - staleBuf - fogBuf;
  const status: UiRisk = marginMin >= 20
    ? "SAFE"
    : marginMin >= 8
      ? "WATCH"
      : marginMin >= 0
        ? "AT RISK"
        : "LIKELY MISSED";

  const alternatives = route.backups.map((alt) => {
    const altMargin = gapMinutes(route.train1.arrival, alt.dep) - inputs.delayMin - walkMin - staleBuf - fogBuf;
    return { ...alt, marginMin: altMargin, catchable: altMargin >= 5 };
  });

  return {
    status,
    scheduledGap,
    estimatedArrival: addMinutes(route.train1.arrival, inputs.delayMin),
    availableAfterDelay: scheduledGap - inputs.delayMin,
    walkMin,
    staleBuf,
    fogBuf,
    marginMin,
    alternatives,
  };
}

export function backendRiskToUi(status: string): UiRisk {
  if (status === "AT_RISK") return "AT RISK";
  if (status === "LIKELY_MISSED") return "LIKELY MISSED";
  if (status === "SAFE" || status === "WATCH") return status;
  return "WATCH";
}

export function localDateValue(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function stationFogLabel(visibility: number): string {
  if (visibility < 150) return "Dense fog";
  if (visibility < 400) return "Moderate fog";
  if (visibility < 800) return "Mist / reduced visibility";
  return "Clearer conditions";
}
