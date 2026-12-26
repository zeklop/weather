import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import WeatherAlertCard from '../WeatherAlertCard.svelte';
import type { WeatherAlert } from '$lib/weather/alerts';

vi.mock('$lib/stores/settings.svelte', () => ({
	getSettingsStore: () => ({ language: 'ru' })
}));

describe('WeatherAlertCard (H2)', () => {
	it('renders phenomenon headline, timing interval, detail, and updatedAt label', () => {
		const alert: WeatherAlert = {
			id: 'severe-2026-08-20T14',
			type: 'severe',
			severity: 'severe',
			title: 'Штормовое предупреждение',
			message: 'Гроза с порывами ветра до 18 м/с',
			headline: 'Гроза',
			timing: 'Ожидается с 16:00 до 19:00',
			detail: 'Порывы ветра до 18 м/с',
			updatedAt: Date.UTC(2026, 7, 20, 12, 20),
			updatedLabel: 'Обновлено в 15:20',
			timestamp: Date.UTC(2026, 7, 20, 12, 30),
			critical: true
		};

		const { html } = render(WeatherAlertCard, { props: { alert } });
		expect(html).toContain('Гроза');
		expect(html).toContain('Ожидается с 16:00 до 19:00');
		expect(html).toContain('Порывы ветра до 18 м/с');
		expect(html).toContain('Обновлено в 15:20');
	});

	it('falls back to title and message when optional H2 fields are absent', () => {
		const alert: WeatherAlert = {
			id: 'legacy',
			type: 'precipitation',
			severity: 'warning',
			title: 'Приближение осадков',
			message: 'До 15:00 возможен дождь',
			timestamp: Date.now()
		};

		const { html } = render(WeatherAlertCard, { props: { alert } });
		expect(html).toContain('Приближение осадков');
		expect(html).toContain('До 15:00 возможен дождь');
		expect(html).not.toContain('alert-updated');
	});
});
