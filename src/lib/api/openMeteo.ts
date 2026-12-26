import type {
	CurrentWeather,
	DayForecast,
	ForecastPayload,
	HourForecast,
	Location
} from '../types';

const API_URL = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 8000;

// Request only fields actually displayed (§6 spec, review: normalization drops the rest).
const CURRENT_FIELDS =
	'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,dew_point_2m';

const HOURLY_FIELDS =
	'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m';

const DAILY_FIELDS =
	'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max';

export type ForecastErrorKind = 'timeout' | 'network' | 'http' | 'malformed';

export class ForecastApiError extends Error {
	readonly kind: ForecastErrorKind;
	readonly status?: number;

	constructor(
		kind: ForecastErrorKind,
		message: string,
		options: { status?: number; cause?: unknown } = {}
	) {
		super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
		this.name = 'ForecastApiError';
		this.kind = kind;
		this.status = options.status;
	}
}

type JsonObject = Record<string, unknown>;

function malformed(context: string): ForecastApiError {
	return new ForecastApiError('malformed', `malformed forecast response: ${context}`);
}

function isRecord(value: unknown): value is JsonObject {
	return typeof value === 'object' && value !== null;
}

function requireArray(block: JsonObject, key: string): unknown[] {
	const value = block[key];
	if (!Array.isArray(value) || value.length === 0) {
		throw malformed(`${key} missing or empty`);
	}
	return value;
}

function requireStrings(block: JsonObject, key: string, length: number): string[] {
	const arr = requireArray(block, key);
	const values = arr.map((v) => {
		if (typeof v !== 'string') throw malformed(`${key} contains non-string`);
		return v;
	});
	if (values.length !== length) throw malformed(`${key} length mismatch`);
	return values;
}

function requireStringsOrNull(block: JsonObject, key: string, length: number): (string | null)[] {
	const arr = requireArray(block, key);
	const values = arr.map((v) => {
		if (v !== null && typeof v !== 'string') throw malformed(`${key} contains non-string`);
		return v;
	});
	if (values.length !== length) throw malformed(`${key} length mismatch`);
	return values;
}

function requireNumbersOrNull(block: JsonObject, key: string, length: number): (number | null)[] {
	const arr = requireArray(block, key);
	const values = arr.map((v) => {
		if (v !== null && (typeof v !== 'number' || !Number.isFinite(v))) {
			throw malformed(`${key} contains non-number`);
		}
		return v;
	});
	if (values.length !== length) throw malformed(`${key} length mismatch`);
	return values;
}

function requireNumberField(block: JsonObject, key: string): number {
	const value = block[key];
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw malformed(`${key} missing or non-number`);
	}
	return value;
}

function normalizeCurrent(block: JsonObject): CurrentWeather {
	return {
		time: (() => {
			const v = block['time'];
			if (typeof v !== 'string') throw malformed('current.time missing');
			return v;
		})(),
		temperature: requireNumberField(block, 'temperature_2m'),
		apparentTemperature: requireNumberField(block, 'apparent_temperature'),
		weatherCode: requireNumberField(block, 'weather_code'),
		humidity: requireNumberField(block, 'relative_humidity_2m'),
		pressureHpa: requireNumberField(block, 'pressure_msl'),
		windSpeed: requireNumberField(block, 'wind_speed_10m'),
		windDirection: requireNumberField(block, 'wind_direction_10m'),
		windGusts: requireNumberField(block, 'wind_gusts_10m'),
		precipitation: requireNumberField(block, 'precipitation'),
		dewPoint: typeof block['dew_point_2m'] === 'number' && Number.isFinite(block['dew_point_2m'])
			? block['dew_point_2m']
			: undefined
	};
}

function normalizeHourly(block: JsonObject): HourForecast[] {
	const length = requireArray(block, 'time').length;
	const time = requireStrings(block, 'time', length);
	const temperature = requireNumbersOrNull(block, 'temperature_2m', length);
	const apparentTemperature = requireNumbersOrNull(block, 'apparent_temperature', length);
	const weatherCode = requireNumbersOrNull(block, 'weather_code', length);
	const precipitationProbability = requireNumbersOrNull(block, 'precipitation_probability', length);
	const precipitation = requireNumbersOrNull(block, 'precipitation', length);
	const windSpeed = requireNumbersOrNull(block, 'wind_speed_10m', length);
	const windDirection = requireNumbersOrNull(block, 'wind_direction_10m', length);
	const pressureMsl =
		block['pressure_msl'] != null ? requireNumbersOrNull(block, 'pressure_msl', length) : null;

	const rows: HourForecast[] = [];
	for (let i = 0; i < length; i++) {
		const temp = temperature[i];
		const apparent = apparentTemperature[i];
		const code = weatherCode[i];
		const precip = precipitation[i];
		const wind = windSpeed[i];
		// Skip incomplete slots without shifting indices or fabricating zeros.
		if (temp === null || apparent === null || code === null || precip === null || wind === null) {
			continue;
		}
		const row: HourForecast = {
			time: time[i],
			temperature: temp,
			apparentTemperature: apparent,
			weatherCode: code,
			precipitationProbability: precipitationProbability[i],
			precipitation: precip,
			windSpeed: wind,
			windDirection: windDirection[i]
		};
		if (pressureMsl !== null) {
			row.pressureHpa = pressureMsl[i];
		}
		rows.push(row);
	}
	if (rows.length === 0) throw malformed('hourly has no usable entries');
	return rows;
}

function normalizeDaily(block: JsonObject): DayForecast[] {
	const length = requireArray(block, 'time').length;
	const time = requireStrings(block, 'time', length);
	const weatherCode = requireNumbersOrNull(block, 'weather_code', length);
	const temperatureMax = requireNumbersOrNull(block, 'temperature_2m_max', length);
	const temperatureMin = requireNumbersOrNull(block, 'temperature_2m_min', length);
	const apparentMax = requireNumbersOrNull(block, 'apparent_temperature_max', length);
	const apparentMin = requireNumbersOrNull(block, 'apparent_temperature_min', length);
	const precipitationProbabilityMax = requireNumbersOrNull(
		block,
		'precipitation_probability_max',
		length
	);
	const precipitationSum = requireNumbersOrNull(block, 'precipitation_sum', length);
	const windSpeedMax = requireNumbersOrNull(block, 'wind_speed_10m_max', length);
	const windGustMax = requireNumbersOrNull(block, 'wind_gusts_10m_max', length);
	const sunrise = requireStringsOrNull(block, 'sunrise', length);
	const sunset = requireStringsOrNull(block, 'sunset', length);
	const uvIndexMax = requireNumbersOrNull(block, 'uv_index_max', length);

	const rows: DayForecast[] = [];
	for (let i = 0; i < length; i++) {
		const code = weatherCode[i];
		const tMax = temperatureMax[i];
		const tMin = temperatureMin[i];
		// Skip days missing core display fields without shifting dates.
		if (code === null || tMax === null || tMin === null) continue;
		rows.push({
			date: time[i],
			weatherCode: code,
			temperatureMax: tMax,
			temperatureMin: tMin,
			apparentMax: apparentMax[i],
			apparentMin: apparentMin[i],
			precipitationProbabilityMax: precipitationProbabilityMax[i],
			precipitationSum: precipitationSum[i],
			windSpeedMax: windSpeedMax[i],
			windGustMax: windGustMax[i],
			sunrise: !sunrise[i] ? null : sunrise[i],
			sunset: !sunset[i] ? null : sunset[i],
			uvIndexMax: uvIndexMax[i]
		});
	}
	if (rows.length === 0) throw malformed('daily has no usable entries');
	return rows;
}

export function normalizeForecast(raw: unknown): ForecastPayload {
	if (!isRecord(raw)) throw malformed('root is not an object');
	if (typeof raw['timezone'] !== 'string' || raw['timezone'] === '') {
		throw malformed('timezone missing');
	}
	const current = isRecord(raw['current']) ? raw['current'] : null;
	const hourly = isRecord(raw['hourly']) ? raw['hourly'] : null;
	const daily = isRecord(raw['daily']) ? raw['daily'] : null;
	if (!current) throw malformed('current missing');
	if (!hourly) throw malformed('hourly missing');
	if (!daily) throw malformed('daily missing');

	return {
		current: normalizeCurrent(current),
		hourly: normalizeHourly(hourly),
		daily: normalizeDaily(daily),
		timezone: raw['timezone'],
		fetchedAt: undefined
	};
}

export async function getForecast(location: Location): Promise<ForecastPayload> {
	const params = new URLSearchParams({
		latitude: String(location.latitude),
		longitude: String(location.longitude),
		current: CURRENT_FIELDS,
		hourly: HOURLY_FIELDS,
		daily: DAILY_FIELDS,
		timezone: 'auto',
		past_hours: '24',
		forecast_days: '16',
		wind_speed_unit: 'ms'
	});

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

	async function attempt(): Promise<Response> {
		try {
			return await fetch(`${API_URL}?${params.toString()}`, { signal: controller.signal });
		} catch (err) {
			if (controller.signal.aborted) {
				throw new ForecastApiError(
					'timeout',
					`forecast request timed out after ${TIMEOUT_MS}ms`,
					{ cause: err }
				);
			}
			throw new ForecastApiError('network', 'forecast request failed', { cause: err });
		}
	}

	let response: Response;
	try {
		response = await attempt();
		// One automatic retry on rate-limit / transient server errors (free-tier 429, 5xx)
		if ((response.status === 429 || response.status >= 500) && !controller.signal.aborted) {
			await new Promise((r) => setTimeout(r, 1000));
			response = await attempt();
		}

		if (!response.ok) {
			throw new ForecastApiError('http', `forecast request failed with status ${response.status}`, {
				status: response.status
			});
		}

		let raw: unknown;
		try {
			raw = await response.json();
		} catch (err) {
			if (controller.signal.aborted) {
				throw new ForecastApiError('timeout', `forecast request timed out after ${TIMEOUT_MS}ms`, {
					cause: err
				});
			}
			throw new ForecastApiError('malformed', 'malformed forecast response: invalid JSON', {
				cause: err
			});
		}

		return normalizeForecast(raw);
	} finally {
		clearTimeout(timer);
	}
}
