import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
	fetchRainViewerData,
	getRadarTileUrl,
	formatFrameClock,
	formatRadarFrameLabel,
	formatRadarFrameTime,
	isRadarSupported,
	type RainViewerApiResponse
} from '../rainviewer';
import type { Location } from '../../types';

describe('rainviewer map layer utilities', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
	});

	describe('getRadarTileUrl', () => {
		it('constructs standard RainViewer raster tile URL template (default 512px tiles)', () => {
			const host = 'https://tilecache.rainviewer.com';
			const path = '/v2/radar/1787248200';
			const url = getRadarTileUrl(host, path);
			expect(url).toBe('https://tilecache.rainviewer.com/v2/radar/1787248200/512/{z}/{x}/{y}/2/1_1.png');
		});

		it('supports 512px tile size and color options', () => {
			const host = 'https://tilecache.rainviewer.com';
			const path = '/v2/radar/1787248200';
			const url = getRadarTileUrl(host, path, { size: 512, colorScheme: 4, smooth: false, snow: false });
			expect(url).toBe('https://tilecache.rainviewer.com/v2/radar/1787248200/512/{z}/{x}/{y}/4/0_0.png');
		});
	});

	describe('formatRadarFrameLabel', () => {
		it('formats past timestamps with negative minutes or HH:mm', () => {
			const nowMs = 1787248200 * 1000; // Reference "now"
			const past20m = (1787248200 - 20 * 60) * 1000;

			const labelRu = formatRadarFrameLabel(past20m / 1000, nowMs, 'ru');
			expect(labelRu).toContain('20');

			const labelEn = formatRadarFrameLabel(past20m / 1000, nowMs, 'en');
			expect(labelEn).toContain('20');
		});

		it('formats current/latest timestamp as "Сейчас" / "Now"', () => {
			const nowSec = 1787248200;
			expect(formatRadarFrameLabel(nowSec, nowSec * 1000, 'ru')).toBe('Сейчас');
			expect(formatRadarFrameLabel(nowSec, nowSec * 1000, 'en')).toBe('Now');
		});
	});

	describe('formatRadarFrameTime', () => {
		it('shows city local time prominently and age secondarily without false Now for old frames', () => {
			const nowMs = Date.parse('2026-12-26T11:22:00Z'); // 12:22 in Europe/Amsterdam (CET, UTC+1)
			const twoHoursAgo = Math.floor((nowMs - 122 * 60_000) / 1000); // 10:20 local

			const ru = formatRadarFrameTime(twoHoursAgo, 'Europe/Amsterdam', nowMs, 'ru');
			expect(ru.time).toBe('10:20');
			expect(ru.age).toBe('2 ч 2 мин назад');
			expect(ru.age).not.toBe('Сейчас');
			expect(ru.full).toBe('10:20 · 2 ч 2 мин назад');

			const en = formatRadarFrameTime(twoHoursAgo, 'Europe/Amsterdam', nowMs, 'en');
			expect(en.time).toBe('10:20');
			expect(en.age).toBe('2h 2m ago');
			expect(en.age).not.toBe('Now');
			expect(en.full).toBe('10:20 · 2h 2m ago');
		});

		it('handles exact hours, minutes, now, and future nowcast in RU and EN', () => {
			const nowMs = Date.parse('2026-12-26T12:00:00Z');
			expect(formatRadarFrameTime(nowMs / 1000, 'UTC', nowMs, 'ru').age).toBe('Сейчас');
			expect(formatRadarFrameTime(nowMs / 1000, 'UTC', nowMs, 'en').age).toBe('Now');
			expect(formatRadarFrameTime((nowMs - 120 * 60_000) / 1000, 'UTC', nowMs, 'ru').age).toBe('2 ч назад');
			expect(formatRadarFrameTime((nowMs - 120 * 60_000) / 1000, 'UTC', nowMs, 'en').age).toBe('2h ago');
			expect(formatRadarFrameTime((nowMs - 20 * 60_000) / 1000, 'UTC', nowMs, 'ru').age).toBe('20 мин назад');
			expect(formatRadarFrameTime((nowMs + 30 * 60_000) / 1000, 'UTC', nowMs, 'en').age).toBe('in 30m');
			expect(formatRadarFrameTime((nowMs + 30 * 60_000) / 1000, 'UTC', nowMs, 'ru').age).toBe('через 30 мин');
		});

		it('handles midnight crossing and different city timezones', () => {
			const nowMs = Date.parse('2026-12-26T00:30:00Z'); // 00:30 UTC, 09:30 Tokyo, 19:30 Dec 25 New York
			const oneHourAgo = Math.floor((nowMs - 60 * 60_000) / 1000);

			const utcRu = formatRadarFrameTime(oneHourAgo, 'UTC', nowMs, 'ru');
			expect(utcRu.time).toBe('вчера, 23:30');
			expect(utcRu.age).toBe('1 ч назад');

			const utcEn = formatRadarFrameTime(oneHourAgo, 'UTC', nowMs, 'en');
			expect(utcEn.time).toBe('Yesterday, 23:30');
			expect(utcEn.age).toBe('1h ago');

			const tokyo = formatRadarFrameTime(oneHourAgo, 'Asia/Tokyo', nowMs, 'en');
			expect(tokyo.time).toBe('08:30');
			expect(tokyo.age).toBe('1h ago');

			const ny = formatRadarFrameTime(oneHourAgo, 'America/New_York', nowMs, 'en');
			expect(ny.time).toBe('18:30');
		});

		it('formats HH:MM clocks safely even with invalid timezone fallback', () => {
			const ts = Date.parse('2026-12-26T15:05:00Z') / 1000;
			expect(formatFrameClock(ts, 'Europe/Amsterdam')).toBe('16:05');
			expect(formatFrameClock(ts, 'Asia/Kolkata')).toBe('20:35');
			expect(formatFrameClock(ts, 'Invalid/Zone')).toMatch(/^\d{2}:\d{2}$/);
		});
	});

	describe('fetchRainViewerData', () => {
		it('parses past and nowcast radar frames properly', async () => {
			const mockPayload: RainViewerApiResponse = {
				version: 'v2',
				generated: 1787248200,
				host: 'https://tilecache.rainviewer.com',
				radar: {
					past: [
						{ time: 1787247000, path: '/v2/radar/4909c9cb4b1b' },
						{ time: 1787248200, path: '/v2/radar/82b000db4e29' }
					],
					nowcast: [
						{ time: 1787248800, path: '/v2/radar/nowcast_82b000db4e29' }
					]
				}
			};

			const mockFetch = vi.fn().mockResolvedValue({
				ok: true,
				json: async () => mockPayload
			});

			const result = await fetchRainViewerData(mockFetch as unknown as typeof fetch);
			expect(result.host).toBe('https://tilecache.rainviewer.com');
			expect(result.frames.length).toBe(3);
			expect(result.frames[0]?.isPast).toBe(true);
			expect(result.frames[2]?.isNowcast).toBe(true);
			expect(result.frames[1]?.tileUrl).toContain('82b000db4e29');
		});

		it('handles API errors gracefully and returns empty list', async () => {
			const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'));
			const result = await fetchRainViewerData(mockFetch as unknown as typeof fetch);
			expect(result.frames).toEqual([]);
		});
	});

	describe('isRadarSupported', () => {
		it('returns false for Russia countryCode, country name or Russian timezones', () => {
			const moscow: Location = {
				id: '55.7558,37.6173',
				name: 'Москва',
				countryCode: 'RU',
				country: 'Россия',
				latitude: 55.7558,
				longitude: 37.6173,
				timezone: 'Europe/Moscow'
			};
			expect(isRadarSupported(moscow)).toBe(false);

			const kazanWithoutCountryCode: Location = {
				id: '55.7961,49.1064',
				name: 'Kazan',
				country: 'Russia',
				latitude: 55.7961,
				longitude: 49.1064,
				timezone: 'Europe/Moscow'
			};
			expect(isRadarSupported(kazanWithoutCountryCode)).toBe(false);

			const novosibirskTzOnly: Location = {
				id: '55.0084,82.9357',
				name: 'Новосибирск',
				latitude: 55.0084,
				longitude: 82.9357,
				timezone: 'Asia/Novosibirsk'
			};
			expect(isRadarSupported(novosibirskTzOnly)).toBe(false);
		});

		it('returns false for Belarus locations', () => {
			const minsk: Location = {
				id: '53.9045,27.5615',
				name: 'Минск',
				countryCode: 'BY',
				country: 'Беларусь',
				latitude: 53.9045,
				longitude: 27.5615,
				timezone: 'Europe/Minsk'
			};
			expect(isRadarSupported(minsk)).toBe(false);
		});

		it('returns true for supported countries (e.g. Germany, France, USA, Japan)', () => {
			const berlin: Location = {
				id: '52.5200,13.4050',
				name: 'Berlin',
				countryCode: 'DE',
				country: 'Germany',
				latitude: 52.52,
				longitude: 13.405,
				timezone: 'Europe/Berlin'
			};
			expect(isRadarSupported(berlin)).toBe(true);

			const tokyo: Location = {
				id: '35.6762,139.6503',
				name: 'Tokyo',
				countryCode: 'JP',
				country: 'Japan',
				latitude: 35.6762,
				longitude: 139.6503,
				timezone: 'Asia/Tokyo'
			};
			expect(isRadarSupported(tokyo)).toBe(true);
		});

		it('returns false for null or undefined location', () => {
			expect(isRadarSupported(null)).toBe(false);
			expect(isRadarSupported(undefined)).toBe(false);
		});
	});
});
