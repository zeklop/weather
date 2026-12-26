import { describe, expect, it } from 'vitest';
import type { HourForecast } from '$lib/types';
import { buildPressureSummary, classifyPressureTrend } from '../pressure';

function makeHour(time: string, pressureHpa: number | null | undefined): HourForecast {
	return {
		time,
		temperature: 5,
		apparentTemperature: 3,
		weatherCode: 3,
		precipitationProbability: 0,
		precipitation: 0,
		windSpeed: 3,
		windDirection: 200,
		...(pressureHpa !== undefined ? { pressureHpa } : {})
	};
}

function make24h(endIso: string, values: (number | null)[]): HourForecast[] {
	const endMs = new Date(`${endIso}:00Z`).getTime();
	return values.map((p, idx) => {
		const offsetHours = values.length - 1 - idx;
		const iso = new Date(endMs - offsetHours * 3600_000).toISOString().slice(0, 16);
		return makeHour(iso, p);
	});
}

describe('classifyPressureTrend', () => {
	it('classifies rising, falling, steady, and null', () => {
		expect(classifyPressureTrend(null)).toBeNull();
		expect(classifyPressureTrend(Number.NaN)).toBeNull();
		expect(classifyPressureTrend(1.0)).toBe('rising');
		expect(classifyPressureTrend(4.2)).toBe('rising');
		expect(classifyPressureTrend(-1.0)).toBe('falling');
		expect(classifyPressureTrend(-5.1)).toBe('falling');
		expect(classifyPressureTrend(0.9)).toBe('steady');
		expect(classifyPressureTrend(-0.9)).toBe('steady');
		expect(classifyPressureTrend(0)).toBe('steady');
	});
});

describe('buildPressureSummary', () => {
	it('computes falling, rising, and steady trends over 6 hours', () => {
		const fallingHours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, (_, i) => 1028 - i * 0.5));
		const falling = buildPressureSummary({ time: '2026-12-26T13:00', pressureHpa: 1016 }, fallingHours);
		expect(falling.hasHistory).toBe(true);
		expect(falling.reference6hTime).toBe('2026-12-26T07:00');
		expect(falling.delta6hHpa).toBeCloseTo(-3.0, 5);
		expect(falling.trend).toBe('falling');
		expect(falling.segments).toHaveLength(1);

		const risingHours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, (_, i) => 1005 + i * 0.4));
		const rising = buildPressureSummary({ time: '2026-12-26T13:00', pressureHpa: 1014.6 }, risingHours);
		expect(rising.delta6hHpa).toBeCloseTo(2.4, 5);
		expect(rising.trend).toBe('rising');

		const steadyHours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, () => 1013.2));
		const steady = buildPressureSummary({ time: '2026-12-26T13:00', pressureHpa: 1013.5 }, steadyHours);
		expect(steady.delta6hHpa).toBeCloseTo(0.3, 5);
		expect(steady.trend).toBe('steady');
	});

	it('uses real wall-time instead of array index when gaps exist', () => {
		const hours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, () => 1020));
		// Remove 07:00 (exactly 6h before 13:00) and leave 06:00 and 08:00.
		const filtered = hours.filter((h) => h.time !== '2026-12-26T07:00');
		const summary = buildPressureSummary({ time: '2026-12-26T13:00', pressureHpa: 1014 }, filtered);

		expect(summary.hasHistory).toBe(true);
		expect(summary.reference6hTime).toBeNull();
		expect(summary.delta6hHpa).toBeNull();
		expect(summary.trend).toBeNull();
		// Gap between 06:00 and 08:00 is 120 min (> 90 min), so SVG path splits into 2 segments.
		expect(summary.segments).toHaveLength(2);
	});

	it('matches the closest reading within ±30 min for 15-minute offsets like Open-Meteo', () => {
		const hours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, (_, i) => 1026 - i * 0.2));
		const summary = buildPressureSummary({ time: '2026-12-26T13:45', pressureHpa: 1020.0 }, hours);
		// 6h before 13:45 is 07:45; closest hour is 08:00 (15 min diff, index 19 -> 1022.2).
		expect(summary.reference6hTime).toBe('2026-12-26T08:00');
		expect(summary.delta6hHpa).toBeCloseTo(1020.0 - 1022.2, 5);
		expect(summary.trend).toBe('falling');
		expect(summary.hasHistory).toBe(true);
		expect(summary.segments).toHaveLength(1);
	});

	it.each([
		{ currentTime: '2026-12-26T13:00', missing: '2026-12-26T07:00', label: ':00 missing 07:00' },
		{ currentTime: '2026-12-26T13:15', missing: '2026-12-26T07:00', label: ':15 missing 07:00 (08:00 is 5h15m ago)' },
		{ currentTime: '2026-12-26T13:45', missing: '2026-12-26T08:00', label: ':45 missing 08:00 (07:00 is 6h45m ago)' },
		{ currentTime: '2026-12-26T02:15', missing: '2026-12-25T20:00', label: 'midnight boundary missing 20:00' }
	])('does not substitute an adjacent hour when the nearest 6h reading is absent ($label)', ({ currentTime, missing }) => {
		const endHour = `${currentTime.slice(0, 13)}:00`;
		const hours = make24h(endHour, Array.from({ length: 25 }, () => 1020)).filter(
			(h) => h.time !== missing
		);
		const summary = buildPressureSummary({ time: currentTime, pressureHpa: 1020 }, hours);
		expect(summary.reference6hTime).toBeNull();
		expect(summary.delta6hHpa).toBeNull();
		expect(summary.trend).toBeNull();
		expect(summary.hasHistory).toBe(true);
		expect(summary.segments).toHaveLength(2);
	});

	it.each([
		{ currentTime: '2026-12-26T13:00', expected: '2026-12-26T07:00' },
		{ currentTime: '2026-12-26T13:15', expected: '2026-12-26T07:00' },
		{ currentTime: '2026-12-26T13:30', expected: '2026-12-26T07:00' },
		{ currentTime: '2026-12-26T13:45', expected: '2026-12-26T08:00' },
		{ currentTime: '2026-12-26T02:15', expected: '2026-12-25T20:00' }
	])('picks the nearest hour within ±30 min for $currentTime', ({ currentTime, expected }) => {
		const endHour = `${currentTime.slice(0, 13)}:00`;
		const hours = make24h(endHour, Array.from({ length: 25 }, () => 1018));
		const summary = buildPressureSummary({ time: currentTime, pressureHpa: 1020 }, hours);
		expect(summary.reference6hTime).toBe(expected);
		expect(summary.delta6hHpa).toBeCloseTo(2, 5);
		expect(summary.trend).toBe('rising');
	});

	it('returns no history and no fabricated trend for legacy cached payloads without hourly pressure', () => {
		const legacyHours = [
			makeHour('2026-12-26T10:00', undefined),
			makeHour('2026-12-26T11:00', undefined),
			makeHour('2026-12-26T12:00', undefined)
		];
		const summary = buildPressureSummary({ time: '2026-12-26T12:30', pressureHpa: 1015 }, legacyHours);
		expect(summary.hasHistory).toBe(false);
		expect(summary.reference6hTime).toBeNull();
		expect(summary.delta6hHpa).toBeNull();
		expect(summary.trend).toBeNull();
		expect(summary.segments).toEqual([]);
	});

	it('always includes the standard 760 mmHg reference line inside vertical bounds', () => {
		const highHours = make24h('2026-12-26T13:00', Array.from({ length: 25 }, () => 1030));
		const summary = buildPressureSummary({ time: '2026-12-26T13:00', pressureHpa: 1031 }, highHours);
		expect(summary.standardY).toBeGreaterThan(summary.nowY);
		expect(summary.minHpa).toBeLessThan(1013.25);
		expect(summary.maxHpa).toBeGreaterThan(1031);
	});
});
