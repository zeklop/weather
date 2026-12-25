import { describe, it, expect, vi } from 'vitest';
import { createBasemapStyle, updateRadarLayer, RADAR_SOURCE_ID } from '../weatherLayer';

describe('weatherLayer style configurations', () => {
	it.each(['light', 'dark'] as const)('uses public OSM tiles and attribution in %s mode', theme => {
		const style = createBasemapStyle(theme);
		expect(style.version).toBe(8);
		expect(style.sources.basemap?.tiles).toEqual(['https://tile.openstreetmap.org/{z}/{x}/{y}.png']);
		expect(style.sources.basemap?.attribution).toContain('openstreetmap.org/copyright');
		expect(style.layers[0]?.paint?.['raster-brightness-max']).toBe(theme === 'dark' ? 0.08 : undefined);
	});

	it('overzooms the global forecast grid and credits ECCC', () => {
		const map = {
			getSource: vi.fn(), getLayer: vi.fn(), addSource: vi.fn(),
			addLayer: vi.fn(), removeSource: vi.fn(), removeLayer: vi.fn()
		};
		updateRadarLayer(map, 'forecast', 0.75, true, true);
		expect(map.addSource).toHaveBeenCalledWith(RADAR_SOURCE_ID, expect.objectContaining({
			tiles: ['forecast'], maxzoom: 4, attribution: expect.stringContaining('ECCC')
		}));
	});
});

it('updates an existing radar source without rebuilding the layer', () => {
	const source = { tiles: ['previous'], setTiles: vi.fn() };
	const map = {
		getSource: () => source, getLayer: () => ({}), setLayoutProperty: vi.fn(),
		addSource: vi.fn(), removeSource: vi.fn(), addLayer: vi.fn(), removeLayer: vi.fn()
	};
	updateRadarLayer(map, 'next');
	expect(source.setTiles).toHaveBeenCalledWith(['next']);
	expect(map.removeLayer).not.toHaveBeenCalled();
	expect(map.addSource).not.toHaveBeenCalled();
});
