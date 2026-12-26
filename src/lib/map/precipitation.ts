import type { Location } from '../types';
import { isRadarSupported, RADAR_MAX_ZOOM, type RadarFrame } from './rainviewer';

export type PrecipitationFrame = Pick<RadarFrame, 'time' | 'tileUrl' | 'isPast' | 'isNowcast'>;

const HOUR = 3600;
const GDPS_URL = 'https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap' +
	'&LAYERS=GDPS_15km_Precip-Accum1h&STYLES=RDPA-WXO&FORMAT=image/png&TRANSPARENT=TRUE' +
	'&WIDTH=512&HEIGHT=512&CRS=EPSG:3857&BBOX={bbox-epsg-3857}';

// GDPS timestamps mark the end of each hourly accumulation, in UTC.
export function forecastFrames(nowMs: number): PrecipitationFrame[] {
	const start = Math.floor(nowMs / (HOUR * 1000)) * HOUR;
	return Array.from({ length: 6 }, (_, index) => {
		const time = start + (index + 1) * HOUR;
		const iso = new Date(time * 1000).toISOString().replace('.000Z', 'Z');
		return { time, tileUrl: GDPS_URL + '&TIME=' + iso, isPast: false, isNowcast: false };
	});
}

export function forecastInterval(end: number, timeZone: string): string {
	const clock = new Intl.DateTimeFormat('en-GB', {
		timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
	});
	return clock.format((end - HOUR) * 1000) + '–' + clock.format(end * 1000);
}

// Request only the same XYZ tile as the radar, without sending precise coordinates.
export function coverageTile({ latitude, longitude }: Location) {
	const n = 2 ** RADAR_MAX_ZOOM;
	const lat = Math.max(-85.051128, Math.min(85.051128, latitude));
	const x = ((longitude + 180) / 360 * n) % n;
	const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
	return {
		url: `https://tilecache.rainviewer.com/v2/coverage/0/512/${RADAR_MAX_ZOOM}/${Math.floor(x)}/${Math.floor(y)}/0/0_0.png`,
		x: Math.floor((x % 1) * 512),
		y: Math.floor((y % 1) * 512)
	};
}

export type RadarCoverage = 'covered' | 'uncovered' | 'unknown';

export async function checkRadarCoverage(city: Location): Promise<RadarCoverage> {
	if (!isRadarSupported(city)) return 'uncovered';
	const { url, x, y } = coverageTile(city);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 3500);
	try {
		const response = await fetch(url, { signal: controller.signal });
		if (!response.ok) return 'unknown';
		const bitmap = await createImageBitmap(await response.blob());
		try {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 1;
			const ctx = canvas.getContext('2d');
			if (!ctx || bitmap.width !== 512 || bitmap.height !== 512) return 'unknown';
			ctx.drawImage(bitmap, x, y, 1, 1, 0, 0, 1, 1);
			// RainViewer's coverage mask is transparent where radar is available.
			return ctx.getImageData(0, 0, 1, 1).data[3] === 0 ? 'covered' : 'uncovered';
		} finally {
			bitmap.close();
		}
	} catch {
		return 'unknown';
	} finally {
		clearTimeout(timer);
	}
}

export async function hasRadarCoverage(city: Location): Promise<boolean> {
	return (await checkRadarCoverage(city)) === 'covered';
}
