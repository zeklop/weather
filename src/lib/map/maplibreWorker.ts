import MapLibreWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs';

// Instantiate inside the worker entry so bundlers preserve MapLibre's worker code.
const scope = self as typeof self & { worker?: unknown };
if (!scope.worker) {
	scope.worker = new MapLibreWorker(scope);
}
