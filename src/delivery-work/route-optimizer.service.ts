import { Injectable, Logger } from '@nestjs/common';
import { RouteProvider } from '@prisma/client';
import axios, { isAxiosError } from 'axios';
import {
  encodePolyline,
  estimateLeg,
  haversineMeters,
  LatLng,
} from './geo.util';

export interface RouteStopInput extends LatLng {
  id: string;
}

export interface RouteLeg {
  distanceMeters: number;
  durationSeconds: number;
}

/** One Google Routes API request (or the reason none was made). Never holds the key. */
export interface GoogleAttempt {
  ok: boolean;
  stops: number;
  travelMode?: 'TWO_WHEELER' | 'DRIVE';
  httpStatus?: number;
  durationMs?: number;
  polylineChars?: number;
  message?: string;
}

export interface OptimizedRoute {
  attempts: GoogleAttempt[];
  /** Leg from the last stop back to `returnTo`; null for an open route. */
  returnLeg: RouteLeg | null;
  /** Stop ids in visiting order. */
  order: string[];
  /** Leg arriving at each stop (from the previous stop / origin). */
  legs: Map<string, RouteLeg>;
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  /**
   * Encoded polylines, one per chunk of stops. Road geometry from Google, or straight
   * lines between the stops for a chunk Google could not route.
   */
  polylines: string[];
  provider: RouteProvider;
  /** Why straight lines were used; null when Google routed every chunk. */
  error: string | null;
}

const ROUTES_API_URL =
  'https://routes.googleapis.com/directions/v2:computeRoutes';

// Routes API caps waypoint optimisation at 25 intermediates; plus the destination,
// that's 26 stops per request. Longer routes are split into consecutive chunks.
const MAX_STOPS_PER_REQUEST = 26;

/** The subset of the Routes API computeRoutes response requested via FIELD_MASK. */
interface ComputeRoutesResponse {
  routes?: {
    optimizedIntermediateWaypointIndex?: number[];
    distanceMeters?: number;
    duration?: string;
    legs?: { distanceMeters?: number; duration?: string }[];
    polyline?: { encodedPolyline?: string };
  }[];
}

/** After a 401/403 (key not allowed to call the Routes API), skip Google for this long. */
const AUTH_FAILURE_COOLDOWN_MS = 60 * 1000;

interface GoogleApiErrorBody {
  error?: {
    message?: string;
    status?: string;
    details?: { reason?: string; metadata?: Record<string, string> }[];
  };
}

const FIELD_MASK = [
  'routes.optimizedIntermediateWaypointIndex',
  'routes.distanceMeters',
  'routes.duration',
  'routes.legs.distanceMeters',
  'routes.legs.duration',
  'routes.polyline.encodedPolyline',
].join(',');

/**
 * Orders delivery stops into the fastest two-wheeler route from an origin (the mess).
 *
 * 1. A local nearest-neighbour + 2-opt pass on straight-line distance gives a good
 *    global order for any number of stops (and is the full answer when Google is
 *    unavailable).
 * 2. If GOOGLE_MAPS_API_KEY is set, that order is split into ≤26-stop chunks and each
 *    chunk is re-optimised by the Google Routes API (travelMode TWO_WHEELER, traffic
 *    aware, optimizeWaypointOrder), which also supplies real road distances, ETAs
 *    and a polyline for the map. A chunk falls back to DRIVE if TWO_WHEELER is
 *    rejected, and to the heuristic order if the API fails entirely.
 */
@Injectable()
export class RouteOptimizerService {
  private readonly logger = new Logger(RouteOptimizerService.name);
  /** Google is skipped until this time after an auth/permission failure. */
  private googleDisabledUntil = 0;
  /** Reason of the most recent Google failure, reported while it is being skipped. */
  private lastGoogleError: string | null = null;

  async optimize(
    origin: LatLng,
    stops: RouteStopInput[],
    /**
     * keepOrder draws the line through the stops as given, without re-sorting.
     * returnTo makes a round trip that ends there (the mess).
     */
    {
      keepOrder = false,
      returnTo,
    }: { keepOrder?: boolean; returnTo?: LatLng } = {},
  ): Promise<OptimizedRoute> {
    const attempts: GoogleAttempt[] = [];
    const empty: OptimizedRoute = {
      attempts,
      returnLeg: null,
      order: [],
      legs: new Map(),
      totalDistanceMeters: 0,
      totalDurationSeconds: 0,
      polylines: [],
      provider: RouteProvider.HEURISTIC,
      error: null,
    };
    if (stops.length === 0) return empty;

    const heuristicOrder = keepOrder
      ? stops
      : this.heuristicOrder(origin, stops, returnTo);
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;

    const order: RouteStopInput[] = [];
    const legs = new Map<string, RouteLeg>();
    const polylines: string[] = [];
    let googleChunks = 0;
    let heuristicChunks = 0;
    let error: string | null = null;
    if (!apiKey) {
      error = 'GOOGLE_MAPS_API_KEY is not set';
      this.logger.warn(
        `${error} — drawing straight lines for ${stops.length} stops`,
      );
      attempts.push({ ok: false, stops: stops.length, message: error });
    }

    // On a round trip the return point takes the destination's place in the last
    // request, so one stop fewer fits.
    const chunkSize = returnTo
      ? MAX_STOPS_PER_REQUEST - 1
      : MAX_STOPS_PER_REQUEST;
    let returnLeg: RouteLeg | null = null;

    let current: LatLng = origin;
    for (let i = 0; i < heuristicOrder.length; i += chunkSize) {
      const chunk = heuristicOrder.slice(i, i + chunkSize);
      const end = i + chunkSize >= heuristicOrder.length ? returnTo : undefined;
      const coolingDown = Date.now() < this.googleDisabledUntil;
      if (apiKey && coolingDown) {
        const message = `Not called, retrying shortly after: ${this.lastGoogleError}`;
        this.logger.warn(message);
        attempts.push({ ok: false, stops: chunk.length, message });
      }
      const google =
        apiKey && !coolingDown
          ? await this.optimizeChunkWithGoogle(
              apiKey,
              current,
              chunk,
              keepOrder,
              attempts,
              end,
            )
          : null;

      if (google) {
        googleChunks++;
        if (google.returnLeg) returnLeg = google.returnLeg;
        google.order.forEach((s, idx) => {
          order.push(s);
          legs.set(s.id, google.legs[idx]);
        });
        if (google.polyline) {
          polylines.push(google.polyline);
        } else {
          error = 'Google Routes API returned no polyline';
          this.logger.warn(`${error} for ${chunk.length} stops`);
          polylines.push(
            encodePolyline([current, ...google.order, ...(end ? [end] : [])]),
          );
        }
      } else {
        if (apiKey) error = this.lastGoogleError;
        polylines.push(
          encodePolyline([current, ...chunk, ...(end ? [end] : [])]),
        );
        heuristicChunks++;
        let prev = current;
        for (const s of chunk) {
          order.push(s);
          legs.set(s.id, estimateLeg(prev, s));
          prev = s;
        }
        if (end) returnLeg = estimateLeg(prev, end);
      }
      current = order[order.length - 1];
    }

    let totalDistanceMeters = 0;
    let totalDurationSeconds = 0;
    for (const leg of [...legs.values(), ...(returnLeg ? [returnLeg] : [])]) {
      totalDistanceMeters += leg.distanceMeters;
      totalDurationSeconds += leg.durationSeconds;
    }

    return {
      attempts,
      returnLeg,
      order: order.map((s) => s.id),
      legs,
      totalDistanceMeters,
      totalDurationSeconds,
      polylines,
      provider:
        heuristicChunks === 0
          ? RouteProvider.GOOGLE
          : googleChunks === 0
            ? RouteProvider.HEURISTIC
            : RouteProvider.MIXED,
      error,
    };
  }

  // ─── Google Routes API ────────────────────────────────────────────────────

  private async optimizeChunkWithGoogle(
    apiKey: string,
    origin: LatLng,
    chunk: RouteStopInput[],
    keepOrder: boolean,
    attempts: GoogleAttempt[],
    returnTo?: LatLng,
  ): Promise<{
    returnLeg?: RouteLeg;
    order: RouteStopInput[];
    legs: RouteLeg[];
    polyline?: string;
  } | null> {
    for (const travelMode of ['TWO_WHEELER', 'DRIVE'] as const) {
      const startedAt = Date.now();
      try {
        const result = await this.callRoutesApi(
          apiKey,
          origin,
          chunk,
          travelMode,
          keepOrder,
          returnTo,
        );
        attempts.push({
          ok: true,
          stops: chunk.length,
          travelMode,
          httpStatus: 200,
          durationMs: Date.now() - startedAt,
          polylineChars: result.polyline?.length ?? 0,
        });
        this.logger.log(
          `Google Routes (${travelMode}) ok: ${chunk.length} stops, ` +
            `polyline ${result.polyline?.length ?? 0} chars, ${Date.now() - startedAt}ms`,
        );
        return result;
      } catch (err: unknown) {
        const status = isAxiosError(err) ? err.response?.status : undefined;
        const apiError = isAxiosError<GoogleApiErrorBody>(err)
          ? err.response?.data?.error
          : undefined;
        const message =
          apiError?.message ??
          (err instanceof Error ? err.message : String(err));
        // e.g. SERVICE_DISABLED, API_KEY_SERVICE_BLOCKED, BILLING_DISABLED,
        // API_KEY_HTTP_REFERRER_BLOCKED, API_KEY_IP_ADDRESS_BLOCKED.
        const reasons = (apiError?.details ?? [])
          .map((d) => d.reason)
          .filter(Boolean)
          .join(',');
        this.lastGoogleError =
          `Google Routes API ${status ?? 'request failed'}: ${message}` +
          (reasons ? ` [${reasons}]` : '');
        attempts.push({
          ok: false,
          stops: chunk.length,
          travelMode,
          httpStatus: status,
          durationMs: Date.now() - startedAt,
          message: this.lastGoogleError,
        });

        if (status === 401 || status === 403) {
          this.googleDisabledUntil = Date.now() + AUTH_FAILURE_COOLDOWN_MS;
          this.logger.error(
            `Google Routes API rejected the key (${status} ${apiError?.status ?? ''}` +
              `${reasons ? ` ${reasons}` : ''}): ${message} — using heuristic routes for the next ` +
              `${AUTH_FAILURE_COOLDOWN_MS / 60000} min. Enable "Routes API" (routes.googleapis.com) ` +
              `with billing on the key's Google Cloud project, and allow it in the key's API restrictions.`,
          );
          return null;
        }

        this.logger.warn(
          `Google Routes (${travelMode}) failed for ${chunk.length} stops after ` +
            `${Date.now() - startedAt}ms: ${status ?? ''} ${message}${reasons ? ` [${reasons}]` : ''}`,
        );
        // Only a request-shape rejection (e.g. TWO_WHEELER unsupported in the region)
        // is worth retrying with DRIVE; auth/quota/network errors won't change.
        if (status !== 400) return null;
      }
    }
    return null;
  }

  private async callRoutesApi(
    apiKey: string,
    origin: LatLng,
    chunk: RouteStopInput[],
    travelMode: 'TWO_WHEELER' | 'DRIVE',
    keepOrder: boolean,
    returnTo?: LatLng,
  ) {
    const destination = returnTo ?? chunk[chunk.length - 1];
    const intermediates = returnTo ? chunk : chunk.slice(0, -1);
    const waypoint = (p: LatLng) => ({
      location: { latLng: { latitude: p.lat, longitude: p.lng } },
    });

    const { data } = await axios.post<ComputeRoutesResponse>(
      ROUTES_API_URL,
      {
        origin: waypoint(origin),
        destination: waypoint(destination),
        intermediates: intermediates.map(waypoint),
        travelMode,
        routingPreference: 'TRAFFIC_AWARE',
        optimizeWaypointOrder: !keepOrder && intermediates.length >= 2,
        units: 'METRIC',
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': FIELD_MASK,
        },
        timeout: 15_000,
      },
    );

    const route = data?.routes?.[0];
    if (!route) throw new Error('No route returned');

    const idx = route.optimizedIntermediateWaypointIndex;
    const optimizedIntermediates =
      Array.isArray(idx) &&
      idx.length === intermediates.length &&
      idx.every((i) => i >= 0 && i < intermediates.length)
        ? idx.map((i) => intermediates[i])
        : intermediates;

    const order = returnTo
      ? optimizedIntermediates
      : [...optimizedIntermediates, chunk[chunk.length - 1]];
    const rawLegs = route.legs ?? [];
    let prev: LatLng = origin;
    const legs = order.map((stop, i) => {
      const leg = rawLegs[i];
      const fallback = estimateLeg(prev, stop);
      prev = stop;
      return leg
        ? {
            distanceMeters: Number(
              leg.distanceMeters ?? fallback.distanceMeters,
            ),
            durationSeconds:
              parseDuration(leg.duration) ?? fallback.durationSeconds,
          }
        : fallback;
    });

    let returnLeg: RouteLeg | undefined;
    if (returnTo) {
      const raw = rawLegs[order.length];
      const fallback = estimateLeg(prev, returnTo);
      returnLeg = {
        distanceMeters: Number(raw?.distanceMeters ?? fallback.distanceMeters),
        durationSeconds:
          parseDuration(raw?.duration) ?? fallback.durationSeconds,
      };
    }

    return {
      returnLeg,
      order,
      legs,
      polyline: route.polyline?.encodedPolyline,
    };
  }

  // ─── Local heuristic: nearest neighbour + 2-opt (open path, fixed start) ──

  heuristicOrder(
    origin: LatLng,
    stops: RouteStopInput[],
    returnTo?: LatLng,
  ): RouteStopInput[] {
    // Nearest neighbour from the origin.
    const remaining = [...stops];
    const path: RouteStopInput[] = [];
    let current: LatLng = origin;
    while (remaining.length) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineMeters(current, remaining[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      current = remaining[bestIdx];
      path.push(remaining.splice(bestIdx, 1)[0]);
    }

    // 2-opt improvement. nodes[0] is the fixed origin; the path ends at returnTo,
    // or is open-ended without one.
    const nodes: LatLng[] = [origin, ...path];
    const n = nodes.length;
    const d = (a: number, b: number) => {
      const to = b < n ? nodes[b] : returnTo;
      return to ? haversineMeters(nodes[a], to) : 0;
    };

    let improved = true;
    let passes = 0;
    while (improved && passes < 50) {
      improved = false;
      passes++;
      for (let i = 0; i < n - 2; i++) {
        for (let k = i + 2; k < n; k++) {
          const delta = d(i, k) + d(i + 1, k + 1) - d(i, i + 1) - d(k, k + 1);
          if (delta < -0.5) {
            // Reverse nodes[i+1..k].
            let a = i + 1;
            let b = k;
            while (a < b) {
              [nodes[a], nodes[b]] = [nodes[b], nodes[a]];
              a++;
              b--;
            }
            improved = true;
          }
        }
      }
    }

    return nodes.slice(1) as RouteStopInput[];
  }
}

function parseDuration(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const n = parseFloat(v.replace(/s$/, ''));
  return Number.isFinite(n) ? Math.round(n) : undefined;
}
