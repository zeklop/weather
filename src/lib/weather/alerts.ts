import type { ForecastPayload } from '$lib/types';
import type { Language } from '$lib/i18n/translations';
import { getWallNow, getHourStartIdx, precipitationWindow, wallEpoch } from './now';
import { getWeatherVisual } from './wmo';
import { t } from '$lib/i18n';
import { activeUnits } from './unitsState.svelte';
import { formatTemp, msToMph } from './units';

export type AlertType = 'precipitation' | 'severe' | 'freeze';
export type AlertSeverity = 'info' | 'warning' | 'severe';

export type WeatherAlert = {
	id: string;
	type: AlertType;
	severity: AlertSeverity;
	title: string;
	message: string;
	/** Phenomenon name displayed as the alert card heading (H2). */
	headline?: string;
	/** City-time onset/interval string derived strictly from checked points (H2). */
	timing?: string;
	/** Extra detail shown below timing without repeating the headline (H2). */
	detail?: string;
	/** Forecast fetch timestamp (payload.fetchedAt), null when unknown (H2). */
	updatedAt?: number | null;
	/** Localized "Updated at HH:MM" in city timezone, omitted when updatedAt is missing (H2). */
	updatedLabel?: string;
	icon?: string;
	timestamp: number;
	critical?: boolean;
};

const THUNDER_WMO_CODES = new Set([95, 96, 99]);
const HEAVY_SNOW_WMO_CODES = new Set([75, 86]);

function formatUpdatedAt(
	fetchedAt: number | null | undefined,
	timezone: string,
	lang: Language
): string | undefined {
	if (typeof fetchedAt !== 'number' || !Number.isFinite(fetchedAt)) return undefined;
	const time = getWallNow(timezone, fetchedAt).slice(11, 16);
	return lang === 'ru' ? `Обновлено в ${time}` : `Updated at ${time}`;
}

/**
 * Formats the first contiguous matching episode in city wall time (HH:MM).
 * Never invents an end time when the episode reaches the end of the checked window.
 */
export function formatEventTiming(
	matchingFlags: boolean[],
	times: string[],
	startsNow: boolean,
	lang: Language
): string | undefined {
	if (startsNow) {
		if (matchingFlags.length > 0 && matchingFlags[0]) {
			let endIdx = 0;
			while (endIdx + 1 < matchingFlags.length && matchingFlags[endIdx + 1]) {
				endIdx++;
			}
			const hasConfirmedEnd = endIdx + 1 < matchingFlags.length && !matchingFlags[endIdx + 1];
			if (hasConfirmedEnd) {
				const endTime = times[endIdx + 1].slice(11, 16);
				return lang === 'ru' ? `Сейчас, до ${endTime}` : `Now, until ${endTime}`;
			}
		}
		return lang === 'ru' ? 'Сейчас' : 'Now';
	}

	const startIdx = matchingFlags.findIndex(Boolean);
	if (startIdx === -1 || !times[startIdx]) return undefined;

	let endIdx = startIdx;
	while (endIdx + 1 < matchingFlags.length && matchingFlags[endIdx + 1]) {
		endIdx++;
	}

	const startTime = times[startIdx].slice(11, 16);
	const hasConfirmedEnd = endIdx + 1 < matchingFlags.length && !matchingFlags[endIdx + 1];
	if (hasConfirmedEnd && times[endIdx + 1]) {
		const endTime = times[endIdx + 1].slice(11, 16);
		return lang === 'ru'
			? `Ожидается с ${startTime} до ${endTime}`
			: `Expected from ${startTime} to ${endTime}`;
	}

	return lang === 'ru' ? `Ожидается с ${startTime}` : `Expected from ${startTime}`;
}

function shiftIsoHours(iso: string, deltaHours: number): string {
	return new Date(wallEpoch(iso) + deltaHours * 3_600_000).toISOString().slice(0, 16);
}

/**
 * Formats the first contiguous preceding-hour precipitation interval (Open-Meteo
 * `precipitation` / `precipitation_probability` cover [T - 1h, T]).
 * Skips intervals already ended at `nowIso` and never invents an end on the window boundary.
 */
export function formatPrecipIntervalTiming(
	matchingFlags: boolean[],
	endTimes: string[],
	nowIso: string,
	lang: Language
): string | undefined {
	const nowHour = nowIso.slice(0, 13);
	const startIdx = matchingFlags.findIndex(
		(flag, i) => flag && !!endTimes[i] && endTimes[i]!.slice(0, 13) > nowHour
	);
	if (startIdx === -1 || !endTimes[startIdx]) return undefined;

	let endIdx = startIdx;
	while (endIdx + 1 < matchingFlags.length && matchingFlags[endIdx + 1]) {
		endIdx++;
	}

	const startIso = shiftIsoHours(endTimes[startIdx]!, -1);
	const startTime = startIso.slice(11, 16);
	const endTime = endTimes[endIdx]!.slice(11, 16);
	const hasConfirmedEnd = endIdx + 1 < matchingFlags.length && !matchingFlags[endIdx + 1];

	if (startIso.slice(0, 13) <= nowHour) {
		if (hasConfirmedEnd) {
			return lang === 'ru' ? `До ${endTime}` : `By ${endTime}`;
		}
		return lang === 'ru' ? 'В ближайший час' : 'Within the hour';
	}

	if (hasConfirmedEnd) {
		return lang === 'ru'
			? `Ожидается с ${startTime} до ${endTime}`
			: `Expected from ${startTime} to ${endTime}`;
	}

	return lang === 'ru' ? `Ожидается с ${startTime}` : `Expected from ${startTime}`;
}

export type AlertOptions = {
	lang?: Language;
	nowMs?: number;
	quietHours?: boolean;
	enabledTypes?: Partial<Record<AlertType, boolean>>;
	lastSentTimestamps?: Partial<Record<AlertType, number>>;
	rateLimitMs?: number;
};

const SEVERE_WMO_CODES = new Set([75, 86, 95, 96, 99]);

export function isQuietTime(timezone: string, nowMs: number = Date.now()): boolean {
	try {
		const nowIso = getWallNow(timezone, nowMs);
		const hour = parseInt(nowIso.slice(11, 13), 10);
		return hour >= 23 || hour < 7;
	} catch {
		return false;
	}
}

export function evaluateWeatherAlerts(
	payload: ForecastPayload,
	options: AlertOptions = {}
): WeatherAlert[] {
	if (!payload) return [];

	const lang: Language = options.lang ?? 'en';
	const nowMs = options.nowMs ?? Date.now();
	const quietHoursEnabled = options.quietHours ?? true;
	const rateLimitMs = options.rateLimitMs ?? 3 * 60 * 60 * 1000;
	const enabledTypes = options.enabledTypes ?? {};
	const lastSentTimestamps = options.lastSentTimestamps ?? {};

	const nowIso = getWallNow(payload.timezone, nowMs);
	const hourStartIdx = getHourStartIdx(
		payload.hourly.map((h) => h.time),
		nowIso
	);

	if (hourStartIdx === -1) {
		return [];
	}

	const inQuietHours = quietHoursEnabled && isQuietTime(payload.timezone, nowMs);
	const updatedAt =
		typeof payload.fetchedAt === 'number' && Number.isFinite(payload.fetchedAt)
			? payload.fetchedAt
			: null;
	const updatedLabel = formatUpdatedAt(updatedAt, payload.timezone, lang);
	const alerts: WeatherAlert[] = [];

	// 1. Precipitation Trigger
	if (enabledTypes.precipitation !== false) {
		const isCurrentlyDry =
			payload.current.precipitation <= 0.1 && payload.current.weatherCode < 51;

		if (isCurrentlyDry) {
			const upcomingHours = payload.hourly.slice(hourStartIdx + 1, hourStartIdx + 3);
			const isPrecipHour = (h: ForecastPayload['hourly'][number]) =>
				(h.precipitationProbability != null && h.precipitationProbability >= 60) ||
				h.precipitation > 0.2 ||
				(h.weatherCode >= 51 && (h.precipitationProbability == null || h.precipitationProbability >= 50));
			const precipFlags = upcomingHours.map(isPrecipHour);
			const precipHour = upcomingHours.find(isPrecipHour);

			if (precipHour) {
				const visual = getWeatherVisual(precipHour.weatherCode, lang);
				const title = t('alerts.precipitationTitle', lang);
				const message = precipitationWindow(precipHour, lang);
				const timing = formatPrecipIntervalTiming(
					precipFlags,
					upcomingHours.map((h) => h.time),
					nowIso,
					lang
				);
				const prob = precipHour.precipitationProbability;
				const detail =
					prob != null
						? lang === 'ru'
							? `Вероятность ${prob}%`
							: `Probability ${prob}%`
						: undefined;

				alerts.push({
					id: `precip-${precipHour.time}`,
					type: 'precipitation',
					severity: 'warning',
					title,
					message,
					headline: visual.shortLabel,
					timing,
					detail,
					updatedAt,
					updatedLabel,
					icon: visual.iconDay,
					timestamp: nowMs,
					critical: false
				});
			}
		}
	}

	// 2. Severe Weather Warning Trigger
	if (enabledTypes.severe !== false) {
		const nearHours = payload.hourly.slice(hourStartIdx, hourStartIdx + 4);
		const nearTimes = nearHours.map((h) => h.time);
		const severeHour = nearHours.find((h) => SEVERE_WMO_CODES.has(h.weatherCode));
		const currentIsSevere = SEVERE_WMO_CODES.has(payload.current.weatherCode);

		const maxWind = Math.max(
			payload.current.windSpeed,
			...nearHours.map((h) => h.windSpeed)
		);
		const maxGust = payload.current.windGusts;
		const windText = (ms: number) => activeUnits.wind === 'mph'
			? Math.round(msToMph(ms)) + (lang === 'ru' ? ' миль/ч' : ' mph')
			: Math.round(ms) + (lang === 'ru' ? ' м/с' : ' m/s');

		const isWindSevere = maxWind >= 15 || payload.current.windGusts >= 18;

		if (currentIsSevere || severeHour || isWindSevere) {
			const activeCode = currentIsSevere
				? payload.current.weatherCode
				: severeHour
					? severeHour.weatherCode
					: payload.current.weatherCode;
			const visual = getWeatherVisual(activeCode, lang);
			const title = t('alerts.severeTitle', lang);

			let message: string;
			let headline: string;
			let timing: string | undefined;
			let detail: string | undefined;
			if (THUNDER_WMO_CODES.has(activeCode)) {
				const gustVal = Math.round(maxGust);
				headline = lang === 'ru' ? 'Гроза' : 'Thunderstorm';
				const flags = nearHours.map((h) => THUNDER_WMO_CODES.has(h.weatherCode));
				timing = formatEventTiming(
					flags,
					nearTimes,
					THUNDER_WMO_CODES.has(payload.current.weatherCode),
					lang
				);
				if (lang === 'ru') {
					message =
						gustVal >= 15
							? `Гроза с порывами ветра до ${windText(maxGust)}`
							: `Гроза`;
					detail = gustVal >= 15 ? `Порывы ветра до ${windText(maxGust)}` : undefined;
				} else {
					message =
						gustVal >= 15
							? `Thunderstorm with gusts up to ${windText(maxGust)}`
							: `Thunderstorm`;
					detail = gustVal >= 15 ? `Gusts up to ${windText(maxGust)}` : undefined;
				}
			} else if (HEAVY_SNOW_WMO_CODES.has(activeCode)) {
				headline = lang === 'ru' ? 'Сильный снегопад' : 'Heavy snowfall';
				message = headline;
				const flags = nearHours.map((h) => HEAVY_SNOW_WMO_CODES.has(h.weatherCode));
				timing = formatEventTiming(
					flags,
					nearTimes,
					HEAVY_SNOW_WMO_CODES.has(payload.current.weatherCode),
					lang
				);
			} else {
				const gust = maxGust >= 18 && maxGust > maxWind;
				const speed = windText(gust ? maxGust : maxWind);
				headline =
					lang === 'ru'
						? gust
							? 'Порывы ветра'
							: 'Сильный ветер'
						: gust
							? 'Wind gusts'
							: 'Strong winds';
				message = lang === 'ru'
					? (gust ? 'Порывы ветра до ' : 'Сильный ветер до ') + speed
					: (gust ? 'Wind gusts up to ' : 'Strong winds up to ') + speed;
				detail = lang === 'ru' ? `До ${speed}` : `Up to ${speed}`;
				const flags = nearHours.map((h) => h.windSpeed >= 15);
				timing = formatEventTiming(
					flags,
					nearTimes,
					payload.current.windSpeed >= 15 || payload.current.windGusts >= 18,
					lang
				);
			}

			alerts.push({
				id: `severe-${nowIso.slice(0, 13)}`,
				type: 'severe',
				severity: 'severe',
				title,
				message,
				headline,
				timing,
				detail,
				updatedAt,
				updatedLabel,
				icon: visual.iconDay,
				timestamp: nowMs,
				critical: true
			});
		}
	}

	// 3. Freeze & Temperature Drop Trigger
	if (enabledTypes.freeze !== false) {
		const nearHours = payload.hourly.slice(hourStartIdx, hourStartIdx + 4);
		const nearTimes = nearHours.map((h) => h.time);
		const temps = nearHours.map((h) => h.temperature);
		const minTemp = temps.length > 0 ? Math.min(...temps) : payload.current.temperature;
		const currentTemp = payload.current.temperature;

		// Freeze condition (crossing 0°C downwards)
		if (currentTemp > 0 && minTemp <= 0) {
			const title = t('alerts.freezeTitle', lang);
			const formattedMin = formatTemp(minTemp);
			const message =
				lang === 'ru'
					? `Внимание: температура опускается до ${formattedMin}, на дорогах возможна гололедица`
					: `Freeze alert: Temperature falling to ${activeUnits.temperature === 'fahrenheit' ? '32°F' : '0°C'} or below, icy roads possible`;
			const timing = formatEventTiming(
				nearHours.map((h) => h.temperature <= 0),
				nearTimes,
				false,
				lang
			);
			const detail =
				lang === 'ru'
					? `До ${formattedMin}, на дорогах возможна гололедица`
					: `Falling to ${formattedMin}, icy roads possible`;

			alerts.push({
				id: `freeze-${nowIso.slice(0, 10)}`,
				type: 'freeze',
				severity: 'warning',
				title,
				message,
				headline: lang === 'ru' ? 'Заморозки' : 'Freeze',
				timing,
				detail,
				updatedAt,
				updatedLabel,
				icon: 'sleet',
				timestamp: nowMs,
				critical: false
			});
		} else {
			// Sharp temperature drop >= 5°C in next 3 hours
			const futureTemps = payload.hourly.slice(hourStartIdx + 1, hourStartIdx + 4).map((h) => h.temperature);
			if (futureTemps.length > 0) {
				const lowestFuture = Math.min(...futureTemps);
				const drop = currentTemp - lowestFuture;
				if (drop >= 5) {
					const delta = activeUnits.temperature === 'fahrenheit'
						? Math.round(drop * 1.8) + '°F' : Math.round(drop) + '°C';
					const title = lang === 'ru' ? 'Резкое похолодание' : 'Sharp Temperature Drop';
					const message =
						lang === 'ru'
							? `Температура снизится на ${delta} в ближайшие часы`
							: `Temperature will drop by ${delta} in the coming hours`;

					alerts.push({
						id: `drop-${nowIso.slice(0, 10)}`,
						type: 'freeze',
						severity: 'warning',
						title,
						message,
						headline: lang === 'ru' ? 'Резкое похолодание' : 'Sharp temperature drop',
						timing: lang === 'ru' ? 'В ближайшие часы' : 'In the coming hours',
						detail: lang === 'ru' ? `Снижение на ${delta}` : `Drop by ${delta}`,
						updatedAt,
						updatedLabel,
						icon: 'snow',
						timestamp: nowMs,
						critical: false
					});
				}
			}
		}
	}

	// Filter out quiet hours (non-critical only) and rate-limited alerts
	return alerts.filter((alert) => {
		if (inQuietHours && !alert.critical) {
			return false;
		}

		const lastSent = lastSentTimestamps[alert.type];
		if (lastSent != null && nowMs - lastSent < rateLimitMs) {
			return false;
		}

		return true;
	});
}
