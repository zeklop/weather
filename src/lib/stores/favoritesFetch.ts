import { getForecast } from '$lib/api/openMeteo';
import { cacheKey } from '$lib/cache/forecastCache';
import type { ForecastPayload, Location } from '$lib/types';

const inFlight = new Map<string, Promise<ForecastPayload>>();

/**
 * Deduplicates concurrent forecast requests triggered by the Favorites page
 * for the same coordinate key within a single document.
 * Entries are always removed on settlement so retries after errors work
 * and no second persistent cache is kept.
 */
export function fetchFavoriteForecastShared(
	location: Location,
	fetcher: (loc: Location) => Promise<ForecastPayload> = getForecast
): Promise<ForecastPayload> {
	const key = cacheKey(location.latitude, location.longitude);
	const existing = inFlight.get(key);
	if (existing) return existing;

	const promise = fetcher(location).finally(() => {
		if (inFlight.get(key) === promise) {
			inFlight.delete(key);
		}
	});
	inFlight.set(key, promise);
	return promise;
}

export function clearFavoritesInFlight(): void {
	inFlight.clear();
}
