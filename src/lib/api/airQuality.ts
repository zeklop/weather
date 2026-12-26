import type { AirQualityData, PollenLevels, Pollutants } from '$lib/types';
import { geoId } from '$lib/api/geocoding';
import { FRESH_MS } from '$lib/cache/limits';

const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const TIMEOUT_MS = 8000;
const AQI_CACHE_MAX = 16;

type CachedAirQuality = { data: AirQualityData; fetchedAt: number };
const aqiCache = new Map<string, CachedAirQuality>();
const inFlightAqi = new Map<string, Promise<AirQualityResult>>();

export function getCachedAirQuality(
	latitude: number,
	longitude: number,
	now = Date.now()
): CachedAirQuality | null {
	if (typeof window === 'undefined') return null;
	const key = geoId(latitude, longitude);
	const entry = aqiCache.get(key);
	if (!entry) return null;
	if (now - entry.fetchedAt > FRESH_MS) {
		aqiCache.delete(key);
		return null;
	}
	// LRU touch
	aqiCache.delete(key);
	aqiCache.set(key, entry);
	return entry;
}

function setCachedAirQuality(latitude: number, longitude: number, data: AirQualityData, now = Date.now()): void {
	if (typeof window === 'undefined') return;
	const key = geoId(latitude, longitude);
	aqiCache.delete(key);
	aqiCache.set(key, { data, fetchedAt: now });
	while (aqiCache.size > AQI_CACHE_MAX) {
		const oldest = aqiCache.keys().next().value;
		if (oldest === undefined) break;
		aqiCache.delete(oldest);
	}
}

export function clearAirQualityCache(): void {
	aqiCache.clear();
	inFlightAqi.clear();
}

export const AIR_QUALITY_FIELDS = [
	'european_aqi',
	'pm10',
	'pm2_5',
	'carbon_monoxide',
	'nitrogen_dioxide',
	'sulphur_dioxide',
	'ozone',
	'alder_pollen',
	'birch_pollen',
	'grass_pollen',
	'mugwort_pollen',
	'olive_pollen',
	'ragweed_pollen'
].join(',');

function numOrNull(val: unknown): number | null {
	return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

/**
 * Extracts the current European AQI value from an Open-Meteo air-quality response.
 */
export function normalizeAirQuality(raw: unknown): number | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const current = (raw as Record<string, unknown>)['current'];
	if (typeof current !== 'object' || current === null) return null;
	const aqi = (current as Record<string, unknown>)['european_aqi'];
	return numOrNull(aqi);
}

/**
 * Normalizes a full Open-Meteo Air Quality API response into structured pollutants & pollen data.
 */
export function normalizeDetailedAirQuality(raw: unknown): AirQualityData | null {
	if (typeof raw !== 'object' || raw === null) return null;
	const current = (raw as Record<string, unknown>)['current'];
	if (typeof current !== 'object' || current === null) return null;

	const c = current as Record<string, unknown>;
	const aqi = numOrNull(c['european_aqi']);

	const pollutants: Pollutants = {
		pm2_5: numOrNull(c['pm2_5']),
		pm10: numOrNull(c['pm10']),
		nitrogenDioxide: numOrNull(c['nitrogen_dioxide']),
		sulphurDioxide: numOrNull(c['sulphur_dioxide']),
		ozone: numOrNull(c['ozone']),
		carbonMonoxide: numOrNull(c['carbon_monoxide'])
	};

	const pollen: PollenLevels = {
		alder: numOrNull(c['alder_pollen']),
		birch: numOrNull(c['birch_pollen']),
		grass: numOrNull(c['grass_pollen']),
		mugwort: numOrNull(c['mugwort_pollen']),
		olive: numOrNull(c['olive_pollen']),
		ragweed: numOrNull(c['ragweed_pollen'])
	};

	// CAMS coverage test: at least one pollen field is a finite number (can be 0)
	const hasPollenCoverage = Object.values(pollen).some((v) => v !== null);

	return {
		aqi,
		pollutants,
		pollen,
		hasPollenCoverage
	};
}

/**
 * Best-effort current AQI lookup (returns number | null).
 */
export async function getAirQuality(
	latitude: number,
	longitude: number,
	externalSignal?: AbortSignal
): Promise<number | null> {
	const data = await getDetailedAirQuality(latitude, longitude, externalSignal);
	return data?.aqi ?? null;
}

export type AirQualityResult =
	| { status: 'loaded'; data: AirQualityData }
	| { status: 'empty'; data: null }
	| { status: 'error'; data: null };

export function hasAnyAirQualityData(data: AirQualityData | null): boolean {
	if (!data) return false;
	if (data.aqi !== null) return true;
	if (Object.values(data.pollutants).some((v) => v !== null)) return true;
	return Object.values(data.pollen).some((v) => v !== null);
}

/**
 * Best-effort detailed Air Quality and Pollen lookup returning explicit status.
 */
export async function getDetailedAirQualityResult(
	latitude: number,
	longitude: number,
	externalSignal?: AbortSignal
): Promise<AirQualityResult> {
	if (externalSignal?.aborted) return { status: 'error', data: null };

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	const onExternalAbort = () => controller.abort();
	externalSignal?.addEventListener('abort', onExternalAbort);

	try {
		const params = new URLSearchParams({
			latitude: String(latitude),
			longitude: String(longitude),
			current: AIR_QUALITY_FIELDS
		});
		const res = await fetch(`${AIR_QUALITY_URL}?${params.toString()}`, {
			signal: controller.signal
		});
		if (!res.ok) return { status: 'error', data: null };
		const data = normalizeDetailedAirQuality(await res.json());
		if (!data || !hasAnyAirQualityData(data)) {
			return { status: 'empty', data: null };
		}
		setCachedAirQuality(latitude, longitude, data);
		return { status: 'loaded', data };
	} catch {
		return { status: 'error', data: null };
	} finally {
		clearTimeout(timer);
		externalSignal?.removeEventListener('abort', onExternalAbort);
	}
}

/**
 * Shared browser AQI loader: reuses fresh cache entries and deduplicates
 * concurrent in-flight requests so fast tab switches do not abort and
 * restart identical fetches.
 */
export function loadAirQualityShared(latitude: number, longitude: number): Promise<AirQualityResult> {
	const cached = getCachedAirQuality(latitude, longitude);
	if (cached) {
		return Promise.resolve({ status: 'loaded', data: cached.data });
	}
	if (typeof window === 'undefined') {
		return getDetailedAirQualityResult(latitude, longitude);
	}
	const key = geoId(latitude, longitude);
	const existing = inFlightAqi.get(key);
	if (existing) return existing;

	const promise = getDetailedAirQualityResult(latitude, longitude).finally(() => {
		if (inFlightAqi.get(key) === promise) {
			inFlightAqi.delete(key);
		}
	});
	inFlightAqi.set(key, promise);
	return promise;
}

/**
 * Best-effort detailed Air Quality and Pollen lookup.
 * Resolves to null on network failure, timeout, or invalid format.
 */
export async function getDetailedAirQuality(
	latitude: number,
	longitude: number,
	externalSignal?: AbortSignal
): Promise<AirQualityData | null> {
	const result = await getDetailedAirQualityResult(latitude, longitude, externalSignal);
	return result.status === 'loaded' ? result.data : null;
}
