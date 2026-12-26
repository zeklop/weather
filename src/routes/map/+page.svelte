<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { getLocationStore } from '$lib/stores/location.svelte';
	import { isUnnamedLocation } from '$lib/stores/favorites.svelte';
	import { t } from '$lib/i18n';
	import { createBasemapStyle, updateRadarLayer, RADAR_LAYER_ID, RADAR_SOURCE_ID, OSM_TILES } from '$lib/map/weatherLayer';
	import { fetchRainViewerData, formatFrameClock, formatRadarFrameTime } from '$lib/map/rainviewer';
	import { checkRadarCoverage, forecastFrames, forecastInterval, type PrecipitationFrame, type RadarCoverage } from '$lib/map/precipitation';
	import { nextPlayFrameIndex, shouldConfirmFrameLoad } from '$lib/map/frameState';
	import maplibreWorkerUrl from '$lib/map/maplibreWorker?worker&url';
	import 'maplibre-gl/dist/maplibre-gl.css';

	const BASEMAP_TIMEOUT_MS = 10_000;
	const FRAME_TIMEOUT_MS = 8_000;
	const FRAME_STEP_MS = 650;

	const settings = getSettingsStore();
	const location = getLocationStore();
	const lang = $derived(settings.language);
	const displayName = $derived(
		isUnnamedLocation(location.current) ? t('header.myLocation', lang) : location.current.name
	);

	let mapContainer: HTMLDivElement | null = $state(null);
	let mapInstance: any = $state(null);
	let markerInstance: any = $state(null);

	let frames = $state<PrecipitationFrame[]>([]);
	let activeFrameIndex = $state(0);
	let displayedFrameIndex = $state(0);
	let isPlaying = $state(false);
	let layerType = $state<'precipitation' | 'standard'>('precipitation');

	let isMapLoading = $state(true);
	let initError = $state(false);
	let loadingFrames = $state(true);
	let overlayError = $state(false);
	let baseLoading = $state(false);
	let baseError = $state(false);
	let frameLoading = $state(false);
	let frameTimedOut = $state(false);
	// Sample thresholds from the GeoMet RDPA-WXO hourly precipitation legend (mm).
	const scale = [
		[0.1, '#97cafd'], [0.5, '#0097fd'], [1, '#002dfd'], [2.5, '#00fd65'],
		[5, '#00ca00'], [15, '#fdfd32'], [25, '#fd9700'], [50, '#fd0000']
	] as const;
	let forecast = $state(false);
	let coverageState = $state<RadarCoverage>('unknown');
	let checkingCoverage = $state(false);
	let autoZoomedForForecast = false;
	const cityZoom = $derived(forecast ? 5 : 8);
	const layerName = $derived(t(forecast ? 'map.precipForecast' : 'map.radar', lang));

	let playTimer: ReturnType<typeof setTimeout> | null = null;
	let frameTimer: ReturnType<typeof setTimeout> | null = null;
	let basemapTimer: ReturnType<typeof setTimeout> | null = null;
	let destroyed = false;
	let cityToken = 0;
	let lastCityId = $state('');
	let now = $state(Date.now());
	let lastRequest = 0;
	let ready = $state(false);
	let styleReady = false;
	let loadedTileUrl = '';
	let appliedTileUrl = '';
	let pendingTileUrl = '';
	let pendingContentSeen = false;

	function formatFrame(frame: PrecipitationFrame | null) {
		if (!frame) return { time: '', age: '', full: '' };
		if (forecast) {
			const interval = forecastInterval(frame.time, location.current.timezone);
			return { time: interval, age: '', full: interval };
		}
		return formatRadarFrameTime(frame.time, location.current.timezone, now, lang);
	}

	const activeFrame = $derived<PrecipitationFrame | null>(
		frames.length > 0 && frames[activeFrameIndex] ? frames[activeFrameIndex]! : null
	);

	const displayedFrame = $derived<PrecipitationFrame | null>(
		frames.length > 0 && frames[displayedFrameIndex] ? frames[displayedFrameIndex]! : activeFrame
	);

	const displayedTime = $derived(formatFrame(displayedFrame));
	const targetTime = $derived(formatFrame(activeFrame));

	const isFrameTransition = $derived(
		frameLoading && activeFrameIndex !== displayedFrameIndex && Boolean(targetTime.time)
	);

	const loadingStatusLabel = $derived(
		isFrameTransition
			? t('map.loadingTarget', lang).replace('{time}', targetTime.time)
			: t('map.loadingFrame', lang)
	);

	const timelineEdgeLabels = $derived.by(() => {
		if (frames.length === 0) return { start: '', mid: '', end: '' };
		const tz = location.current.timezone;
		const first = frames[0]!;
		const last = frames[frames.length - 1]!;
		const mid = frames[Math.floor((frames.length - 1) / 2)]!;
		const startSec = forecast ? first.time - 3600 : first.time;
		const midSec = forecast ? mid.time - 3600 : mid.time;
		return {
			start: formatFrameClock(startSec, tz),
			mid: frames.length > 2 ? formatFrameClock(midSec, tz) : '',
			end: formatFrameClock(last.time, tz)
		};
	});

	function clearPlayTimer() {
		if (playTimer) {
			clearTimeout(playTimer);
			playTimer = null;
		}
	}

	function clearFrameTimer() {
		if (frameTimer) {
			clearTimeout(frameTimer);
			frameTimer = null;
		}
	}

	function clearBasemapTimer() {
		if (basemapTimer) {
			clearTimeout(basemapTimer);
			basemapTimer = null;
		}
	}

	function startBasemapTimer() {
		clearBasemapTimer();
		baseLoading = true;
		basemapTimer = setTimeout(() => {
			if (destroyed || !baseLoading) return;
			baseLoading = false;
			baseError = true;
		}, BASEMAP_TIMEOUT_MS);
	}

	function scheduleNextPlayTick() {
		clearPlayTimer();
		if (!isPlaying || destroyed || document.hidden || frames.length <= 1) return;
		playTimer = setTimeout(() => {
			if (!isPlaying || destroyed || document.hidden || frames.length <= 1) return;
			const nextIndex = (activeFrameIndex + 1) % frames.length;
			requestFrame(nextIndex);
		}, FRAME_STEP_MS);
	}

	function isPendingSourceLoaded(): boolean {
		if (!mapInstance) return false;
		const src = mapInstance.getSource?.(RADAR_SOURCE_ID);
		return shouldConfirmFrameLoad({
			styleReady,
			pendingTileUrl,
			appliedTileUrl,
			sourceTileUrl: src?.tiles?.[0],
			contentSeen: pendingContentSeen,
			isSourceLoaded: Boolean(mapInstance.isSourceLoaded?.(RADAR_SOURCE_ID)),
			tilesLoaded: Boolean(mapInstance.areTilesLoaded?.())
		});
	}

	function hideOverlayLayer() {
		if (mapInstance?.getLayer?.(RADAR_LAYER_ID)) {
			mapInstance.setLayoutProperty(RADAR_LAYER_ID, 'visibility', 'none');
		}
	}

	function resetOverlaySource() {
		if (!mapInstance) return;
		if (mapInstance.getLayer?.(RADAR_LAYER_ID)) {
			mapInstance.removeLayer(RADAR_LAYER_ID);
		}
		if (mapInstance.getSource?.(RADAR_SOURCE_ID)) {
			mapInstance.removeSource(RADAR_SOURCE_ID);
		}
		appliedTileUrl = '';
		pendingContentSeen = false;
	}

	function revertToDisplayedFrame(resetIndex: boolean) {
		clearFrameTimer();
		pendingTileUrl = '';
		pendingContentSeen = false;
		frameLoading = false;
		if (resetIndex) {
			activeFrameIndex = displayedFrameIndex;
		}
		if (!mapInstance || !styleReady) {
			appliedTileUrl = '';
			return;
		}
		if (loadedTileUrl && frames[displayedFrameIndex]) {
			try {
				// Recreate the source on cancel/timeout so any late in-flight tile fetch
				// from the cancelled frame cannot overwrite the reverted frame's texture.
				resetOverlaySource();
				updateRadarLayer(
					mapInstance,
					loadedTileUrl,
					0.75,
					layerType === 'precipitation',
					forecast
				);
				appliedTileUrl = loadedTileUrl;
			} catch {
				hideOverlayLayer();
				appliedTileUrl = '';
			}
		} else {
			hideOverlayLayer();
			appliedTileUrl = '';
		}
	}

	function finishPendingFrame() {
		if (!isPendingSourceLoaded()) return;
		clearFrameTimer();
		const finishedUrl = pendingTileUrl;
		pendingTileUrl = '';
		pendingContentSeen = false;
		frameLoading = false;
		frameTimedOut = false;
		if (finishedUrl) {
			loadedTileUrl = finishedUrl;
		}
		displayedFrameIndex = activeFrameIndex;
		if (isPlaying && !overlayError && !destroyed && !document.hidden) {
			scheduleNextPlayTick();
		}
	}

	function updateOverlay(): boolean {
		if (!mapInstance || frames.length === 0 || !frames[activeFrameIndex]) return false;
		const frame = frames[activeFrameIndex]!;
		if (overlayError) return false;
		if (!styleReady && !mapInstance.isStyleLoaded?.()) {
			return false;
		}
		try {
			updateRadarLayer(mapInstance, frame.tileUrl, 0.75, layerType === 'precipitation', forecast);
			appliedTileUrl = frame.tileUrl;
			pendingContentSeen = false;
			return true;
		} catch {
			failOverlay();
			return false;
		}
	}

	function requestFrame(index: number) {
		if (frames.length === 0) return;
		const clamped = Math.max(0, Math.min(frames.length - 1, index));
		activeFrameIndex = clamped;
		frameTimedOut = false;
		clearFrameTimer();
		clearPlayTimer();

		const frame = frames[clamped]!;
		if (layerType !== 'precipitation' || overlayError || !mapInstance) return;

		if (frame.tileUrl === loadedTileUrl && !pendingTileUrl && appliedTileUrl === loadedTileUrl) {
			frameLoading = false;
			displayedFrameIndex = clamped;
			if (isPlaying) scheduleNextPlayTick();
			return;
		}

		pendingTileUrl = frame.tileUrl;
		pendingContentSeen = false;
		frameLoading = true;
		const applied = updateOverlay();
		if (!applied) {
			// If overlay failed permanently (overlayError set), stop here.
			// If style is still loading, style.load will apply pendingTileUrl once ready.
			if (overlayError) return;
		}

		frameTimer = setTimeout(() => {
			if (destroyed || !frameLoading) return;
			isPlaying = false;
			clearPlayTimer();
			frameTimedOut = true;
			revertToDisplayedFrame(false);
		}, FRAME_TIMEOUT_MS);
	}

	function failOverlay() {
		isPlaying = false;
		clearPlayTimer();
		clearFrameTimer();
		pendingTileUrl = '';
		appliedTileUrl = '';
		frameLoading = false;
		frameTimedOut = false;
		overlayError = true;
		hideOverlayLayer();
	}

	function retryBasemap() {
		if (!mapInstance) {
			void initMap();
			return;
		}
		baseError = false;
		startBasemapTimer();
		const src = mapInstance.getSource('basemap');
		if (src?.setTiles) {
			src.setTiles(OSM_TILES);
		}
	}

	function retry() {
		if (initError || !ready) {
			void initMap();
		} else if (coverageState === 'unknown') {
			void loadPrecipitationForCity(location.current);
		} else if (frameTimedOut && activeFrame) {
			frameTimedOut = false;
			pendingTileUrl = '';
			resetOverlaySource();
			requestFrame(activeFrameIndex);
		} else if (activeFrame && mapInstance?.getSource(RADAR_SOURCE_ID)) {
			overlayError = false;
			frameTimedOut = false;
			loadedTileUrl = '';
			pendingTileUrl = '';
			// Recreate the source so MapLibre emits a fresh `content` reload event and
			// refetches every tile even when source.tiles[0] already matches activeFrame.tileUrl.
			resetOverlaySource();
			requestFrame(activeFrameIndex);
		} else {
			void loadPrecipitationForCity(location.current);
		}
	}

	function togglePlay() {
		if (isPlaying) {
			pause();
		} else {
			play();
		}
	}

	function play() {
		if (frames.length <= 1 || overlayError || layerType !== 'precipitation') return;
		const wasTimedOut = frameTimedOut;
		isPlaying = true;
		frameTimedOut = false;
		if (frameLoading) return;
		const nextIndex = nextPlayFrameIndex({
			frameCount: frames.length,
			activeFrameIndex,
			frameTimedOut: wasTimedOut
		});
		requestFrame(nextIndex);
	}

	function pause() {
		isPlaying = false;
		clearPlayTimer();
		if (frameLoading || pendingTileUrl) {
			revertToDisplayedFrame(true);
		}
	}

	function selectFrame(index: number) {
		pause();
		requestFrame(index);
	}

	function nextFrame() {
		pause();
		if (frames.length === 0) return;
		requestFrame((activeFrameIndex + 1) % frames.length);
	}

	function prevFrame() {
		pause();
		if (frames.length === 0) return;
		requestFrame((activeFrameIndex - 1 + frames.length) % frames.length);
	}

	function toggleLayer() {
		pause();
		frameTimedOut = false;
		layerType = layerType === 'precipitation' ? 'standard' : 'precipitation';
		if (layerType === 'precipitation' && !overlayError && Date.now() - lastRequest >= 60_000) {
			void loadPrecipitationForCity(location.current);
			return;
		}
		updateOverlay();
	}

	function zoomIn() {
		mapInstance?.zoomIn({ duration: 250 });
	}

	function zoomOut() {
		mapInstance?.zoomOut({ duration: 250 });
	}

	function recenter() {
		if (!mapInstance || !location.current) return;
		mapInstance.flyTo({
			center: [location.current.longitude, location.current.latitude],
			zoom: cityZoom,
			duration: 400
		});
	}

	function recheckRadar() {
		if (checkingCoverage) return;
		void loadPrecipitationForCity(location.current);
	}

	async function loadPrecipitationForCity(city: typeof location.current) {
		if (!ready || destroyed) return;
		const token = ++cityToken;
		loadingFrames = true;
		checkingCoverage = true;
		overlayError = false;
		frameTimedOut = false;
		try {
			const coverage = await checkRadarCoverage(city);
			if (destroyed || token !== cityToken) return;
			coverageState = coverage;
			const nextForecast = coverage !== 'covered';
			if (nextForecast !== forecast) {
				forecast = nextForecast;
				hideOverlayLayer();
				frames = [];
				activeFrameIndex = 0;
				displayedFrameIndex = 0;
				loadedTileUrl = '';
				appliedTileUrl = '';
				pendingTileUrl = '';
				clearFrameTimer();
				frameLoading = false;
				if (mapInstance) {
					if (nextForecast && coverage === 'uncovered') {
						mapInstance.setZoom(cityZoom);
						autoZoomedForForecast = true;
					} else if (!nextForecast && autoZoomedForForecast) {
						mapInstance.setZoom(cityZoom);
						autoZoomedForForecast = false;
					}
				}
			}
			await loadFrames(token);
		} catch {
			if (!destroyed && token === cityToken) failOverlay();
		} finally {
			if (!destroyed && token === cityToken) {
				checkingCoverage = false;
				loadingFrames = false;
			}
		}
	}

	async function loadFrames(token: number = cityToken) {
		if (!ready || destroyed) return;
		lastRequest = Date.now();
		loadingFrames = true;
		overlayError = false;
		try {
			const next = forecast ? forecastFrames(lastRequest) : (await fetchRainViewerData()).frames;
			if (destroyed || token !== cityToken) return;
			if (!next.length) {
				frames = [];
				failOverlay();
				return;
			}
			const selected = activeFrame?.time;
			const followLatest = !forecast && activeFrameIndex === frames.findLastIndex(f => f.isPast);
			const previous = next.findIndex(f => f.time === selected);
			const initial = forecast ? 0 : next.findLastIndex(f => f.isPast);
			const nextIndex = !followLatest && previous >= 0
				? previous : (initial >= 0 ? initial : next.length - 1);
			frames = next;
			activeFrameIndex = nextIndex;
			if (displayedFrameIndex >= next.length) displayedFrameIndex = nextIndex;
			if (!loadedTileUrl) displayedFrameIndex = nextIndex;
			if (layerType === 'precipitation') {
				requestFrame(nextIndex);
			}
		} catch {
			if (!destroyed && token === cityToken) failOverlay();
		} finally {
			if (!destroyed && token === cityToken) loadingFrames = false;
		}
	}

	function switchCity(city: typeof location.current) {
		isPlaying = false;
		clearPlayTimer();
		clearFrameTimer();
		hideOverlayLayer();
		pendingTileUrl = '';
		appliedTileUrl = '';
		loadedTileUrl = '';
		frameLoading = false;
		frameTimedOut = false;
		overlayError = false;
		frames = [];
		activeFrameIndex = 0;
		displayedFrameIndex = 0;
		lastCityId = city.id;
		coverageState = 'unknown';
		autoZoomedForForecast = forecast;
		if (markerInstance) {
			markerInstance.setLngLat([city.longitude, city.latitude]);
		}
		if (mapInstance) {
			mapInstance.flyTo({
				center: [city.longitude, city.latitude],
				zoom: cityZoom,
				duration: 400
			});
		}
		void loadPrecipitationForCity(city);
	}

	$effect(() => {
		const city = location.current;
		if (ready && city && lastCityId && city.id !== lastCityId) {
			switchCity(city);
		}
	});

	onMount(() => {
		function tick() {
			if (document.hidden) return pause();
			now = Date.now();
			if (overlayError || layerType === 'standard') return;
			const refresh = forecast
				? now >= (frames[0]?.time ?? 0) * 1000
				: now - lastRequest >= 5 * 60_000;
			if (refresh) void loadFrames();
		}
		const timer = setInterval(tick, 60_000);
		document.addEventListener('visibilitychange', tick);
		void initMap();
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', tick);
		};
	});

	async function initMap() {
		isMapLoading = true;
		initError = false;
		overlayError = false;
		baseError = false;
		if (!mapContainer) return;

		try {
			const maplibregl = await import('maplibre-gl');
			// User navigated away while the chunk was loading — do not mount on a detached container
			if (destroyed) return;

			maplibregl.setWorkerUrl(maplibreWorkerUrl);

			const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
			const initialStyle = createBasemapStyle(isDark ? 'dark' : 'light');
			const city = location.current;
			lastCityId = city.id;

			const map = new maplibregl.Map({
				container: mapContainer,
				style: initialStyle as any,
				center: [city.longitude, city.latitude],
				zoom: cityZoom,
				minZoom: 3,
				maxZoom: 16,
				attributionControl: false
			});

			startBasemapTimer();
			styleReady = false;

			map.once('style.load', () => {
				if (destroyed) return;
				styleReady = true;
				if (frames.length > 0 && !overlayError && layerType === 'precipitation') {
					updateOverlay();
				}
			});

			map.on('sourcedataloading', (event) => {
				if (destroyed) return;
				if (event.sourceId === RADAR_SOURCE_ID && pendingTileUrl) {
					frameLoading = true;
				}
			});
			map.on('sourcedata', (event) => {
				if (destroyed) return;
				if (event.sourceId === 'basemap' && event.isSourceLoaded) {
					clearBasemapTimer();
					baseLoading = false;
					baseError = false;
				}
				if (
					event.sourceId === RADAR_SOURCE_ID &&
					pendingTileUrl &&
					appliedTileUrl === pendingTileUrl
				) {
					if (event.sourceDataType === 'content') {
						pendingContentSeen = true;
					} else if (event.tile && pendingContentSeen) {
						finishPendingFrame();
					}
				}
			});
			map.on('idle', () => {
				if (destroyed) return;
				if (baseLoading) {
					clearBasemapTimer();
					baseLoading = false;
				}
				if (pendingTileUrl) {
					finishPendingFrame();
				}
			});
			map.on('error', (event) => {
				if (destroyed || !('sourceId' in event)) return;
				if (event.sourceId === 'basemap') {
					clearBasemapTimer();
					baseLoading = false;
					baseError = true;
				} else if (event.sourceId === RADAR_SOURCE_ID && layerType === 'precipitation') {
					failOverlay();
				}
			});

			// Keep credit visible on compact screens too.
			map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-left');

			// Add location pin marker with pulse styling
			const markerEl = document.createElement('div');
			markerEl.className = 'city-pin-marker';
			markerEl.setAttribute('aria-label', displayName);

			const markerInner = document.createElement('div');
			markerInner.className = 'pin-inner';
			markerEl.appendChild(markerInner);

			const pinMarker = new maplibregl.Marker({ element: markerEl })
				.setLngLat([city.longitude, city.latitude])
				.addTo(map);

			markerInstance = pinMarker;
			mapInstance = map;
			ready = true;
			isMapLoading = false;

			// Load precipitation metadata & coverage independently from basemap tiles.
			void loadPrecipitationForCity(city);
		} catch (err) {
			console.error('Failed to initialize MapLibre map:', err);
			clearBasemapTimer();
			baseLoading = false;
			isMapLoading = false;
			initError = true;
			overlayError = true;
		}
	}

	onDestroy(() => {
		destroyed = true;
		cityToken++;
		pause();
		clearPlayTimer();
		clearFrameTimer();
		clearBasemapTimer();
		if (markerInstance) {
			markerInstance.remove();
			markerInstance = null;
		}
		if (mapInstance) {
			mapInstance.remove();
			mapInstance = null;
		}
	});
</script>

<div class="map-view">
	<h1 class="map-title">
		{layerType === 'precipitation' ? layerName : t('map.standard', lang)}
		{#if (baseLoading && !baseError) || checkingCoverage || (frameLoading && !overlayError && !frameTimedOut && layerType === 'precipitation')}
			<span class="spinner" role="status" aria-label={t(checkingCoverage ? 'map.checkingRadar' : frameLoading ? 'map.loadingFrame' : 'map.loadingMap', lang)}></span>
		{/if}
	</h1>

	<!-- Map Container -->
	<div class="map-container" bind:this={mapContainer}>
		{#if isMapLoading}
			<div class="map-loading-overlay">
				<div class="spinner" aria-hidden="true"></div>
				<span class="loading-text">{t('map.loadingMap', lang)}</span>
			</div>
		{/if}
	</div>

	<!-- Floating Map Controls -->
	<div class="map-floating-controls" role="toolbar" aria-label={t('map.layers', lang)}>
		<button
			class="control-btn"
			type="button"
			title={t('map.recenter', lang)}
			aria-label={t('map.recenter', lang)}
			onclick={recenter}
		>
			<svg
				class="btn-icon"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<circle cx="12" cy="12" r="10" />
				<circle cx="12" cy="12" r="3" />
				<line x1="12" y1="2" x2="12" y2="5" />
				<line x1="12" y1="19" x2="12" y2="22" />
				<line x1="2" y1="12" x2="5" y2="12" />
				<line x1="19" y1="12" x2="22" y2="12" />
			</svg>
		</button>

		<button
			class="control-btn"
			class:active={layerType === 'precipitation'}
			aria-pressed={layerType === 'precipitation'}
			type="button"
			title={layerType === 'precipitation' ? layerName : t('map.standard', lang)}
			aria-label={t('map.layers', lang)}
			onclick={toggleLayer}
		>
			<svg
				class="btn-icon"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<polygon points="12 2 2 7 12 12 22 7 12 2" />
				<polyline points="2 17 12 22 22 17" />
				<polyline points="2 12 12 17 22 12" />
			</svg>
		</button>

		<div class="zoom-group">
			<button
				class="control-btn zoom-btn"
				type="button"
				title={t('map.zoomIn', lang)}
				aria-label={t('map.zoomIn', lang)}
				onclick={zoomIn}
			>
				<svg
					class="btn-icon"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.5"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<line x1="12" y1="5" x2="12" y2="19" />
					<line x1="5" y1="12" x2="19" y2="12" />
				</svg>
			</button>
			<button
				class="control-btn zoom-btn"
				type="button"
				title={t('map.zoomOut', lang)}
				aria-label={t('map.zoomOut', lang)}
				onclick={zoomOut}
			>
				<svg
					class="btn-icon"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.5"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<line x1="5" y1="12" x2="19" y2="12" />
				</svg>
			</button>
		</div>
	</div>

	<!-- Basemap Error Banner (non-blocking, independent of radar) -->
	{#if baseError && !initError}
		<div class="basemap-error-banner" role="alert">
			<span>{t('map.basemapUnavailable', lang)}</span>
			<button class="retry-btn" type="button" onclick={retryBasemap}>
				{t('home.retry', lang)}
			</button>
		</div>
	{/if}

	<!-- Bottom Radar Timeline Player -->
	<div class="map-player-card" hidden={isMapLoading || (!initError && layerType === 'standard')}>
		{#if initError || overlayError || frameTimedOut}
			<div class="player-error" role="alert">
				<span>
					{t(
						initError
							? 'map.unavailable'
							: frameTimedOut
								? 'map.frameTimeout'
								: forecast
									? 'map.forecastUnavailable'
									: 'map.radarUnavailable',
						lang
					)}
				</span>
				<button class="retry-btn" type="button" onclick={retry}>
					{t('home.retry', lang)}
				</button>
			</div>
		{:else}
			<div class="player-top">
				<div class="player-playback">
					<button
						class="play-btn"
						type="button"
						aria-label={isPlaying ? t(frameLoading ? 'map.stop' : 'map.pause', lang) : t('map.play', lang)}
						onclick={togglePlay}
						disabled={frames.length === 0}
					>
						{#if isPlaying}
							<svg
								class="play-icon"
								viewBox="0 0 24 24"
								fill="currentColor"
								aria-hidden="true"
							>
								<rect x="6" y="4" width="4" height="16" rx="1.5" />
								<rect x="14" y="4" width="4" height="16" rx="1.5" />
							</svg>
						{:else}
							<svg
								class="play-icon"
								viewBox="0 0 24 24"
								fill="currentColor"
								aria-hidden="true"
							>
								<polygon points="6 3 20 12 6 21 6 3" />
							</svg>
						{/if}
					</button>

					<button
						class="step-btn"
						type="button"
						aria-label={t('map.previous', lang)}
						onclick={prevFrame}
						disabled={frames.length === 0}
					>
						<svg
							class="step-icon"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<polyline points="15 18 9 12 15 6" />
						</svg>
					</button>

					<button
						class="step-btn"
						type="button"
						aria-label={t('map.next', lang)}
						onclick={nextFrame}
						disabled={frames.length === 0}
					>
						<svg
							class="step-icon"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<polyline points="9 18 15 12 9 6" />
						</svg>
					</button>
				</div>

				<div class="player-status">
					<span class="status-badge">
						{#if !forecast}<span class="status-dot"></span>{/if}
						<span class="status-time">{displayedTime.time || (loadingFrames ? t('map.loadingMap', lang) : '...')}</span>
						{#if displayedTime.age && !isFrameTransition}
							<span class="status-age">{displayedTime.age}</span>
						{/if}
					</span>
					<div class="player-meta-slot">
						{#if frameLoading}
							<small class="status-loading" role="status" title={loadingStatusLabel}>{loadingStatusLabel}</small>
						{:else if forecast}
							<span class="forecast-meta">
								<small>{t('map.grid', lang)}</small>
								{#if coverageState === 'unknown'}
									<button
										class="coverage-retry-btn"
										type="button"
										disabled={checkingCoverage}
										aria-busy={checkingCoverage}
										onclick={recheckRadar}
									>
										{#if checkingCoverage}
											<span class="spinner btn-spinner" aria-hidden="true"></span>
											<span>{t('map.checkingRadar', lang)}</span>
										{:else}
											{t('map.recheckRadar', lang)}
										{/if}
									</button>
									{#if checkingCoverage}
										<span class="sr-only" role="status">{t('map.checkingRadar', lang)}</span>
									{/if}
								{/if}
							</span>
						{/if}
					</div>
				</div>
			</div>

			<!-- Time Slider -->
			<div class="player-slider-wrap">
				<input
					class="timeline-slider"
					type="range"
					min="0"
					max={Math.max(0, frames.length - 1)}
					value={activeFrameIndex}
					aria-valuetext={frameLoading ? loadingStatusLabel : displayedTime.full}
					aria-label={t('map.timeline', lang)}
					disabled={frames.length === 0}
					oninput={(e) => selectFrame(Number((e.currentTarget as HTMLInputElement).value))}
				/>

				{#if frames.length > 0}
					<div class="slider-ticks" aria-hidden="true">
						{#each frames as f, i}
							<span class="slider-tick" class:active={i === displayedFrameIndex} class:target={frameLoading && i === activeFrameIndex && i !== displayedFrameIndex} class:nowcast={f.isNowcast}></span>
						{/each}
					</div>
					<div class="slider-labels" aria-hidden="true">
						<span>{timelineEdgeLabels.start}</span>
						{#if timelineEdgeLabels.mid}<span>{timelineEdgeLabels.mid}</span>{/if}
						<span>{timelineEdgeLabels.end}</span>
					</div>
				{/if}
			</div>
			{#if forecast}
				<div class="scale">
					{#each scale as [value, color]}
						<span style:--swatch={color}>{value.toLocaleString(lang)}</span>
					{/each}
					{t('map.perHour', lang)}
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.map-view {
		position: relative;
		width: 100%;
		flex: 1;
		min-height: 382px;
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--bg-card);
		border: 1px solid var(--border);
		box-shadow: var(--card-shadow);
	}

	.map-title {
		display: flex;
		align-items: center;
		gap: 8px;
		position: absolute;
		top: 12px;
		left: 12px;
		margin: 0;
		z-index: 4;
		padding: 10px 18px;
		font-size: 1rem;
		border-radius: 24px;
		background: var(--nav-bg);
		box-shadow: var(--floating-shadow);
		pointer-events: none;
	}

	/* Absolute fill instead of height:100% — the parent's height comes from
	   flex layout, which mobile engines treat as indefinite for percentages.
	   Higher specificity than maplibre's `.maplibregl-map { position: relative }`. */
	.map-view .map-container {
		position: absolute;
		inset: 0;
	}

	.map-loading-overlay {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		background: var(--bg-card);
		z-index: 5;
	}

	.spinner {
		width: 32px;
		height: 32px;
		border: 3px solid var(--divider);
		border-top-color: var(--accent-strong);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}

	.map-title .spinner {
		width: 14px;
		height: 14px;
		border-width: 2px;
	}

	.map-container :global(.maplibregl-ctrl-attrib) {
		margin: 0 0 6px 12px;
		padding: 0 7px;
		border-radius: 12px;
		background: var(--nav-bg);
		color: var(--text-primary);
		font-size: 11px;
	}

	.map-container :global(.maplibregl-ctrl-attrib a) { color: inherit; }

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.loading-text {
		color: var(--text-secondary);
		font-size: 14px;
	}

	.map-floating-controls {
		position: absolute;
		top: var(--space-3);
		right: var(--space-3);
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		z-index: 10;
	}

	.zoom-group {
		display: flex;
		flex-direction: column;
		background: var(--nav-bg);
		border-radius: var(--radius-control);
		box-shadow: var(--floating-shadow);
		overflow: hidden;
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
	}


	.control-btn {
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		border: none;
		background: var(--nav-bg);
		color: var(--text-primary);
		border-radius: var(--radius-control);
		box-shadow: var(--floating-shadow);
		cursor: pointer;
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		transition: opacity 0.15s ease, transform 0.15s ease, background 0.15s ease;
	}


	.control-btn.active {
		background: var(--accent);
		color: #ffffff;
	}


	.control-btn:active {
		transform: scale(0.95);
	}

	.zoom-btn {
		box-shadow: none;
		border-radius: 0;
	}

	.zoom-btn:first-child {
		border-bottom: 1px solid var(--divider);
	}

	.btn-icon {
		width: 20px;
		height: 20px;
	}

	/* Bottom Player Card */

	.map-player-card {
		position: absolute;
		/* Keep the map attribution and its toggle accessible below the player. */
		bottom: 36px;
		left: var(--space-3);
		right: var(--space-3);
		background: var(--nav-bg);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		box-shadow: var(--floating-shadow);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
		z-index: 10;
		max-width: 470px;
		margin-inline: auto;
	}


	.player-top {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: var(--space-2);
		min-height: 48px;
	}

	.player-playback {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-shrink: 0;
	}

	.play-btn {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: none;
		background: var(--accent);
		color: #ffffff;
		display: grid;
		place-items: center;
		cursor: pointer;
		transition: transform 0.15s ease, opacity 0.15s ease;
	}

	.play-btn:active {
		transform: scale(0.93);
	}

	.play-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.play-icon {
		width: 18px;
		height: 18px;
		margin-left: 2px;
	}

	.play-btn svg rect {
		margin-left: 0;
	}

	.step-btn {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		border: none;
		background: var(--surface-control);
		color: var(--text-primary);
		display: grid;
		place-items: center;
		cursor: pointer;
		transition: background 0.15s ease;
	}
	@media (prefers-contrast: more) {
		.step-btn {
			border: 1px solid var(--text-primary);
		}
	}

	.step-btn:hover {
		background: rgba(0, 0, 0, 0.1);
	}

	:global([data-theme='dark']) .step-btn:hover {
		background: rgba(255, 255, 255, 0.15);
	}

	.step-btn:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.step-icon {
		width: 16px;
		height: 16px;
	}

	.player-status {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		min-width: 0;
	}

	.player-meta-slot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-height: 22px;
		max-width: 100%;
		overflow: hidden;
	}

	.player-status small {
		font-size: 11px;
		color: var(--text-secondary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
	}

	.forecast-meta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		justify-content: flex-end;
		max-width: 100%;
		min-width: 0;
		flex-wrap: nowrap;
	}

	.coverage-retry-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface-control);
		color: var(--accent-strong);
		font-size: 11px;
		font-weight: 600;
		line-height: 1.2;
		padding: 4px 10px;
		cursor: pointer;
		white-space: nowrap;
	}

	.coverage-retry-btn:hover:not(:disabled) {
		background: var(--tint);
	}

	.coverage-retry-btn:disabled {
		opacity: 0.85;
		cursor: wait;
	}

	.btn-spinner {
		width: 12px;
		height: 12px;
		border-width: 2px;
		border-color: color-mix(in srgb, var(--accent-strong) 25%, transparent);
		border-top-color: var(--accent-strong);
		flex-shrink: 0;
	}

	.status-badge {
		display: inline-flex;
		align-items: baseline;
		justify-content: flex-end;
		gap: 6px;
		max-width: 100%;
		padding: 3px 10px;
		background: rgba(59, 130, 246, 0.12);
		color: var(--accent-strong);
		border-radius: 12px;
		font-size: 13px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.status-time {
		font-size: 15px;
		font-weight: 700;
		line-height: 1.2;
		white-space: nowrap;
	}

	.status-age {
		font-size: 12px;
		font-weight: 500;
		color: var(--text-secondary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.status-loading {
		color: var(--accent-strong);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}

	.status-dot {
		align-self: center;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--accent);
	}

	.basemap-error-banner {
		position: absolute;
		top: 64px;
		left: var(--space-3);
		right: 68px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: 6px 10px;
		border-radius: var(--radius-control);
		background: var(--nav-bg);
		color: var(--text-secondary);
		font-size: 12px;
		box-shadow: var(--floating-shadow);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		z-index: 9;
		max-width: 340px;
	}

	.player-slider-wrap {
		position: relative;
		display: flex;
		flex-direction: column;
		padding-top: 4px;
	}

	.timeline-slider {
		-webkit-appearance: none;
		appearance: none;
		width: 100%;
		height: 44px;
		background: linear-gradient(var(--border), var(--border)) center / 100% 5px no-repeat;
		cursor: pointer;
		margin: 0;
		z-index: 2;
	}

	.timeline-slider::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--accent);
		border: 2px solid #ffffff;
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
		cursor: pointer;
		transition: transform 0.1s ease;
	}

	.timeline-slider::-moz-range-thumb {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--accent);
		border: 2px solid #ffffff;
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
		cursor: pointer;
	}

	.timeline-slider::-webkit-slider-thumb:hover {
		transform: scale(1.15);
	}

	.slider-ticks {
		display: flex;
		justify-content: space-between;
		margin: -11px 6px 4px;
		pointer-events: none;
	}

	.slider-tick {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-secondary);
		opacity: 0.3;
		border: none;
		padding: 0;
		cursor: pointer;
	}

	.slider-tick.active {
		background: var(--accent);
		opacity: 1;
		transform: scale(1.3);
	}

	.slider-tick.target {
		background: var(--accent);
		opacity: 0.65;
	}

	.slider-tick.nowcast {
		background: #10b981;
	}

	.slider-labels {
		display: flex;
		justify-content: space-between;
		margin: 0 2px;
		font-size: 11px;
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.scale {
		display: flex;
		align-items: end;
		gap: 2px;
		margin-top: 6px;
		color: var(--text-secondary);
		font-size: 11px;
	}

	.scale span {
		flex: 1;
		text-align: center;
		border-top: 5px solid var(--swatch);
		padding-top: 3px;
	}

	.scale span:last-child { margin-inline-end: 4px; }

	.player-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 13px;
		color: var(--text-secondary);
	}

	.retry-btn {
		min-height: 44px;
		padding: 4px 12px;
		border-radius: var(--radius-control);
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--accent-strong);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	/* City Pin Marker Style */
	:global(.city-pin-marker) {
		width: 22px;
		height: 22px;
		position: relative;
		cursor: pointer;
	}

	:global(.pin-inner) {
		width: 14px;
		height: 14px;
		background: #2563eb;
		border: 2.5px solid #ffffff;
		border-radius: 50%;
		position: absolute;
		top: 4px;
		left: 4px;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
		z-index: 2;
	}

	:global(.city-pin-marker::after) {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: 50%;
		background: rgba(37, 99, 235, 0.35);
		animation: pulse-pin 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
		z-index: 1;
	}

	@keyframes pulse-pin {
		0%,
		100% {
			transform: scale(1);
			opacity: 0.8;
		}
		50% {
			transform: scale(1.6);
			opacity: 0;
		}
	}

	.map-floating-controls > .control-btn { border-radius: 50%; }
	.zoom-group { border-radius: 22px; }
	@media (max-height: 560px) and (orientation: landscape) {
		.map-view { min-height: 230px; }
		.map-floating-controls { flex-direction: row; right: auto; left: 12px; }
		.zoom-group { flex-direction: row; }
		.map-player-card {
			padding: 6px 10px;
			bottom: 32px;
			right: 16px;
			left: auto;
			width: min(320px, 45%);
		}
		.player-playback { gap: 2px; }
		.map-title { left: auto; right: 12px; }
	}
	@media (max-width: 360px) {
		.player-top { gap: 6px; }
		.player-playback { gap: 2px; }
		.status-badge { font-size: 12px; padding-inline: 6px; gap: 4px; }
		.status-time { font-size: 13px; }
		.status-age { font-size: 11px; }
		.map-title { font-size: 14px; padding-inline: 12px; }
		.map-player-card { left: 6px; right: 6px; padding-inline: 8px; }
	}

</style>
