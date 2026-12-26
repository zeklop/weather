import type { Language } from '$lib/i18n/translations';

const DIRECTIONS_RU = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'] as const;
const DIRECTIONS_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const DIRECTION_NAMES_RU = [
	'Северный',
	'Северо-восточный',
	'Восточный',
	'Юго-восточный',
	'Южный',
	'Юго-западный',
	'Западный',
	'Северо-западный'
] as const;
const DIRECTION_NAMES_EN = [
	'North',
	'Northeast',
	'East',
	'Southeast',
	'South',
	'Southwest',
	'West',
	'Northwest'
] as const;
const DIRECTION_SECTORS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
const SECTOR = 360 / 8;

export type WindSector = (typeof DIRECTION_SECTORS)[number];

function normalizeDegrees(degrees: number): number {
	return ((degrees % 360) + 360) % 360;
}

function windSectorIndex(degrees: number): number {
	// Round to the nearest 45° sector, north-centered at 0°/360°.
	return Math.floor((normalizeDegrees(degrees) + SECTOR / 2) / SECTOR) % 8;
}

/**
 * Compass label for wind direction (direction the wind blows FROM), 8 points in EN or RU.
 */
export function formatWindDirection(degrees: number, lang: Language = 'en'): string {
	const idx = windSectorIndex(degrees);
	return lang === 'ru' ? DIRECTIONS_RU[idx] : DIRECTIONS_EN[idx];
}

/**
 * Full localized wind direction name with normalized FROM-degrees (e.g. "Юго-западный, 211°").
 */
export function formatWindDirectionDetail(degrees: number, lang: Language = 'en'): string {
	const idx = windSectorIndex(degrees);
	const name = lang === 'ru' ? DIRECTION_NAMES_RU[idx] : DIRECTION_NAMES_EN[idx];
	const deg = Math.round(normalizeDegrees(degrees)) % 360;
	return `${name}, ${deg}°`;
}

/**
 * 8-point sector key used for styling the wind-direction arrow.
 */
export function windDirectionSector(degrees: number): WindSector {
	return DIRECTION_SECTORS[windSectorIndex(degrees)];
}

// Rotation angle (deg, clockwise) for an up-pointing arrow glyph so it shows
// the direction the wind blows TO: from-direction + 180, normalized.
export function windDirectionAngle(degrees: number): number {
	return (normalizeDegrees(degrees) + 180) % 360;
}
