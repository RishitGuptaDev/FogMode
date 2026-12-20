export type BackendRiskStatus = "SAFE" | "WATCH" | "AT_RISK" | "LIKELY_MISSED";

export interface Station {
  lat: number;
  lon: number;
  name: string;
  platforms: number;
  baseWalkMin: number;
}

export interface AlternativeTrain {
  trainNo: string;
  name: string;
  dep: string;
  marginMin?: number;
  catchable?: boolean;
}

export interface Corridor {
  id: string;
  label: string;
  leg1Train: string;
  leg1Name: string;
  leg1Arr: string;
  stnCode: string;
  leg2Train: string;
  leg2Name: string;
  leg2Dep: string;
  altTrains: AlternativeTrain[];
}

export interface RoutesConfig {
  stations: Record<string, Station>;
  corridors: Corridor[];
}

export interface TripAlert {
  id: string;
  status: string;
  msg: string;
  ts: string;
}

export interface TripState {
  tripId: string;
  leg1Train: string;
  leg1Name: string;
  leg1Arr: string;
  stnCode: string;
  leg2Train: string;
  leg2Name: string;
  leg2Dep: string;
  email?: string;
  pace: "solo" | "family";
  delayMin: number;
  staleMin: number;
  platDelta: number;
  visM: number;
  walkMin: number;
  staleBuf: number;
  fogBuf: number;
  marginMin: number;
  status: BackendRiskStatus;
  reason: string;
  altTrains: AlternativeTrain[];
  updatedAt: string;
  alerts: TripAlert[];
  simMode?: boolean;
}

export interface CreateTripPayload {
  leg1Train: string;
  leg1Name: string;
  leg1Arr: string;
  stnCode: string;
  leg2Train: string;
  leg2Name: string;
  leg2Dep: string;
  email?: string;
  pace: "solo" | "family";
  delayMin: number;
  staleMin: number;
  platDelta: number;
  // Omit visM on create to let the backend sample station visibility from Open-Meteo.
  visM?: number;
}

export interface SimulationPayload {
  delayMin?: number;
  staleMin?: number;
  visM?: number;
  platDelta?: number;
  leg2Train?: string;
  leg2Dep?: string;
  reset?: boolean;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
export const isApiConfigured = () => Boolean(API_BASE);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_BASE) throw new Error("NEXT_PUBLIC_API_BASE_URL is not configured");

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });

  const raw = await response.text();
  let data: unknown = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("The Fog Mode API returned an unreadable response.");
  }

  if (!response.ok) {
    const detail = typeof data === "object" && data !== null && "error" in data
      ? String((data as { error: unknown }).error)
      : `HTTP ${response.status}`;
    throw new Error(detail);
  }
  return data as T;
}

export const getRoutes = () => request<RoutesConfig>("/routes");
export const createTrip = (payload: CreateTripPayload) =>
  request<TripState>("/trips", { method: "POST", body: JSON.stringify(payload) });
export const getTrip = (id: string) =>
  request<TripState>(`/trips/${encodeURIComponent(id)}`);
export const simulateTrip = (id: string, payload: SimulationPayload) =>
  request<TripState>(`/trips/${encodeURIComponent(id)}/simulate`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
