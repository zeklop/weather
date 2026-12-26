import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearMarineCache,
	getCachedMarineData,
	getMarineData,
	loadMarineDataShared,
	normalizeMarine
} from '../marine';

describe('marine API client', () => {
	beforeEach(() => {
		vi.stubGlobal('fetch', vi.fn());
		if (typeof localStorage !== 'undefined') {
			localStorage.clear();
		}
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe('normalizeMarine', () => {
		it('extracts sea surface temperature and wave height correctly', () => {
			const raw = {
				current: {
					sea_surface_temperature: 23.4,
					wave_height: 1.2
				}
			};
			const data = normalizeMarine(raw);
			expect(data).not.toBeNull();
			expect(data?.seaTemperature).toBe(23.4);
			expect(data?.waveHeight).toBe(1.2);
		});

		it('returns null if both sea temperature and wave height are missing or null', () => {
			expect(normalizeMarine(null)).toBeNull();
			expect(normalizeMarine({})).toBeNull();
			expect(normalizeMarine({ current: { sea_surface_temperature: null, wave_height: null } })).toBeNull();
		});
	});

	describe('getMarineData network flow & negative caching', () => {
		it('fetches marine data for sea coordinates successfully', async () => {
			const raw = {
				current: {
					sea_surface_temperature: 21.0,
					wave_height: 0.8
				}
			};
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify(raw), { status: 200 })
			);

			const result = await getMarineData(43.58, 39.72); // Sochi
			expect(result).not.toBeNull();
			expect(result?.seaTemperature).toBe(21.0);
			expect(result?.waveHeight).toBe(0.8);
		});

		it('gracefully handles HTTP 400 (inland location) by returning null and caching negatively', async () => {
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
				new Response(JSON.stringify({ error: true, reason: 'Latitude not on sea' }), {
					status: 400
				})
			);

			// First call: hits network and gets 400
			const result1 = await getMarineData(55.75, 37.61); // Moscow
			expect(result1).toBeNull();
			expect(globalThis.fetch).toHaveBeenCalledTimes(1);

			// Second call: served from negative cache immediately without calling fetch
			const result2 = await getMarineData(55.75, 37.61);
			expect(result2).toBeNull();
			expect(globalThis.fetch).toHaveBeenCalledTimes(1); // No new network call
		});

		it('returns null on network failure/timeout', async () => {
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Network error'));

			const result = await getMarineData(30.0, 30.0);
			expect(result).toBeNull();
		});

		it('deduplicates in-flight marine requests and reuses fresh positive cache', async () => {
			clearMarineCache();
			vi.stubGlobal('window', {});

			let resolveFetch!: (res: Response) => void;
			const pending = new Promise<Response>((resolve) => {
				resolveFetch = resolve;
			});
			(globalThis.fetch as ReturnType<typeof vi.fn>).mockReturnValueOnce(pending);

			const p1 = loadMarineDataShared(52.3676, 4.9041);
			const p2 = loadMarineDataShared(52.3676, 4.9041);
			expect(globalThis.fetch).toHaveBeenCalledTimes(1);

			resolveFetch(
				new Response(
					JSON.stringify({ current: { sea_surface_temperature: 9.2, wave_height: 0.7 } }),
					{ status: 200 }
				)
			);
			const [r1, r2] = await Promise.all([p1, p2]);
			expect(r1).toEqual({ seaTemperature: 9.2, waveHeight: 0.7 });
			expect(r2).toEqual(r1);

			const r3 = await loadMarineDataShared(52.3676, 4.9041);
			expect(r3).toEqual(r1);
			expect(globalThis.fetch).toHaveBeenCalledTimes(1);
			expect(getCachedMarineData(52.3676, 4.9041)).toEqual(r1);

			clearMarineCache();
		});

		it('retries after HTTP 500 and refreshes after FRESH_MS expires', async () => {
			clearMarineCache();
			vi.stubGlobal('window', {});
			vi.useFakeTimers();
			try {
				vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));

				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response('err', { status: 500 })
				);
				expect(await loadMarineDataShared(52.3676, 4.9041)).toBeNull();

				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response(
						JSON.stringify({ current: { sea_surface_temperature: 8.5, wave_height: 0.6 } }),
						{ status: 200 }
					)
				);
				expect(await loadMarineDataShared(52.3676, 4.9041)).toEqual({
					seaTemperature: 8.5,
					waveHeight: 0.6
				});
				expect(globalThis.fetch).toHaveBeenCalledTimes(2);

				// Before FRESH_MS: reuse cache
				vi.advanceTimersByTime(14 * 60 * 1000);
				expect(await loadMarineDataShared(52.3676, 4.9041)).toEqual({
					seaTemperature: 8.5,
					waveHeight: 0.6
				});
				expect(globalThis.fetch).toHaveBeenCalledTimes(2);

				// Past FRESH_MS: refetch
				vi.advanceTimersByTime(2 * 60 * 1000);
				(globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
					new Response(
						JSON.stringify({ current: { sea_surface_temperature: 10.1, wave_height: 1.1 } }),
						{ status: 200 }
					)
				);
				expect(await loadMarineDataShared(52.3676, 4.9041)).toEqual({
					seaTemperature: 10.1,
					waveHeight: 1.1
				});
				expect(globalThis.fetch).toHaveBeenCalledTimes(3);
			} finally {
				vi.useRealTimers();
				clearMarineCache();
			}
		});
	});
});
