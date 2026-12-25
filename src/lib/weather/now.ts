import type { Language } from '$lib/i18n/translations';

// Memoized Intl.DateTimeFormat instances per timezone to avoid re-instantiation per tick.
const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string): Intl.DateTimeFormat {
	let formatter = formatters.get(timezone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat('en-US', {
			timeZone: timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		});
		formatters.set(timezone, formatter);
	}
	return formatter;
}

/**
 * Returns ISO wall-time (e.g. '2026-08-20T14:30') in the location timezone,
 * using memoized Intl.DateTimeFormat.
 */
export function getWallNow(timezone: string, ms: number = Date.now()): string {
	try {
		const formatter = getFormatter(timezone);
		const parts = formatter.formatToParts(new Date(ms));
		const val = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
		let hour = val('hour');
		if (hour === '24') hour = '00';
		return `${val('year')}-${val('month')}-${val('day')}T${hour}:${val('minute')}`;
	} catch {
		return new Date(ms).toISOString().slice(0, 16);
	}
}

/**
 * Returns the index of the current hour in the `times` array.
 * If `nowIso` is past the last hour block in `times`, returns `-1` (expired payload).
 * If `nowIso` is before the first hour in `times`, returns `0`.
 */
export function getHourStartIdx(times: string[], nowIso: string): number {
	if (!times || times.length === 0) return -1;
	const lastTime = times[times.length - 1];
	const nowHour = nowIso.slice(0, 13);
	const lastHour = lastTime.slice(0, 13);
	if (nowHour > lastHour) {
		return -1;
	}
	let idx = times.length - 1;
	while (idx > 0 && times[idx].slice(0, 13) > nowHour) {
		idx--;
	}
	return idx;
}

/**
 * Wall-time components interpreted as UTC epoch ms (carrier trick).
 */
export function wallEpoch(iso: string): number {
	return Date.UTC(
		+iso.slice(0, 4),
		+iso.slice(5, 7) - 1,
		+iso.slice(8, 10),
		+iso.slice(11, 13),
		+iso.slice(14, 16)
	);
}

/**
 * Difference in minutes between two wall-time ISO strings.
 */
export function wallMinutesBetween(from: string, to: string): number {
	return Math.round((wallEpoch(to) - wallEpoch(from)) / 60_000);
}

/**
 * Formats duration in minutes with Russian or English declension or hour approximation.
 */
export function spanWord(minutes: number, lang: Language = 'en'): string {
	const m = Math.max(1, minutes);
	if (lang === 'ru') {
		if (m < 60) {
			const m10 = m % 10;
			const m100 = m % 100;
			if (m10 === 1 && m100 !== 11) return `${m} минуту`;
			if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${m} минуты`;
			return `${m} минут`;
		}
		const h = Math.round((m / 60) * 2) / 2;
		if (h <= 1) return '1 час';
		if (h <= 1.5) return '1,5 часа';
		return '2 часа';
	}

	if (m < 60) {
		if (m === 1) return '1 minute';
		return `${m} minutes`;
	}
	const h = Math.round((m / 60) * 2) / 2;
	if (h <= 1) return '1 hour';
	if (h <= 1.5) return '1.5 hours';
	return '2 hours';
}

/**
 * Localized precipitation phrase helper.
 */
export function formatPrecipitationPhrase(
	shortLabel: string,
	minutesRemaining: number | null,
	isCurrentlyRaining: boolean,
	lang: Language = 'en'
): string {
	if (lang === 'ru') {
		if (isCurrentlyRaining) {
			if (minutesRemaining !== null && minutesRemaining > 0) {
				return `${shortLabel} закончится через ${spanWord(minutesRemaining, 'ru')}`;
			}
			return `${shortLabel} идёт`;
		}

		if (minutesRemaining !== null && minutesRemaining > 0) {
			return `${shortLabel} начнётся примерно через ${spanWord(minutesRemaining, 'ru')}`;
		}

		return 'Без осадков';
	}

	if (isCurrentlyRaining) {
		if (minutesRemaining !== null && minutesRemaining > 0) {
			return `${shortLabel} will stop in ~${spanWord(minutesRemaining, 'en')}`;
		}
		return `${shortLabel} is falling`;
	}

	if (minutesRemaining !== null && minutesRemaining > 0) {
		return `${shortLabel} will start in ~${spanWord(minutesRemaining, 'en')}`;
	}

	return 'No precipitation';
}

// Hourly precipitation refers to the interval ending at this timestamp.
export function precipitationWindow(
	hour: { time: string; weatherCode: number; precipitationProbability: number | null },
	lang: Language
): string {
	const end = hour.time.slice(11, 16);
	const snow = [71, 73, 75, 77, 85, 86].includes(hour.weatherCode);
	const rain = [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(hour.weatherCode);
	const probability = hour.precipitationProbability;
	const suffix = probability != null && probability > 0 ? ' · ' + probability + '%' : '';
	if (lang === 'ru') {
		const event = snow ? 'возможен снег' : rain ? 'возможен дождь' : 'возможны осадки';
		return 'До ' + end + ' ' + event + suffix;
	}
	return (snow ? 'Snow' : rain ? 'Rain' : 'Precipitation') + ' possible by ' + end + suffix;
}
