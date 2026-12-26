import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ForecastPage from '../../../routes/forecast/+page.svelte';
import { configureUnits } from '$lib/weather/units';

const { page, settings, store } = vi.hoisted(() => {
	const time = '2026-12-26T12:00';
	const current = {
		time,
		temperature: 5,
		weatherCode: 3,
		windSpeed: 3,
		windDirection: 211,
		precipitation: 0
	};
	return {
		page: { url: new URL('https://example.org/weather/forecast/') },
		settings: { language: 'ru' as 'ru' | 'en', tempUnit: 'celsius' as 'celsius' | 'fahrenheit' },
		store: {
			status: 'fresh',
			refreshing: false,
			payload: {
				timezone: 'UTC',
				current,
				hourly: [
					{
						...current,
						precipitationProbability: 10
					}
				],
				daily: [
					{
						date: time.slice(0, 10),
						temperatureMin: -2,
						temperatureMax: 7,
						weatherCode: 3,
						precipitationProbabilityMax: 10,
						precipitationSum: 0,
						sunrise: null,
						sunset: null
					}
				]
			} as Record<string, unknown>
		}
	};
});

vi.mock('$app/state', () => ({ page }));
vi.mock('$lib/stores/context', () => ({ getForecastStore: () => store }));
vi.mock('$lib/stores/settings.svelte', () => ({
	getSettingsStore: () => settings
}));

function makeHourly(count: number, startIso = '2026-12-26T12:00') {
	const start = new Date(`${startIso}:00Z`).getTime();
	return Array.from({ length: count }, (_, idx) => {
		const iso = new Date(start + idx * 3600_000).toISOString().slice(0, 16);
		return {
			time: iso,
			temperature: 5 + (idx % 6),
			apparentTemperature: 3 + (idx % 6),
			weatherCode: 3,
			precipitationProbability: idx === 1 ? 0 : idx === 2 ? 20 : idx === 3 ? 85 : null,
			precipitation: 0,
			windSpeed: idx === 1 ? 0 : 4.5,
			windDirection: idx === 2 ? null : (idx * 45) % 360
		};
	});
}

function makeDaily(count: number, startDate = '2026-12-26') {
	const start = new Date(`${startDate}T00:00:00Z`).getTime();
	return Array.from({ length: count }, (_, idx) => {
		const date = new Date(start + idx * 86400_000).toISOString().slice(0, 10);
		return {
			date,
			weatherCode: 3,
			temperatureMin: -2 + (idx % 4),
			temperatureMax: 7 + (idx % 5),
			apparentMax: 6,
			apparentMin: -3,
			precipitationProbabilityMax: 20,
			precipitationSum: idx % 3 === 0 ? 1.2 : 0,
			windSpeedMax: 6,
			windGustMax: 10,
			sunrise: null,
			sunset: null,
			uvIndexMax: null as number | null
		};
	});
}

beforeEach(() => {
	settings.language = 'ru';
	settings.tempUnit = 'celsius';
	configureUnits({ temperature: 'celsius', wind: 'ms', precip: 'mm', pressure: 'mmhg' });
	page.url = new URL('https://example.org/weather/forecast/');
	store.payload = {
		timezone: 'UTC',
		current: {
			time: '2026-12-26T12:00',
			temperature: 5,
			weatherCode: 3,
			windSpeed: 3,
			windDirection: 211,
			precipitation: 0
		},
		hourly: [
			{
				time: '2026-12-26T12:00',
				temperature: 5,
				weatherCode: 3,
				windSpeed: 3,
				windDirection: 211,
				precipitation: 0,
				precipitationProbability: 10
			}
		],
		daily: makeDaily(1)
	};
});

describe('forecast navigation', () => {
	it.each([
		['', 'hourly'],
		['?view=hourly', 'hourly'],
		['?view=daily', 'daily'],
		['#daily', 'daily']
	])('selects the right period at /weather/forecast/%s', (suffix, period) => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			page.url = new URL('https://example.org/weather/forecast/' + suffix);
			const { html } = render(ForecastPage);
			expect(html).toContain(`href="?view=${period}" aria-current="page"`);
			expect(html.match(/aria-current="page"/g)).toHaveLength(1);
			expect(html).toContain('hour-row');
			expect(html).toContain('day-row');
			expect(html).toContain('−2°');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('forecast horizon and accuracy note (F2)', () => {
	it('renders up to 16 days with accuracy note only after day 10 and caps hourly at 48', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			store.payload = {
				timezone: 'UTC',
				current: {
					time: '2026-12-26T12:00',
					temperature: 5,
					weatherCode: 3,
					windSpeed: 4.5,
					windDirection: 211,
					precipitation: 0
				},
				hourly: makeHourly(60),
				daily: makeDaily(16)
			};
			const { html } = render(ForecastPage);
			expect(html.match(/class="hour-row/g)).toHaveLength(48);
			expect(html.match(/class="day-row/g)).toHaveLength(16);
			expect(html).toContain('Дальше 10-го дня точность прогноза ниже');
			const noteIdx = html.indexOf('extended-note');
			const dayRows = [...html.matchAll(/class="day-row/g)];
			expect(noteIdx).toBeGreaterThan(dayRows[9]!.index!);
			expect(noteIdx).toBeLessThan(dayRows[10]!.index!);
		} finally {
			vi.useRealTimers();
		}
	});

	it('omits the extended accuracy note for an old 10-day cached payload', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			settings.language = 'en';
			store.payload = {
				timezone: 'UTC',
				current: {
					time: '2026-12-26T12:00',
					temperature: 5,
					weatherCode: 3,
					windSpeed: 4.5,
					windDirection: 211,
					precipitation: 0
				},
				hourly: makeHourly(24),
				daily: makeDaily(10)
			};
			const { html } = render(ForecastPage);
			expect(html.match(/class="day-row/g)).toHaveLength(10);
			expect(html).not.toContain('Lower accuracy beyond day 10');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('precipitation display (F3)', () => {
	it('shows Dry when current precipitation is 0, amount when > 0, and dash when missing', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			store.payload = {
				timezone: 'UTC',
				current: {
					time: '2026-12-26T12:00',
					temperature: 5,
					weatherCode: 3,
					windSpeed: 3,
					windDirection: 180,
					precipitation: 0
				},
				hourly: makeHourly(5),
				daily: makeDaily(2)
			};
			const dryHtml = render(ForecastPage).html;
			expect(dryHtml).toContain('Сухо');
			expect(dryHtml).toContain('hour-precip zero');
			expect(dryHtml).toContain('0%');
			expect(dryHtml).toContain('hour-precip prob-low');
			expect(dryHtml).toContain('20%');
			expect(dryHtml).toContain('hour-precip prob-high');
			expect(dryHtml).toContain('85%');
			expect(dryHtml).toContain('Нет данных');

			settings.language = 'en';
			configureUnits({ precip: 'in' });
			(store.payload as { current: Record<string, unknown> }).current.precipitation = 2.54;
			const wetHtml = render(ForecastPage).html;
			expect(wetHtml).toContain('0.10 in');
			expect(wetHtml).not.toContain('>Dry<');

			delete (store.payload as { current: Record<string, unknown> }).current.precipitation;
			const missingHtml = render(ForecastPage).html;
			expect(missingHtml).not.toContain('>Dry<');
			expect(missingHtml).toContain('No data');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('wind direction arrows and units (F4)', () => {
	it('renders colored direction arrows, units in header, calm and missing states', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			settings.language = 'ru';
			configureUnits({ wind: 'ms' });
			store.payload = {
				timezone: 'UTC',
				current: {
					time: '2026-12-26T12:00',
					temperature: 5,
					weatherCode: 3,
					windSpeed: 4.5,
					windDirection: 211,
					precipitation: 0
				},
				hourly: [
					{
						time: '2026-12-26T12:00',
						temperature: 5,
						weatherCode: 3,
						windSpeed: 4.5,
						windDirection: 211,
						precipitation: 0,
						precipitationProbability: 0
					},
					{
						time: '2026-12-26T13:00',
						temperature: 6,
						weatherCode: 3,
						windSpeed: 0,
						windDirection: 90,
						precipitation: 0,
						precipitationProbability: 0
					},
					{
						time: '2026-12-26T14:00',
						temperature: 6,
						weatherCode: 3,
						windSpeed: 3.2,
						windDirection: null,
						precipitation: 0,
						precipitationProbability: 0
					},
					{
						time: '2026-12-26T15:00',
						temperature: 6,
						weatherCode: 3,
						windSpeed: undefined,
						windDirection: 90,
						precipitation: 0,
						precipitationProbability: 0
					}
				],
				daily: makeDaily(1)
			};
			const ruHtml = render(ForecastPage).html;
			expect(ruHtml).toContain('Ветер, м/с');
			expect(ruHtml).toContain('aria-label="4,5 м/с, Юго-западный, 211°"');
			expect(ruHtml).toContain('wind-dir-sw');
			expect(ruHtml).toContain('transform: rotate(31deg)');
			expect(ruHtml).toContain('wind-calm');
			expect(ruHtml).toContain('Штиль');
			expect(ruHtml).toContain('wind-no-dir');
			expect(ruHtml).toContain('Направление неизвестно');
			expect(ruHtml).toContain('wind-empty');

			settings.language = 'en';
			configureUnits({ wind: 'mph' });
			const enHtml = render(ForecastPage).html;
			expect(enHtml).toContain('Wind, mph');
			expect(enHtml).toContain('aria-label="10.1 mph, Southwest, 211°"');
			expect(enHtml).toContain('Calm');
			expect(enHtml).toContain('Direction unavailable');
		} finally {
			vi.useRealTimers();
		}
	});

	it('renders daily uvIndexMax with explicit maximum label and omits null values', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-26T12:15:00Z'));
			page.url = new URL('https://example.org/weather/forecast/?view=daily');
			const daily = makeDaily(3);
			daily[0].uvIndexMax = 0.9;
			daily[1].uvIndexMax = 5.4;
			daily[2].uvIndexMax = null;
			store.payload = {
				...(store.payload as Record<string, unknown>),
				daily
			};

			settings.language = 'ru';
			const ruHtml = render(ForecastPage).html;
			expect(ruHtml).toContain('Макс. УФ 0,9');
			expect(ruHtml).toContain('Макс. УФ 5');
			expect(ruHtml).toContain('Дневной максимум УФ-индекса: 5');

			settings.language = 'en';
			const enHtml = render(ForecastPage).html;
			expect(enHtml).toContain('Max UV 0.9');
			expect(enHtml).toContain('Max UV 5');
			expect(enHtml).toContain('Daily maximum UV index: 5');
		} finally {
			vi.useRealTimers();
		}
	});
});
