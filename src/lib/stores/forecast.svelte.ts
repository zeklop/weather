import { getForecast } from '../api/openMeteo';
import { cacheKey, createForecastCache, statusOf } from '../cache/forecastCache';
import type { ForecastPayload, ForecastStatus, Location } from '../types';
import { getLocationStore, type LocationStore } from './location.svelte';
import { browserStorage, memoryStorage } from './memoryStorage';
import { getSettingsStore, type SettingsStore } from './settings.svelte';

// Internal diagnostic flag — never rendered to the user (UI shows localized t() strings).
export const REFRESH_ERROR_MESSAGE = 'Failed to refresh forecast';

export type ForecastStore = {
	readonly cache: ReturnType<typeof createForecastCache>;
	readonly payload: ForecastPayload | null;
	readonly status: ForecastStatus;
	readonly fetchedAt: number | null;
	readonly refreshing: boolean;
	readonly error: string | null;
	load(location?: Location, force?: boolean): void;
	refresh(): Promise<boolean>;
	destroy(): void;
};

export type ForecastStoreOptions = {
	storage?: Storage | null;
	fetcher?: (location: Location) => Promise<ForecastPayload>;
	locationStore?: Pick<LocationStore, 'current'>;
	settingsStore?: Pick<SettingsStore, 'touchLastUpdated'>;
	onLine?: () => boolean;
	// Keep the spinner visible at least this long even on fast responses,
	// so a quick tap-refresh doesn't look like a dead button.
	minSpinMs?: number;
};

function defaultStorage(): Storage {
	return browserStorage() ?? memoryStorage();
}

function defaultOnLine(): boolean {
	// navigator.onLine is absent in some environments (node) — treat as online.
	return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

export function createForecastStore(options: ForecastStoreOptions = {}): ForecastStore {
	const cache = createForecastCache(options.storage ?? defaultStorage());
	const fetcher = options.fetcher ?? getForecast;
	const locationStore = options.locationStore ?? getLocationStore();
	const settingsStore = options.settingsStore ?? getSettingsStore();
	const onLine = options.onLine ?? defaultOnLine;
	const minSpinMs = options.minSpinMs ?? 0;

	let payload = $state<ForecastPayload | null>(null);
	let activeKey: string | null = null;
	let status = $state<ForecastStatus>('idle');
	let fetchedAt = $state<number | null>(null);
	let refreshing = $state(false);
	let error = $state<string | null>(null);

	// Fetch bookkeeping: fetchingKey dedupes concurrent fetches for the same
	// city; epoch discards results of fetches superseded by a location change.
	let fetchingKey: string | null = null;
	let epoch = 0;
	// Completion promise of the current fetch — lets callers (pull-to-refresh)
	// await real network completion instead of guessing with timeouts.
	let inflight: Promise<boolean> | null = null;

	function applyEntry(entry: NonNullable<ReturnType<typeof cache.get>>): void {
		payload = entry.payload;
		fetchedAt = entry.fetchedAt;
	}

	function isNetworkFailure(error: unknown): boolean {
		return (error as { kind?: unknown } | null)?.kind === 'network';
	}

	function startFetch(location: Location, key: string): void {
		if (fetchingKey === key) return;
		const id = ++epoch;
		fetchingKey = key;
		const startedAt = Date.now();
		refreshing = true;

		inflight = fetcher(location).then(
			(result) => {
				if (id !== epoch) return false;
				const now = Date.now();
				const stamped = { ...result, fetchedAt: now };
				cache.set(key, { fetchedAt: now, location, payload: stamped });
				payload = stamped;
				fetchedAt = now;
				error = null;
				status = 'fresh';
				settingsStore.touchLastUpdated(now);
				return true;
			},
			(err: unknown) => {
				if (id !== epoch) return false;
				// navigator.onLine lies for dead VPN / wifi-without-internet:
				// a network-kind failure means offline too (plan §offline).
				if (isNetworkFailure(err) || !onLine()) {
					const entry = cache.get(key);
					if (entry !== null) applyEntry(entry);
					status = 'offline';
					error = null;
					return false;
				}
				error = REFRESH_ERROR_MESSAGE;
				status = 'error';
				return false;
			}
		).finally(() => {
			if (id !== epoch) return;
			fetchingKey = null;
			const remain = minSpinMs - (Date.now() - startedAt);
			if (remain <= 0) {
				refreshing = false;
				return;
			}
			setTimeout(() => {
				if (id === epoch) refreshing = false;
			}, remain);
		});
	}

	function load(location: Location = locationStore.current, force = false): void {
		const key = cacheKey(location.latitude, location.longitude);
		const entry = cache.get(key);
		const cachedStatus = entry === null ? 'miss' : statusOf(entry, Date.now());

		// Invalidate even when the new city needs no network request.
		if (activeKey !== key) {
			activeKey = key;
			epoch++;
			fetchingKey = null;
			inflight = null;
			refreshing = false;
			error = null;
			payload = null;
			fetchedAt = null;
		}

		if (!force && !onLine()) {
			if (entry !== null) applyEntry(entry);
			status = 'offline';
			return;
		}

		if (cachedStatus === 'fresh' && !force) {
			applyEntry(entry!);
			status = 'fresh';
			return;
		}

		if (cachedStatus === 'stale' && !force) {
			applyEntry(entry!);
			status = 'stale';
			startFetch(location, key);
			return;
		}

		// Miss, expired, or forced refresh: fetch, keeping any on-screen data.
		if (payload === null) {
			status = 'loading';
		} else if (cachedStatus !== 'fresh') {
			status = 'stale';
		}
		startFetch(location, key);
	}

	function refresh(): Promise<boolean> {
		load(locationStore.current, true);
		return inflight ?? Promise.resolve(false);
	}

	function onOnline(): void {
		load(locationStore.current);
	}

	if (typeof window !== 'undefined') {
		window.addEventListener('online', onOnline);
	}

	function destroy(): void {
		epoch++;
		if (typeof window !== 'undefined') {
			window.removeEventListener('online', onOnline);
		}
	}

	return {
		cache,
		get payload() {
			return payload;
		},
		get status() {
			return status;
		},
		get fetchedAt() {
			return fetchedAt;
		},
		get refreshing() {
			return refreshing;
		},
		get error() {
			return error;
		},
		load,
		refresh,
		destroy
	};
}
