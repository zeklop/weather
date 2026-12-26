import { describe, expect, it } from 'vitest';
import type { ForecastPayload } from '../../types';
import {
	evaluateWeatherAlerts,
	formatEventTiming,
	formatPrecipIntervalTiming,
	type AlertOptions,
	type WeatherAlert
} from '../alerts';

function createMockPayload(overrides: Partial<ForecastPayload> = {}): ForecastPayload {
	const baseTimes = [
		'2026-08-20T14:00',
		'2026-08-20T15:00',
		'2026-08-20T16:00',
		'2026-08-20T17:00',
		'2026-08-20T18:00',
		'2026-08-20T19:00',
		'2026-08-20T20:00'
	];

	return {
		timezone: 'Europe/Moscow',
		current: {
			time: '2026-08-20T14:15',
			temperature: 18,
			apparentTemperature: 18,
			weatherCode: 1, // Mainly clear
			humidity: 50,
			pressureHpa: 1013,
			windSpeed: 4,
			windDirection: 180,
			windGusts: 6,
			precipitation: 0
		},
		hourly: baseTimes.map((time, idx) => ({
			time,
			temperature: 18 - idx * 0.5,
			apparentTemperature: 18 - idx * 0.5,
			weatherCode: 1,
			precipitationProbability: 0,
			precipitation: 0,
			windSpeed: 4,
			windDirection: 180
		})),
		daily: [
			{
				date: '2026-08-20',
				weatherCode: 1,
				temperatureMax: 20,
				temperatureMin: 12,
				apparentMax: 20,
				apparentMin: 12,
				precipitationProbabilityMax: 0,
				precipitationSum: 0,
				windSpeedMax: 5,
				windGustMax: 8,
				sunrise: '2026-08-20T05:15',
				sunset: '2026-08-20T20:30',
				uvIndexMax: 4
			}
		],
		...overrides
	};
}

describe('evaluateWeatherAlerts - Precipitation Trigger', () => {
	it('triggers precipitation alert when dry now and rain prob >= 60% in next 1-2 hours', () => {
		const payload = createMockPayload();
		// In hour 1 (15:00), prob is 70%
		payload.hourly[1]!.precipitationProbability = 70;
		payload.hourly[1]!.weatherCode = 61; // Rain

		const nowMs = Date.UTC(2026, 7, 20, 11, 15); // 14:15 in Moscow
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const precipAlert = alerts.find((a) => a.type === 'precipitation');
		expect(precipAlert).toBeDefined();
		expect(precipAlert?.severity).toBe('warning');
		expect(precipAlert?.title).toBe('Precipitation Alert');
		expect(precipAlert?.message).toContain('Rain');
		expect(precipAlert?.message).toContain('by 15:00 · 70%');
	});

	it('triggers precipitation alert when dry now and precip > 0.2mm in next 1-2 hours', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.precipitation = 1.5;
		payload.hourly[1]!.weatherCode = 61;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'ru',
			nowMs,
			quietHours: false
		});

		const precipAlert = alerts.find((a) => a.type === 'precipitation');
		expect(precipAlert).toBeDefined();
		expect(precipAlert?.title).toBe('Приближение осадков');
		expect(precipAlert?.message).toContain('До 15:00 возможен дождь');
	});

	it('does NOT trigger precipitation alert when already raining now', () => {
		const payload = createMockPayload();
		payload.current.precipitation = 1.0;
		payload.current.weatherCode = 61;
		payload.hourly[1]!.precipitationProbability = 80;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const precipAlert = alerts.find((a) => a.type === 'precipitation');
		expect(precipAlert).toBeUndefined();
	});

	it('does NOT trigger when precipitation is far in future (> 2 hours)', () => {
		const payload = createMockPayload();
		// Hour 4 (18:00) has rain, which is 4 hours away
		payload.hourly[4]!.precipitationProbability = 90;
		payload.hourly[4]!.precipitation = 3.0;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const precipAlert = alerts.find((a) => a.type === 'precipitation');
		expect(precipAlert).toBeUndefined();
	});

	it('does NOT trigger when rain probability is low (< 60%) and precip <= 0.2mm', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.precipitationProbability = 40;
		payload.hourly[1]!.precipitation = 0.1;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const precipAlert = alerts.find((a) => a.type === 'precipitation');
		expect(precipAlert).toBeUndefined();
	});
});

describe('evaluateWeatherAlerts - Severe Weather Trigger', () => {
	it('triggers severe warning on thunderstorm (WMO 95, 96, 99)', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.weatherCode = 95;
		payload.hourly[1]!.windSpeed = 12;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const severeAlert = alerts.find((a) => a.type === 'severe');
		expect(severeAlert).toBeDefined();
		expect(severeAlert?.severity).toBe('severe');
		expect(severeAlert?.critical).toBe(true);
		expect(severeAlert?.title).toBe('Severe Weather Alert');
		expect(severeAlert?.message).toContain('Thunderstorm');
	});

	it('triggers severe warning on heavy snow (WMO 75, 86)', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.weatherCode = 75;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'ru',
			nowMs,
			quietHours: false
		});

		const severeAlert = alerts.find((a) => a.type === 'severe');
		expect(severeAlert).toBeDefined();
		expect(severeAlert?.severity).toBe('severe');
		expect(severeAlert?.title).toBe('Штормовое предупреждение');
		expect(severeAlert?.message).toBe('Сильный снегопад');
	});

	it('triggers severe warning on strong winds (>= 15 m/s or gusts >= 18 m/s)', () => {
		const payload = createMockPayload();
		payload.current.windSpeed = 16;
		payload.current.windGusts = 22;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const severeAlert = alerts.find((a) => a.type === 'severe');
		expect(severeAlert).toBeDefined();
		expect(severeAlert?.severity).toBe('severe');
		expect(severeAlert?.critical).toBe(true);
		expect(severeAlert?.message).toContain('22 m/s');
	});
});

describe('evaluateWeatherAlerts - Freeze & Temperature Drop Trigger', () => {
	it('triggers freeze alert when current temp > 0°C and drops <= 0°C in next hours', () => {
		const payload = createMockPayload();
		payload.current.temperature = 3;
		payload.hourly[0]!.temperature = 3;
		payload.hourly[1]!.temperature = 1;
		payload.hourly[2]!.temperature = -2; // Drops below zero

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const freezeAlert = alerts.find((a) => a.type === 'freeze');
		expect(freezeAlert).toBeDefined();
		expect(freezeAlert?.title).toBe('Freeze Warning');
		expect(freezeAlert?.message).toContain('0°C');
		expect(freezeAlert?.message).toContain('icy roads');
	});

	it('triggers freeze alert with Russian localization', () => {
		const payload = createMockPayload();
		payload.current.temperature = 2;
		payload.hourly[1]!.temperature = -1;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'ru',
			nowMs,
			quietHours: false
		});

		const freezeAlert = alerts.find((a) => a.type === 'freeze');
		expect(freezeAlert).toBeDefined();
		expect(freezeAlert?.title).toBe('Предупреждение о заморозках');
		expect(freezeAlert?.message).toContain('гололедица');
	});

	it('triggers drop alert on temperature drop >= 5°C within 3 hours', () => {
		const payload = createMockPayload();
		payload.current.temperature = 20;
		payload.hourly[0]!.temperature = 20;
		payload.hourly[1]!.temperature = 17;
		payload.hourly[2]!.temperature = 14; // Drop of 6°C in 2 hours

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false
		});

		const freezeAlert = alerts.find((a) => a.type === 'freeze');
		expect(freezeAlert).toBeDefined();
		expect(freezeAlert?.message).toContain('drop by');
	});
});

describe('evaluateWeatherAlerts - Quiet Hours & Filtering', () => {
	it('suppresses non-critical alerts during quiet hours (23:00 to 07:00)', () => {
		const payload = createMockPayload({
			current: {
				time: '2026-08-20T23:30',
				temperature: 15,
				apparentTemperature: 15,
				weatherCode: 1,
				humidity: 50,
				pressureHpa: 1013,
				windSpeed: 4,
				windDirection: 180,
				windGusts: 6,
				precipitation: 0
			},
			hourly: [
				'2026-08-20T23:00',
				'2026-08-21T00:00',
				'2026-08-21T01:00',
				'2026-08-21T02:00'
			].map((time, idx) => ({
				time,
				temperature: 15 - idx,
				apparentTemperature: 15 - idx,
				weatherCode: idx === 1 ? 61 : 1,
				precipitationProbability: idx === 1 ? 80 : 0,
				precipitation: idx === 1 ? 1.0 : 0,
				windSpeed: 4,
				windDirection: 180
			}))
		});

		const nowMs = Date.UTC(2026, 7, 20, 20, 30); // 23:30 in Moscow
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: true
		});

		expect(alerts.find((a) => a.type === 'precipitation')).toBeUndefined();
	});

	it('does NOT suppress critical severe warnings during quiet hours', () => {
		const payload = createMockPayload({
			current: {
				time: '2026-08-20T23:30',
				temperature: 15,
				apparentTemperature: 15,
				weatherCode: 1,
				humidity: 50,
				pressureHpa: 1013,
				windSpeed: 4,
				windDirection: 180,
				windGusts: 6,
				precipitation: 0
			},
			hourly: [
				'2026-08-20T23:00',
				'2026-08-21T00:00',
				'2026-08-21T01:00',
				'2026-08-21T02:00'
			].map((time, idx) => ({
				time,
				temperature: 15 - idx,
				apparentTemperature: 15 - idx,
				weatherCode: idx === 1 ? 95 : 1,
				precipitationProbability: 0,
				precipitation: 0,
				windSpeed: 4,
				windDirection: 180
			}))
		});

		const nowMs = Date.UTC(2026, 7, 20, 20, 30); // 23:30 in Moscow
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: true
		});

		const severeAlert = alerts.find((a) => a.type === 'severe');
		expect(severeAlert).toBeDefined();
		expect(severeAlert?.critical).toBe(true);
	});

	it('filters out alerts that are disabled in enabledTypes option', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.precipitationProbability = 80;
		payload.hourly[1]!.weatherCode = 61;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false,
			enabledTypes: {
				precipitation: false
			}
		});

		expect(alerts.find((a) => a.type === 'precipitation')).toBeUndefined();
	});

	it('filters out alerts within 3-hour rate limit window', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.precipitationProbability = 80;
		payload.hourly[1]!.weatherCode = 61;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const oneHourAgo = nowMs - 60 * 60 * 1000;

		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false,
			lastSentTimestamps: {
				precipitation: oneHourAgo
			}
		});

		expect(alerts.find((a) => a.type === 'precipitation')).toBeUndefined();
	});

	it('allows alert if last sent was > 3 hours ago', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.precipitationProbability = 80;
		payload.hourly[1]!.weatherCode = 61;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const fourHoursAgo = nowMs - 4 * 60 * 60 * 1000;

		const alerts = evaluateWeatherAlerts(payload, {
			lang: 'en',
			nowMs,
			quietHours: false,
			lastSentTimestamps: {
				precipitation: fourHoursAgo
			}
		});

		expect(alerts.find((a) => a.type === 'precipitation')).toBeDefined();
	});
});

describe('evaluateWeatherAlerts - H2 timing, intervals, timezones & fetchedAt', () => {
	it('shows confirmed interval for future thunderstorm and does not invent end at window boundary', () => {
		const payload = createMockPayload();
		// Window is 14:00, 15:00, 16:00, 17:00
		payload.hourly[1]!.weatherCode = 95;
		payload.hourly[2]!.weatherCode = 95;
		payload.hourly[3]!.weatherCode = 1; // Clears at 17:00 -> confirmed end

		const nowMs = Date.UTC(2026, 7, 20, 11, 15); // 14:15 Moscow
		const confirmed = evaluateWeatherAlerts(payload, { lang: 'ru', nowMs, quietHours: false });
		const thunderConfirmed = confirmed.find((a) => a.type === 'severe');
		expect(thunderConfirmed?.headline).toBe('Гроза');
		expect(thunderConfirmed?.timing).toBe('Ожидается с 15:00 до 17:00');

		// Now extend thunderstorm to window boundary (17:00) -> no invented end!
		payload.hourly[3]!.weatherCode = 95;
		const openEnded = evaluateWeatherAlerts(payload, { lang: 'ru', nowMs, quietHours: false });
		const thunderOpen = openEnded.find((a) => a.type === 'severe');
		expect(thunderOpen?.timing).toBe('Ожидается с 15:00');
		expect(thunderOpen?.timing).not.toContain('до ');
	});

	it('shows "Now" for ongoing thunderstorm with no invented end on boundary, and "Now, until" when clearing inside window', () => {
		const payload = createMockPayload();
		payload.current.weatherCode = 95;
		payload.hourly[0]!.weatherCode = 95;
		payload.hourly[1]!.weatherCode = 95;
		payload.hourly[2]!.weatherCode = 1;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const en = evaluateWeatherAlerts(payload, { lang: 'en', nowMs, quietHours: false });
		expect(en.find((a) => a.type === 'severe')?.timing).toBe('Now, until 16:00');

		payload.hourly[2]!.weatherCode = 95;
		payload.hourly[3]!.weatherCode = 95;
		const open = evaluateWeatherAlerts(payload, { lang: 'en', nowMs, quietHours: false });
		expect(open.find((a) => a.type === 'severe')?.timing).toBe('Now');
	});

	it('does not merge separate episodes separated by a gap', () => {
		const timing = formatEventTiming(
			[false, true, false, true],
			['2026-08-20T14:00', '2026-08-20T15:00', '2026-08-20T16:00', '2026-08-20T17:00'],
			false,
			'ru'
		);
		expect(timing).toBe('Ожидается с 15:00 до 16:00');
	});

	it('handles midnight crossing and city timezone for fetchedAt', () => {
		const payload = createMockPayload({
			timezone: 'Asia/Tokyo',
			fetchedAt: Date.UTC(2026, 7, 20, 13, 20), // 22:20 in Tokyo (UTC+9)
			current: {
				time: '2026-08-20T22:30',
				temperature: 22,
				apparentTemperature: 22,
				weatherCode: 1,
				humidity: 60,
				pressureHpa: 1010,
				windSpeed: 4,
				windDirection: 180,
				windGusts: 6,
				precipitation: 0
			},
			hourly: [
				'2026-08-20T22:00',
				'2026-08-20T23:00',
				'2026-08-21T00:00',
				'2026-08-21T01:00'
			].map((time, idx) => ({
				time,
				temperature: 22,
				apparentTemperature: 22,
				weatherCode: idx === 1 || idx === 2 ? 95 : 1,
				precipitationProbability: 0,
				precipitation: 0,
				windSpeed: 4,
				windDirection: 180
			}))
		});

		const nowMs = Date.UTC(2026, 7, 20, 13, 30); // 22:30 Tokyo
		const alerts = evaluateWeatherAlerts(payload, { lang: 'ru', nowMs, quietHours: false });
		const severe = alerts.find((a) => a.type === 'severe');
		expect(severe?.timing).toBe('Ожидается с 23:00 до 01:00');
		expect(severe?.updatedLabel).toBe('Обновлено в 22:20');
	});

	it('omits updatedLabel when payload.fetchedAt is absent and returns empty when stale', () => {
		const payload = createMockPayload();
		payload.hourly[1]!.weatherCode = 95;
		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const alerts = evaluateWeatherAlerts(payload, { lang: 'en', nowMs, quietHours: false });
		expect(alerts.find((a) => a.type === 'severe')?.updatedLabel).toBeUndefined();

		// Past last hour in payload -> stale -> no alerts
		const expiredMs = Date.UTC(2026, 7, 21, 12, 0);
		expect(evaluateWeatherAlerts(payload, { lang: 'en', nowMs: expiredMs })).toEqual([]);
	});

	it('aligns precipitation alert interval with Open-Meteo preceding-hour semantics and precipitationWindow', () => {
		const payload = createMockPayload();
		// now is 14:15 Moscow -> hourStartIdx is 14:00 (interval 13:00-14:00 already ended).
		// upcomingHours[0] = 15:00 (interval 14:00-15:00), upcomingHours[1] = 16:00 (dry).
		payload.hourly[1]!.precipitationProbability = 70;
		payload.hourly[1]!.weatherCode = 61;

		const nowMs = Date.UTC(2026, 7, 20, 11, 15);
		const ru = evaluateWeatherAlerts(payload, { lang: 'ru', nowMs, quietHours: false });
		const ruPrecip = ru.find((a) => a.type === 'precipitation');
		expect(ruPrecip?.message).toBe('До 15:00 возможен дождь · 70%');
		expect(ruPrecip?.timing).toBe('До 15:00');

		const en = evaluateWeatherAlerts(payload, { lang: 'en', nowMs, quietHours: false });
		const enPrecip = en.find((a) => a.type === 'precipitation');
		expect(enPrecip?.message).toBe('Rain possible by 15:00 · 70%');
		expect(enPrecip?.timing).toBe('By 15:00');
	});

	it('handles future precipitation interval, boundary, gaps, ended intervals, and midnight crossing', () => {
		// Ended interval at 14:00 (13:00-14:00) is ignored when now is 14:15
		expect(
			formatPrecipIntervalTiming(
				[true, false, true, false],
				['2026-08-20T14:00', '2026-08-20T15:00', '2026-08-20T16:00', '2026-08-20T17:00'],
				'2026-08-20T14:15',
				'ru'
			)
		).toBe('Ожидается с 15:00 до 16:00');

		// Window boundary without confirmed end does not invent end time
		expect(
			formatPrecipIntervalTiming(
				[false, true],
				['2026-08-20T15:00', '2026-08-20T16:00'],
				'2026-08-20T14:15',
				'ru'
			)
		).toBe('Ожидается с 15:00');

		// Ongoing hour reaching window boundary
		expect(
			formatPrecipIntervalTiming(
				[true, true],
				['2026-08-20T15:00', '2026-08-20T16:00'],
				'2026-08-20T14:15',
				'en'
			)
		).toBe('Within the hour');

		// Midnight crossing: 00:00 covers 23:00-00:00
		expect(
			formatPrecipIntervalTiming(
				[false, true, false],
				['2026-08-20T23:00', '2026-08-21T00:00', '2026-08-21T01:00'],
				'2026-08-20T22:15',
				'ru'
			)
		).toBe('Ожидается с 23:00 до 00:00');
		expect(
			formatPrecipIntervalTiming(
				[true, false],
				['2026-08-21T00:00', '2026-08-21T01:00'],
				'2026-08-20T23:15',
				'ru'
			)
		).toBe('До 00:00');

		// Instantaneous thunderstorm is NOT shifted by -1h
		expect(
			formatEventTiming(
				[false, true, true, false],
				['2026-08-20T14:00', '2026-08-20T15:00', '2026-08-20T16:00', '2026-08-20T17:00'],
				false,
				'ru'
			)
		).toBe('Ожидается с 15:00 до 17:00');
	});
});
