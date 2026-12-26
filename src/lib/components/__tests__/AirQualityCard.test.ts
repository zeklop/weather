import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import AirQualityCard from '../AirQualityCard.svelte';
import type { AirQualityData } from '$lib/types';

describe('AirQualityCard component', () => {
	it('renders summary in Russian with AQI number and category', () => {
		const data: AirQualityData = {
			aqi: 28,
			pollutants: {
				pm2_5: 12,
				pm10: 18,
				nitrogenDioxide: 14,
				sulphurDioxide: 5,
				ozone: 40,
				carbonMonoxide: 300
			},
			pollen: {
				alder: 0,
				birch: 35,
				grass: 5,
				mugwort: 0,
				olive: 0,
				ragweed: 0
			},
			hasPollenCoverage: true
		};

		const result = render(AirQualityCard, {
			props: { data, lang: 'ru' }
		});

		expect(result.html).toContain('Качество воздуха и пыльца');
		expect(result.html).toContain('28');
		expect(result.html).toContain('Хорошее');
		expect(result.html).toContain('Основной аллерген');
		expect(result.html).toContain('Берёза');
	});

	it('renders in English when lang is en', () => {
		const data: AirQualityData = {
			aqi: 15,
			pollutants: {
				pm2_5: 6,
				pm10: 10,
				nitrogenDioxide: 8,
				sulphurDioxide: 2,
				ozone: 30,
				carbonMonoxide: 200
			},
			pollen: {
				alder: 0,
				birch: 0,
				grass: 0,
				mugwort: 0,
				olive: 0,
				ragweed: 0
			},
			hasPollenCoverage: true
		};

		const result = render(AirQualityCard, {
			props: { data, lang: 'en' }
		});

		expect(result.html).toContain('Air Quality &amp; Pollen');
		expect(result.html).toContain('Good');
	});

	it('renders loading skeleton without error text, dashes, or accordion (H5)', () => {
		const result = render(AirQualityCard, {
			props: { data: null, status: 'loading', lang: 'ru' }
		});

		expect(result.html).toContain('aria-busy="true"');
		expect(result.html).not.toContain('Нет данных о качестве воздуха');
		expect(result.html).not.toContain('accordion-toggle');
		expect(result.html).not.toContain('—');
	});

	it.each([
		['empty', 'ru', 'Нет данных о качестве воздуха'],
		['error', 'ru', 'Нет данных о качестве воздуха'],
		['empty', 'en', 'Air quality data unavailable'],
		['error', 'en', 'Air quality data unavailable']
	] as const)('renders only a localized line on %s state in %s (H5)', (status, lang, expected) => {
		const result = render(AirQualityCard, {
			props: { data: null, status, lang }
		});

		expect(result.html).toContain(expected);
		expect(result.html).not.toContain('accordion-toggle');
		expect(result.html).not.toContain('gauge-wrap');
		expect(result.html).not.toContain('—');
	});

	it('renders partial pollen data without AQI (H5)', () => {
		const data: AirQualityData = {
			aqi: null,
			pollutants: {
				pm2_5: null,
				pm10: null,
				nitrogenDioxide: null,
				sulphurDioxide: null,
				ozone: null,
				carbonMonoxide: null
			},
			pollen: {
				alder: 0,
				birch: 45,
				grass: null,
				mugwort: null,
				olive: null,
				ragweed: null
			},
			hasPollenCoverage: true
		};

		const result = render(AirQualityCard, {
			props: { data, status: 'loaded', lang: 'ru' }
		});

		expect(result.html).toContain('Берёза');
		expect(result.html).toContain('accordion-toggle');
		expect(result.html).not.toContain('aqi-badge-top');
		expect(result.html).not.toContain('gauge-wrap');
	});

	it('treats AQI 0 as a valid value (H5)', () => {
		const data: AirQualityData = {
			aqi: 0,
			pollutants: {
				pm2_5: 0,
				pm10: null,
				nitrogenDioxide: null,
				sulphurDioxide: null,
				ozone: null,
				carbonMonoxide: null
			},
			pollen: {
				alder: null,
				birch: null,
				grass: null,
				mugwort: null,
				olive: null,
				ragweed: null
			},
			hasPollenCoverage: false
		};

		const result = render(AirQualityCard, {
			props: { data, status: 'loaded', lang: 'en' }
		});

		expect(result.html).toMatch(/aqi-num[^>]*>0</);
		expect(result.html).toContain('gauge-wrap');
		expect(result.html).not.toContain('Air quality data unavailable');
	});
});
