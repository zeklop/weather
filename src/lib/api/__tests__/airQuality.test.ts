import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearAirQualityCache,
	getAirQuality,
	getCachedAirQuality,
	getDetailedAirQuality,
	getDetailedAirQualityResult,
	hasAnyAirQualityData,
	loadAirQualityShared,
	normalizeAirQuality,
	normalizeDetailedAirQuality
} from '../airQuality';
import { FRESH_MS } from '$lib/cache/limits';

describe('airQuality API client', () => {
	beforeEach(() => {
		vi.stubGlobal('fetch', vi.fn());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe('normalizeAirQuality & normalizeDetailedAirQuality', () => {
		it('extracts AQI and pollutants correctly from valid Open-Meteo payload', () => {
			const raw = {
				current: {
					european_aqi: 35,
					pm10: 18.5,
					pm2_5: 9.2,
					carbon_monoxide: 250,
					nitrogen_dioxide: 14.1,
					sulphur_dioxide: 5.3,
					ozone: 48.0,
					alder_pollen: 0,
					birch_pollen: 25.4,
					grass_pollen: 3.1,
					mugwort_pollen: 0,
					olive_pollen: null,
					ragweed_pollen: 0
				}
			};

			expect(normalizeAirQuality(raw)).toBe(35);

			const detailed = normalizeDetailedAirQuality(raw);
			expect(detailed).not.toBeNull();
			expect(detailed?.aqi).toBe(35);
			expect(detailed?.pollutants.pm2_5).toBe(9.2);
			expect(detailed?.pollutants.pm10).toBe(18.5);
			expect(detailed?.pollutants.carbonMonoxide).toBe(250);
			expect(detailed?.pollen.birch).toBe(25.4);
			expect(detailed?.pollen.olive).toBeNull();
			expect(detailed?.hasPollenCoverage).toBe(true);
		});

		it('handles missing pollen coverage (all pollen null outside Europe)', () => {
			const raw = {
				current: {
					european_aqi: 45,
					pm10: 22,
					pm2_5: 12,
					alder_pollen: null,
					birch_pollen: null,
					grass_pollen: null,
					mugwort_pollen: null,
					olive_pollen: null,
					ragweed_pollen: null
				}
			};

			const detailed = normalizeDetailedAirQuality(raw);
			expect(detailed).not.toBeNull();
			expect(detailed?.aqi).toBe(45);
			expect(detailed?.hasPollenCoverage).toBe(false);
		});

		it('returns null on invalid payloads', () => {
			expect(normalizeAirQuality(null)).toBeNull();
			expect(normalizeAirQuality({})).toBeNull();
			expect(normalizeAirQuality({ current: null })).toBeNull();
			expect(normalizeDetailedAirQuality(null)).toBeNull();
			expect(normalizeDetailedAirQuality({})).toBeNull();
		});
	});

	describe('getDetailedAirQuality network flow', () => {
		it('fetches and parses data successfully', async () => {
			const payload = {
				current: {
					european_aqi: 22,
					pm2_5: 8,
					pm10: 14,
					nitrogen_dioxide: 10,
					sulphur_dioxide: 4,
					ozone: 30,
					carbon_monoxide: 180,
					alder_pollen: 0,
					birch_pollen: 0,
					grass_pollen: 0,
					mugwort_pollen: 0,
					olive_pollen: 0,
					ragweed_pollen: 0
				}
			};

			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify(payload), { status: 200 })
			);

			const result = await getDetailedAirQuality(55.75, 37.61);
			expect(result).not.toBeNull();
			expect(result?.aqi).toBe(22);
			expect(result?.hasPollenCoverage).toBe(true);
		});

		it('returns null on HTTP error response', async () => {
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response('Server error', { status: 500 })
			);

			const result = await getDetailedAirQuality(55.75, 37.61);
			expect(result).toBeNull();
		});

		it('returns null on network timeout / abort', async () => {
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('AbortError'));

			const result = await getDetailedAirQuality(55.75, 37.61);
			expect(result).toBeNull();
		});

		it('distinguishes loaded, empty, and error in getDetailedAirQualityResult (H5)', async () => {
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ current: { european_aqi: 0 } }), { status: 200 })
			);
			const zeroRes = await getDetailedAirQualityResult(55.75, 37.61);
			expect(zeroRes.status).toBe('loaded');
			expect(zeroRes.data?.aqi).toBe(0);
			expect(hasAnyAirQualityData(zeroRes.data)).toBe(true);

			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ current: { european_aqi: null, pm2_5: null } }), { status: 200 })
			);
			const emptyRes = await getDetailedAirQualityResult(55.75, 37.61);
			expect(emptyRes).toEqual({ status: 'empty', data: null });

			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response('boom', { status: 503 })
			);
			const errRes = await getDetailedAirQualityResult(55.75, 37.61);
			expect(errRes).toEqual({ status: 'error', data: null });
		});

		it('caches loaded AQI per coordinates in browser with TTL and isolates cities', async () => {
			clearAirQualityCache();
			vi.stubGlobal('window', {});

			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ current: { european_aqi: 25 } }), { status: 200 })
			);
			const now = Date.now();
			const res = await getDetailedAirQualityResult(52.3676, 4.9041);
			expect(res.status).toBe('loaded');

			const cached = getCachedAirQuality(52.3676, 4.9041, now + 1000);
			expect(cached?.data.aqi).toBe(25);
			// Different city must miss
			expect(getCachedAirQuality(55.75, 37.61, now + 1000)).toBeNull();
			// Expired entry must miss
			expect(getCachedAirQuality(52.3676, 4.9041, now + FRESH_MS + 1000)).toBeNull();

			clearAirQualityCache();
		});

		it('does not leak cached AQI on SSR when window is undefined', async () => {
			clearAirQualityCache();
			vi.stubGlobal('window', undefined);

			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ current: { european_aqi: 33 } }), { status: 200 })
			);
			await getDetailedAirQualityResult(52.3676, 4.9041);
			expect(getCachedAirQuality(52.3676, 4.9041)).toBeNull();
		});

		it('deduplicates in-flight AQI requests and reuses fresh cache across calls', async () => {
			clearAirQualityCache();
			vi.stubGlobal('window', {});

			let resolveFetch!: (res: Response) => void;
			const pending = new Promise<Response>((resolve) => {
				resolveFetch = resolve;
			});
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockReturnValueOnce(pending);

			const p1 = loadAirQualityShared(52.3676, 4.9041);
			const p2 = loadAirQualityShared(52.3676, 4.9041);
			expect(globalThis.fetch).toHaveBeenCalledTimes(1);

			resolveFetch(new Response(JSON.stringify({ current: { european_aqi: 19 } }), { status: 200 }));
			const [r1, r2] = await Promise.all([p1, p2]);
			expect(r1).toEqual(r2);
			expect(r1.status).toBe('loaded');
			expect(r1.data?.aqi).toBe(19);

			// Subsequent call within FRESH_MS must reuse cache without fetching
			const r3 = await loadAirQualityShared(52.3676, 4.9041);
			expect(r3.status).toBe('loaded');
			expect(r3.data?.aqi).toBe(19);
			expect(globalThis.fetch).toHaveBeenCalledTimes(1);

			// Different city must still fetch separately
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ current: { european_aqi: 44 } }), { status: 200 })
			);
			const msk = await loadAirQualityShared(55.7558, 37.6173);
			expect(msk.data?.aqi).toBe(44);
			expect(globalThis.fetch).toHaveBeenCalledTimes(2);

			clearAirQualityCache();
		});

		it('retries after HTTP 500 and refreshes after FRESH_MS expires', async () => {
			clearAirQualityCache();
			vi.stubGlobal('window', {});
			vi.useFakeTimers();
			try {
				vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));

				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response('err', { status: 500 })
				);
				const failed = await loadAirQualityShared(52.3676, 4.9041);
				expect(failed.status).toBe('error');

				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response(JSON.stringify({ current: { european_aqi: 25 } }), { status: 200 })
				);
				const recovered = await loadAirQualityShared(52.3676, 4.9041);
				expect(recovered).toMatchObject({ status: 'loaded', data: { aqi: 25 } });
				expect(globalThis.fetch).toHaveBeenCalledTimes(2);

				// Before FRESH_MS: reuse cache
				vi.advanceTimersByTime(FRESH_MS - 1000);
				const stillFresh = await loadAirQualityShared(52.3676, 4.9041);
				expect(stillFresh.data?.aqi).toBe(25);
				expect(globalThis.fetch).toHaveBeenCalledTimes(2);

				// Past FRESH_MS: refetch
				vi.advanceTimersByTime(2000);
				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response(JSON.stringify({ current: { european_aqi: 35 } }), { status: 200 })
				);
				const refreshed = await loadAirQualityShared(52.3676, 4.9041);
				expect(refreshed.data?.aqi).toBe(35);
				expect(globalThis.fetch).toHaveBeenCalledTimes(3);
			} finally {
				vi.useRealTimers();
				clearAirQualityCache();
			}
		});
	});
});
