import type { HourForecast } from '$lib/types';
import { wallEpoch, wallMinutesBetween } from './now';
import { STANDARD_PRESSURE_HPA } from './units';

export type PressureTrend = 'rising' | 'falling' | 'steady';

export type PressurePoint = {
	time: string;
	pressureHpa: number;
	x: number;
	y: number;
	epochMs: number;
};

export type PressureChartOptions = {
	width?: number;
	height?: number;
	padding?: { top: number; right: number; bottom: number; left: number };
};

export type PressureSummary = {
	currentHpa: number;
	reference6hTime: string | null;
	delta6hHpa: number | null;
	trend: PressureTrend | null;
	hasHistory: boolean;
	points: PressurePoint[];
	segments: string[];
	nowX: number;
	nowY: number;
	standardY: number;
	minHpa: number;
	maxHpa: number;
	windowStartIso: string;
	windowMidIso: string;
	windowEndIso: string;
};

const WINDOW_HOURS = 24;
const WINDOW_MINUTES = WINDOW_HOURS * 60;
const SIX_HOURS_MINUTES = 6 * 60;
// Match the nearest hourly reading within ±30 min of 6h ago so a missing hour
// (e.g. 07:00 absent at 13:15, or 08:00 absent at 13:45) never falls back to 5h15m or 6h45m.
const SIX_HOUR_TOLERANCE_MINUTES = 30;
// Split SVG line paths when consecutive observations are more than 90 min apart.
const MAX_SEGMENT_GAP_MINUTES = 90;
// Standard barometric tendency deadband (~0.75 mmHg / ~0.03 inHg).
export const PRESSURE_TREND_THRESHOLD_HPA = 1.0;

function epochToIso(epochMs: number): string {
	return new Date(epochMs).toISOString().slice(0, 16);
}

export function classifyPressureTrend(deltaHpa: number | null): PressureTrend | null {
	if (deltaHpa === null || !Number.isFinite(deltaHpa)) return null;
	if (deltaHpa >= PRESSURE_TREND_THRESHOLD_HPA) return 'rising';
	if (deltaHpa <= -PRESSURE_TREND_THRESHOLD_HPA) return 'falling';
	return 'steady';
}

export function buildPressureSummary(
	current: { time: string; pressureHpa: number },
	hourly: HourForecast[],
	options: PressureChartOptions = {}
): PressureSummary {
	const width = options.width ?? 360;
	const height = options.height ?? 132;
	const padding = options.padding ?? { top: 18, right: 14, bottom: 24, left: 14 };
	const plotW = Math.max(1, width - padding.left - padding.right);
	const plotH = Math.max(1, height - padding.top - padding.bottom);

	const nowMs = wallEpoch(current.time);
	const windowStartMs = nowMs - WINDOW_MINUTES * 60_000;
	const windowMidMs = nowMs - (WINDOW_MINUTES / 2) * 60_000;

	// Collect valid hourly readings within the trailing 24h wall-time window.
	const byTime = new Map<string, { time: string; pressureHpa: number; epochMs: number }>();
	for (const h of hourly) {
		if (typeof h.pressureHpa !== 'number' || !Number.isFinite(h.pressureHpa)) continue;
		const ms = wallEpoch(h.time);
		if (!Number.isFinite(ms)) continue;
		if (ms < windowStartMs || ms > nowMs) continue;
		byTime.set(h.time, { time: h.time, pressureHpa: h.pressureHpa, epochMs: ms });
	}

	// Find the real reading closest to 6 hours before current.time (by wall-time, not index).
	let bestRef: { time: string; pressureHpa: number; diff: number } | null = null;
	for (const sample of byTime.values()) {
		const ageMin = wallMinutesBetween(sample.time, current.time);
		const diff = Math.abs(ageMin - SIX_HOURS_MINUTES);
		if (diff <= SIX_HOUR_TOLERANCE_MINUTES) {
			if (bestRef === null || diff < bestRef.diff) {
				bestRef = { time: sample.time, pressureHpa: sample.pressureHpa, diff };
			}
		}
	}

	const delta6hHpa = bestRef !== null ? current.pressureHpa - bestRef.pressureHpa : null;
	const trend = classifyPressureTrend(delta6hHpa);

	// Build sorted series ending with the current reading.
	const rawSeries = [...byTime.values()].sort((a, b) => a.epochMs - b.epochMs);
	const lastSample = rawSeries[rawSeries.length - 1];
	if (!lastSample || lastSample.epochMs < nowMs) {
		rawSeries.push({ time: current.time, pressureHpa: current.pressureHpa, epochMs: nowMs });
	} else if (lastSample.epochMs === nowMs) {
		rawSeries[rawSeries.length - 1] = {
			time: current.time,
			pressureHpa: current.pressureHpa,
			epochMs: nowMs
		};
	}

	const hasHistory = rawSeries.length >= 2;

	// Scale always includes the 760 mmHg standard reference line.
	const values = rawSeries.map((s) => s.pressureHpa);
	values.push(STANDARD_PRESSURE_HPA);
	const dataMin = Math.min(...values);
	const dataMax = Math.max(...values);
	const rawSpan = dataMax - dataMin;
	const minSpan = 6; // hPa padding keeps flat lines centered and readable
	const pad = rawSpan < minSpan ? (minSpan - rawSpan) / 2 : rawSpan * 0.14;
	const minHpa = dataMin - pad;
	const maxHpa = dataMax + pad;
	const span = Math.max(0.001, maxHpa - minHpa);

	const toX = (epochMs: number) =>
		padding.left + ((epochMs - windowStartMs) / (WINDOW_MINUTES * 60_000)) * plotW;
	const toY = (hpa: number) => padding.top + (1 - (hpa - minHpa) / span) * plotH;

	const points: PressurePoint[] = rawSeries.map((s) => ({
		time: s.time,
		pressureHpa: s.pressureHpa,
		x: toX(s.epochMs),
		y: toY(s.pressureHpa),
		epochMs: s.epochMs
	}));

	const segments: string[] = [];
	if (hasHistory) {
		let currentSeg: string[] = [];
		for (let i = 0; i < points.length; i++) {
			const pt = points[i];
			const prev = points[i - 1];
			if (prev && (pt.epochMs - prev.epochMs) / 60_000 > MAX_SEGMENT_GAP_MINUTES) {
				if (currentSeg.length >= 2) segments.push(currentSeg.join(' '));
				currentSeg = [];
			}
			currentSeg.push(`${currentSeg.length === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
		}
		if (currentSeg.length >= 2) segments.push(currentSeg.join(' '));
	}

	return {
		currentHpa: current.pressureHpa,
		reference6hTime: bestRef?.time ?? null,
		delta6hHpa,
		trend,
		hasHistory,
		points,
		segments,
		nowX: toX(nowMs),
		nowY: toY(current.pressureHpa),
		standardY: toY(STANDARD_PRESSURE_HPA),
		minHpa,
		maxHpa,
		windowStartIso: epochToIso(windowStartMs),
		windowMidIso: epochToIso(windowMidMs),
		windowEndIso: current.time
	};
}
