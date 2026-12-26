import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearFavoritesInFlight, fetchFavoriteForecastShared } from '../favoritesFetch';
import type { ForecastPayload, Location } from '$lib/types';

const cityB: Location = {
	id: 'geo:55.7558:37.6173',
	name: 'City B',
	country: 'Test',
	latitude: 55.7558,
	longitude: 37.6173,
	timezone: 'Europe/Moscow'
};

const cityC: Location = {
	id: 'geo:48.8566:2.3522',
	name: 'City C',
	country: 'Test',
	latitude: 48.8566,
	longitude: 2.3522,
	timezone: 'Europe/Paris'
};

function makePayload(temp: number): ForecastPayload {
	return {
		fetchedAt: 1,
		timezone: 'UTC',
		current: {
			time: '2026-12-26T12:00',
			temperature: temp,
			apparentTemperature: temp,
			humidity: 70,
			precipitation: 0,
			weatherCode: 3,
			windSpeed: 5,
			windDirection: 180,
			windGusts: 8,
			pressureHpa: 1013
		},
		hourly: [],
		daily: []
	};
}

describe('fetchFavoriteForecastShared', () => {
	afterEach(() => {
		clearFavoritesInFlight();
	});

	it('deduplicates concurrent requests for the same coordinates and isolates cities', async () => {
		let resolveB!: (p: ForecastPayload) => void;
		let resolveC!: (p: ForecastPayload) => void;
		const fetcher = vi.fn((loc: Location) => {
			if (loc.id === cityB.id) {
				return new Promise<ForecastPayload>((r) => (resolveB = r));
			}
			return new Promise<ForecastPayload>((r) => (resolveC = r));
		});

		const b1 = fetchFavoriteForecastShared(cityB, fetcher);
		const b2 = fetchFavoriteForecastShared(cityB, fetcher);
		const c1 = fetchFavoriteForecastShared(cityC, fetcher);
		const c2 = fetchFavoriteForecastShared(cityC, fetcher);

		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(b1).toBe(b2);
		expect(c1).toBe(c2);

		resolveB(makePayload(-4));
		resolveC(makePayload(11));

		const [resB, resC] = await Promise.all([b2, c2]);
		expect(resB.current.temperature).toBe(-4);
		expect(resC.current.temperature).toBe(11);
	});

	it('removes in-flight entry after settlement or error so subsequent calls retry cleanly', async () => {
		const fetcher = vi
			.fn<(loc: Location) => Promise<ForecastPayload>>()
			.mockRejectedValueOnce(new Error('HTTP 500'))
			.mockResolvedValueOnce(makePayload(7))
			.mockResolvedValueOnce(makePayload(9));

		await expect(fetchFavoriteForecastShared(cityB, fetcher)).rejects.toThrow('HTTP 500');
		const retry = await fetchFavoriteForecastShared(cityB, fetcher);
		expect(retry.current.temperature).toBe(7);

		// Not cached permanently: next explicit call fetches fresh data
		const next = await fetchFavoriteForecastShared(cityB, fetcher);
		expect(next.current.temperature).toBe(9);
		expect(fetcher).toHaveBeenCalledTimes(3);
	});
});
