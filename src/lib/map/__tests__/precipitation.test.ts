import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkRadarCoverage, coverageTile, forecastFrames, forecastInterval, hasRadarCoverage } from '../precipitation';

const moscow = {
	id: '55.7500,37.6200', name: 'Москва', latitude: 55.75, longitude: 37.62,
	timezone: 'Europe/Moscow', countryCode: 'RU'
};

const amsterdam = {
	id: '52.3700,4.9000', name: 'Amsterdam', latitude: 52.37, longitude: 4.9,
	timezone: 'Europe/Amsterdam', countryCode: 'NL'
};

function stubCoverageCanvas(alpha: number, width = 512, height = 512) {
	const close = vi.fn();
	const drawImage = vi.fn();
	const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray([0, 0, 0, alpha]) }));
	const getContext = vi.fn(() => ({ drawImage, getImageData }));
	vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close })));
	vi.stubGlobal('document', { createElement: vi.fn(() => ({ width: 0, height: 0, getContext })) });
	return { close };
}

describe('precipitation coverage and forecast', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('uses the forecast for Russia even before loading radar imagery', async () => {
		expect(await checkRadarCoverage(moscow)).toBe('uncovered');
		expect(await hasRadarCoverage(moscow)).toBe(false);
	});

	it('returns covered for transparent coverage pixel and uncovered for opaque pixel', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 })));
		const covered = stubCoverageCanvas(0);
		expect(await checkRadarCoverage(amsterdam)).toBe('covered');
		expect(covered.close).toHaveBeenCalledTimes(1);

		const uncovered = stubCoverageCanvas(255);
		expect(await checkRadarCoverage(amsterdam)).toBe('uncovered');
		expect(uncovered.close).toHaveBeenCalledTimes(1);
	});

	it('returns unknown on HTTP error, network failure, timeout abort, or invalid bitmap', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
		expect(await checkRadarCoverage(amsterdam)).toBe('unknown');

		vi.stubGlobal('fetch', vi.fn(async () => {
			throw new TypeError('Failed to fetch');
		}));
		expect(await checkRadarCoverage(amsterdam)).toBe('unknown');

		vi.stubGlobal('fetch', vi.fn(async () => {
			throw new DOMException('Aborted', 'AbortError');
		}));
		expect(await checkRadarCoverage(amsterdam)).toBe('unknown');

		vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 })));
		const wrongSize = stubCoverageCanvas(0, 256, 256);
		expect(await checkRadarCoverage(amsterdam)).toBe('unknown');
		expect(wrongSize.close).toHaveBeenCalledTimes(1);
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
