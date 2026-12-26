import { describe, expect, it } from 'vitest';
import {
	buildRangeGradient,
	getRangeBarGeometry,
	getTempColor
} from '../tempRange';

describe('tempRange helpers (H3)', () => {
	it('places +10..+20 at 25%..75% inside a +5..+25 week', () => {
		const geo = getRangeBarGeometry(10, 20, 5, 25);
		expect(geo).toEqual({
			leftPct: 25,
			rightPct: 25,
			widthPct: 50,
			singlePoint: false
		});
	});

	it('preserves identical linear proportions in Fahrenheit', () => {
		const toF = (c: number) => c * 1.8 + 32;
		const geoC = getRangeBarGeometry(10, 20, 5, 25);
		const geoF = getRangeBarGeometry(toF(10), toF(20), toF(5), toF(25));
		expect(geoF.leftPct).toBeCloseTo(geoC.leftPct, 6);
		expect(geoF.rightPct).toBeCloseTo(geoC.rightPct, 6);
		expect(geoF.widthPct).toBeCloseTo(geoC.widthPct, 6);
	});

	it('handles negative temperatures without dividing by zero or warming colors', () => {
		const geo = getRangeBarGeometry(-15, -5, -20, 0);
		expect(geo).toEqual({
			leftPct: 25,
			rightPct: 25,
			widthPct: 50,
			singlePoint: false
		});

		const cold = getTempColor(-15);
		const cool = getTempColor(-5);
		const hot = getTempColor(32);
		expect(cold).not.toBe(hot);
		expect(cool).not.toBe(hot);
		// Blue channel should dominate at -15°C and -5°C
		expect(parseInt(cold.slice(5, 7), 16)).toBeGreaterThan(parseInt(cold.slice(1, 3), 16));
		expect(parseInt(cool.slice(5, 7), 16)).toBeGreaterThan(parseInt(cool.slice(1, 3), 16));
	});

	it('handles equal min and max across the whole week', () => {
		const geo = getRangeBarGeometry(12, 12, 12, 12);
		expect(geo).toEqual({
			leftPct: 0,
			rightPct: 0,
			widthPct: 100,
			singlePoint: true
		});
		expect(buildRangeGradient(12, 12)).toBe(getTempColor(12));
	});

	it('handles a single flat day inside a wider week', () => {
		const geo = getRangeBarGeometry(15, 15, 5, 25);
		expect(geo).toEqual({
			leftPct: 50,
			rightPct: 50,
			widthPct: 0,
			singlePoint: true
		});
	});

	it('maps the same temperature to the exact same color across calls', () => {
		expect(getTempColor(10)).toBe(getTempColor(10));
		const grad = buildRangeGradient(5, 25);
		expect(grad).toContain('linear-gradient(90deg,');
		expect(grad).toContain(getTempColor(5));
		expect(grad).toContain(getTempColor(10));
		expect(grad).toContain(getTempColor(20));
		expect(grad).toContain(getTempColor(25));
	});
});
