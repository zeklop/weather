import { describe, expect, it } from 'vitest';
import {
	DEFAULT_SECTION_ORDER,
	DEFAULT_VISIBLE_SECTIONS,
	normalizeSectionOrder,
	normalizeVisibleSections,
	type SectionId
} from '../sections';

describe('sections metadata & normalization', () => {
	it('returns default order on empty/invalid inputs', () => {
		expect(normalizeSectionOrder(null)).toEqual(DEFAULT_SECTION_ORDER);
		expect(normalizeSectionOrder(undefined)).toEqual(DEFAULT_SECTION_ORDER);
		expect(normalizeSectionOrder('bad-string')).toEqual(DEFAULT_SECTION_ORDER);
		expect(normalizeSectionOrder({})).toEqual(DEFAULT_SECTION_ORDER);
	});

	it('preserves user custom order while migrating legacy metrics to pressure in place', () => {
		const custom = [
			'astronomy',
			'hourlyRail',
			'hero', // user tried to put hero in 3rd place
			'metrics',
			'alerts' // user tried to put alerts in 5th place
		];
		const normalized = normalizeSectionOrder(custom);
		expect(normalized[0]).toBe('hero');
		expect(normalized[1]).toBe('alerts');
		expect(normalized[2]).toBe('astronomy');
		expect(normalized[3]).toBe('hourlyRail');
		expect(normalized[4]).toBe('pressure');
		expect(normalized).not.toContain('metrics');
		// Missing sections are appended
		expect(normalized).toContain('dailyForecast');
		expect(normalized).toContain('airQuality');
		expect(normalized.length).toBe(DEFAULT_SECTION_ORDER.length);
	});

	it('strips invalid/unknown IDs and duplicates including metrics when pressure is explicit', () => {
		const raw = ['astronomy', 'unknownSection', 'astronomy', 'metrics', 'pressure', 123, null];
		const normalized = normalizeSectionOrder(raw);
		expect(normalized[0]).toBe('hero');
		expect(normalized[1]).toBe('alerts');
		expect(normalized[2]).toBe('astronomy');
		expect(normalized[3]).toBe('pressure');
		expect(normalized).not.toContain('unknownSection');
		expect(normalized).not.toContain('metrics');
		expect(new Set(normalized).size).toBe(DEFAULT_SECTION_ORDER.length);
	});

	it('normalizes visible sections record, enforces locked sections, and inherits legacy metrics visibility', () => {
		expect(normalizeVisibleSections(null)).toEqual(DEFAULT_VISIBLE_SECTIONS);
		expect(normalizeVisibleSections(undefined)).toEqual(DEFAULT_VISIBLE_SECTIONS);

		const hiddenLegacy = {
			hero: false, // locked
			alerts: false, // locked
			astronomy: false,
			metrics: false
		};
		const normalizedHidden = normalizeVisibleSections(hiddenLegacy);
		expect(normalizedHidden.hero).toBe(true);
		expect(normalizedHidden.alerts).toBe(true);
		expect(normalizedHidden.astronomy).toBe(false);
		expect(normalizedHidden.pressure).toBe(false);
		expect(normalizedHidden.hourlyRail).toBe(true); // default

		const explicitPressure = {
			metrics: false,
			pressure: true
		};
		expect(normalizeVisibleSections(explicitPressure).pressure).toBe(true);
	});
});
