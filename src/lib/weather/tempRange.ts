export type RangeBarGeometry = {
	leftPct: number;
	rightPct: number;
	widthPct: number;
	singlePoint: boolean;
};

type ColorStop = {
	tempC: number;
	rgb: [number, number, number];
};

// Absolute Celsius anchors so freezing weeks stay cool and hot weeks stay warm.
const TEMP_COLOR_STOPS: readonly ColorStop[] = [
	{ tempC: -10, rgb: [59, 130, 246] }, // deep blue
	{ tempC: 0, rgb: [56, 189, 248] },   // cyan-blue
	{ tempC: 10, rgb: [76, 201, 176] },  // cool teal
	{ tempC: 20, rgb: [245, 196, 81] },  // warm gold
	{ tempC: 30, rgb: [249, 115, 22] },  // orange
	{ tempC: 40, rgb: [239, 68, 68] }    // hot red
];

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function toHex(rgb: [number, number, number]): string {
	return (
		'#' +
		rgb
			.map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, '0'))
			.join('')
	);
}

/**
 * Maps an absolute temperature in °C to a consistent RGB hex color.
 */
export function getTempColor(tempC: number): string {
	if (tempC <= TEMP_COLOR_STOPS[0]!.tempC) return toHex(TEMP_COLOR_STOPS[0]!.rgb);
	const last = TEMP_COLOR_STOPS[TEMP_COLOR_STOPS.length - 1]!;
	if (tempC >= last.tempC) return toHex(last.rgb);

	for (let i = 0; i < TEMP_COLOR_STOPS.length - 1; i++) {
		const a = TEMP_COLOR_STOPS[i]!;
		const b = TEMP_COLOR_STOPS[i + 1]!;
		if (tempC >= a.tempC && tempC <= b.tempC) {
			const ratio = (tempC - a.tempC) / (b.tempC - a.tempC);
			return toHex([
				a.rgb[0] + (b.rgb[0] - a.rgb[0]) * ratio,
				a.rgb[1] + (b.rgb[1] - a.rgb[1]) * ratio,
				a.rgb[2] + (b.rgb[2] - a.rgb[2]) * ratio
			]);
		}
	}

	return toHex(last.rgb);
}

/**
 * Computes geometry of a single day's bar along the shared weekly track.
 * Preserves linear proportions in both °C and °F.
 */
export function getRangeBarGeometry(
	min: number,
	max: number,
	coldest: number,
	hottest: number
): RangeBarGeometry {
	const span = hottest - coldest;
	if (!Number.isFinite(span) || span <= 0) {
		return {
			leftPct: 0,
			rightPct: 0,
			widthPct: 100,
			singlePoint: true
		};
	}

	const lo = Math.min(min, max);
	const hi = Math.max(min, max);
	const leftPct = clamp(((lo - coldest) / span) * 100, 0, 100);
	const rightPct = clamp(((hottest - hi) / span) * 100, 0, 100);
	const widthPct = Math.max(0, 100 - leftPct - rightPct);

	return {
		leftPct,
		rightPct,
		widthPct,
		singlePoint: hi === lo
	};
}

/**
 * Builds a CSS gradient spanning the entire weekly track [coldest, hottest].
 * Apply on a full-width element clipped by inset(0 rightPct% 0 leftPct%) so
 * identical temperatures always render with the identical color in every row.
 */
export function buildRangeGradient(coldest: number, hottest: number): string {
	if (!Number.isFinite(coldest) || !Number.isFinite(hottest) || hottest <= coldest) {
		return getTempColor(Number.isFinite(coldest) ? coldest : 15);
	}

	const span = hottest - coldest;
	const stops: Array<{ pct: number; color: string }> = [
		{ pct: 0, color: getTempColor(coldest) }
	];

	for (const stop of TEMP_COLOR_STOPS) {
		if (stop.tempC > coldest && stop.tempC < hottest) {
			stops.push({
				pct: ((stop.tempC - coldest) / span) * 100,
				color: toHex(stop.rgb)
			});
		}
	}

	stops.push({ pct: 100, color: getTempColor(hottest) });

	return `linear-gradient(90deg, ${stops
		.map((s) => `${s.color} ${Number(s.pct.toFixed(2))}%`)
		.join(', ')})`;
}
