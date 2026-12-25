import { describe, expect, it } from 'vitest';
import { coverageTile, forecastFrames, forecastInterval, hasRadarCoverage } from '../precipitation';

const moscow = {
	id: '55.7500,37.6200', name: 'Москва', latitude: 55.75, longitude: 37.62,
	timezone: 'Europe/Moscow', countryCode: 'RU'
};

describe('precipitation coverage and forecast', () => {
	it('uses the forecast for Russia even before loading radar imagery', async () => {
		expect(await hasRadarCoverage(moscow)).toBe(false);
	});

	it('locates the city within a RainViewer coverage tile at z7', () => {
		const tile = coverageTile(moscow);
		expect(tile.url).toContain('/coverage/0/512/7/77/40/0/0_0.png');
		expect(tile.x).toBe(192);
		expect(tile.y).toBeGreaterThanOrEqual(0);
		expect(tile.y).toBeLessThan(512);
	});

	it('requests six hourly accumulations starting with the current hour, including midnight', () => {
		const frames = forecastFrames(Date.parse('2026-12-31T23:59:59Z'));
		expect(frames).toHaveLength(6);
		expect(frames[0]?.tileUrl).toContain('BBOX={bbox-epsg-3857}');
		expect(frames[0]?.tileUrl).toContain('LAYERS=GDPS_15km_Precip-Accum1h');
		expect(frames[0]?.tileUrl).toContain('TIME=2027-01-01T00:00:00Z');
		expect(frames[5]?.tileUrl).toContain('TIME=2027-01-01T05:00:00Z');
		expect(forecastFrames(Date.parse('2027-01-01T00:00:00Z'))[0]).toEqual(frames[1]);
	});

	it('labels the accumulation interval in city time, including half-hour offsets', () => {
		const end = Date.parse('2026-12-25T21:00:00Z') / 1000;
		expect(forecastInterval(end, moscow.timezone)).toBe('23:00–00:00');
		expect(forecastInterval(end, 'Asia/Kolkata')).toBe('01:30–02:30');
	});
});
