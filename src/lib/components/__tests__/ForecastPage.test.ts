import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import ForecastPage from '../../../routes/forecast/+page.svelte';

const { page, store } = vi.hoisted(() => {
	const time = '2026-12-26T12:00';
	const current = { time, temperature: 5, weatherCode: 3, windSpeed: 3 };
	return {
		page: { url: new URL('https://example.org/weather/forecast/') },
		store: {
			status: 'fresh',
			payload: {
				timezone: 'UTC',
				current,
				hourly: [current],
				daily: [{ date: time.slice(0, 10), temperatureMin: -2, temperatureMax: 7, weatherCode: 3 }]
			}
		}
	};
});

vi.mock('$app/state', () => ({ page }));
vi.mock('$lib/stores/context', () => ({ getForecastStore: () => store }));
vi.mock('$lib/stores/settings.svelte', () => ({
	getSettingsStore: () => ({ language: 'ru', tempUnit: 'celsius' })
}));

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
