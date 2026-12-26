import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PressureCard from '../PressureCard.svelte';
import { configureUnits } from '$lib/weather/units';
import type { CurrentWeather, HourForecast } from '$lib/types';

vi.mock('$lib/stores/settings.svelte', () => ({
	getSettingsStore: () => ({ language: 'ru' })
}));

function makeCurrent(pressureHpa: number, time = '2026-12-26T13:00'): CurrentWeather {
	return {
		time,
		temperature: 5,
		apparentTemperature: 3,
		weatherCode: 3,
		humidity: 80,
		pressureHpa,
		windSpeed: 4,
		windDirection: 220,
		windGusts: 8,
		precipitation: 0
	};
}

function makeHistory(endIso: string, values: (number | null)[]): HourForecast[] {
	const endMs = new Date(`${endIso}:00Z`).getTime();
	return values.map((p, idx) => {
		const offset = values.length - 1 - idx;
		const time = new Date(endMs - offset * 3600_000).toISOString().slice(0, 16);
		return {
			time,
			temperature: 5,
			apparentTemperature: 3,
			weatherCode: 3,
			precipitationProbability: 0,
			precipitation: 0,
			windSpeed: 4,
			windDirection: 220,
			pressureHpa: p
		};
	});
}

beforeEach(() => {
	configureUnits({ temperature: 'celsius', wind: 'ms', precip: 'mm', pressure: 'mmhg' });
});

describe('PressureCard', () => {
	it.each([
		{ unit: 'mmhg' as const, lang: 'ru' as const, value: '766 мм рт. ст.', delta: '−3 мм рт. ст.' },
		{ unit: 'hpa' as const, lang: 'en' as const, value: '1021 hPa', delta: '−4 hPa' },
		{ unit: 'inhg' as const, lang: 'en' as const, value: '30.15 inHg', delta: '−0.12 inHg' }
	])('renders collapsed summary strip with value, trend and 6h delta in $unit ($lang)', ({ unit, lang, value, delta }) => {
		configureUnits({ pressure: unit });
		const history = makeHistory('2026-12-26T13:00', Array.from({ length: 25 }, (_, i) => (i === 18 ? 1025 : 1022)));
		const { html } = render(PressureCard, {
			props: {
				current: makeCurrent(1021),
				hourly: history,
				lang
			}
		});
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain('aria-controls="pressure-details"');
		expect(html).toContain(value);
		expect(html).toContain(delta);
		expect(html).toContain(lang === 'ru' ? 'Падает' : 'Falling');
		expect(html).toContain('sr-only');
		expect(html).not.toContain('role="img"');
	});

	it('does not fabricate delta or trend when 6h-ago reading is missing', () => {
		const history = makeHistory('2026-12-26T13:00', Array.from({ length: 25 }, () => 1018)).filter(
			(h) => h.time !== '2026-12-26T07:00'
		);
		const { html } = render(PressureCard, {
			props: {
				current: makeCurrent(1018),
				hourly: history,
				lang: 'ru'
			}
		});
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain('764 мм рт. ст.');
		expect(html).not.toContain('Без изменений');
		expect(html).not.toContain('за 6 ч');
	});

	it('keeps current pressure readable in collapsed state when legacy cache lacks hourly pressure', () => {
		const { html } = render(PressureCard, {
			props: {
				current: makeCurrent(1015),
				hourly: [
					{
						time: '2026-12-26T12:00',
						temperature: 5,
						apparentTemperature: 3,
						weatherCode: 3,
						precipitationProbability: 0,
						precipitation: 0,
						windSpeed: 4,
						windDirection: 220
					}
				],
				lang: 'en'
			}
		});
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain('761 mmHg');
		expect(html).not.toContain('role="img"');
		expect(html).not.toContain('Steady');
	});
});
