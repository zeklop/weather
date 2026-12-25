import type { BasemapTheme } from './types';
import { RADAR_MAX_ZOOM } from './rainviewer';

export const OSM_TILES = [
	'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
];

export interface MaplibreStyleSpec {
	version: 8;
	sources: Record<string, {
		type: 'raster';
		tiles: string[];
		tileSize: number;
		attribution?: string;
		minzoom?: number;
		maxzoom?: number;
	}>;
	layers: Array<{
		id: string;
		type: 'raster';
		source: string;
		minzoom?: number;
		maxzoom?: number;
		paint?: Record<string, number | string>;
		layout?: Record<string, string>;
	}>;
}

/**
 * Creates a MapLibre raster style specification for the requested theme.
 */
export function createBasemapStyle(theme: BasemapTheme): MaplibreStyleSpec {
	return {
		version: 8,
		sources: {
			basemap: {
				type: 'raster',
				tiles: OSM_TILES,
				tileSize: 256,
				attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
				minzoom: 0,
				maxzoom: 19
			}
		},
		layers: [
			{
				id: 'basemap-layer',
				type: 'raster',
				source: 'basemap',
				// Apply the night palette only to the base, preserving precipitation colors.
				paint: theme === 'dark' ? {
					'raster-brightness-min': 0.96,
					'raster-brightness-max': 0.08,
					'raster-hue-rotate': 180,
					'raster-saturation': -0.5
				} : { 'raster-saturation': -0.45 },
				minzoom: 0,
				maxzoom: 19
			}
		]
	};
}

export const RADAR_SOURCE_ID = 'rainviewer-radar-source';
export const RADAR_LAYER_ID = 'rainviewer-radar-layer';

/**
 * Adds or updates the active precipitation layer on a MapLibre map.
 */
export function updateRadarLayer(
	map: {
		getSource: (id: string) => any;
		addSource: (id: string, source: any) => void;
		getLayer: (id: string) => any;
		addLayer: (layer: any) => void;
		setLayoutProperty?: (layerId: string, name: string, value: any) => void;
		setPaintProperty?: (layerId: string, name: string, value: any) => void;
		removeLayer: (id: string) => void;
		removeSource: (id: string) => void;
	},
	tileUrl: string,
	opacity = 0.75,
	visible = true,
	forecast = false
): void {
	if (!map) return;

	const source = map.getSource(RADAR_SOURCE_ID);
	if (source?.setTiles && map.getLayer(RADAR_LAYER_ID) && map.setLayoutProperty) {
		map.setLayoutProperty(RADAR_LAYER_ID, 'visibility', visible ? 'visible' : 'none');
		map.setPaintProperty?.(RADAR_LAYER_ID, 'raster-opacity', opacity);
		if (visible && source.tiles?.[0] !== tileUrl) source.setTiles([tileUrl]);
		return;
	}
	// Recreate the pair if the style was partially replaced.
	if (map.getLayer(RADAR_LAYER_ID)) {
		map.removeLayer(RADAR_LAYER_ID);
	}
	if (map.getSource(RADAR_SOURCE_ID)) {
		map.removeSource(RADAR_SOURCE_ID);
	}

	map.addSource(RADAR_SOURCE_ID, {
		type: 'raster',
		tiles: [tileUrl],
		// A z4 tile already samples the 15 km forecast grid at <5 km/pixel.
		attribution: forecast
			? '<a href="https://eccc-msc.github.io/open-data/en/msc-data/nwp_gdps/readme_gdps-geomet/" target="_blank" rel="noopener">ECCC</a>'
			: '<a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>',
		tileSize: 512,
		minzoom: 0,
		maxzoom: forecast ? 4 : RADAR_MAX_ZOOM
	});

	map.addLayer({
		id: RADAR_LAYER_ID,
		type: 'raster',
		source: RADAR_SOURCE_ID,
		layout: {
			visibility: visible ? 'visible' : 'none'
		},
		paint: {
			'raster-opacity': opacity,
			'raster-fade-duration': 150
		}
	});
}
