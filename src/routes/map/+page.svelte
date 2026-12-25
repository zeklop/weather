<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { getLocationStore } from '$lib/stores/location.svelte';
	import { isUnnamedLocation } from '$lib/stores/favorites.svelte';
	import { t } from '$lib/i18n';
	import { createBasemapStyle, updateRadarLayer, RADAR_LAYER_ID, RADAR_SOURCE_ID, OSM_TILES } from '$lib/map/weatherLayer';
	import { fetchRainViewerData, formatRadarFrameLabel } from '$lib/map/rainviewer';
	import { forecastFrames, forecastInterval, hasRadarCoverage, type PrecipitationFrame } from '$lib/map/precipitation';
	import 'maplibre-gl/dist/maplibre-gl.css';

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
	let isPlaying = $state(false);
	let layerType = $state<'precipitation' | 'standard'>('precipitation');

	let isMapLoading = $state(true);
	let loadingFrames = $state(true);
	let overlayError = $state(false);
	let baseError = $state(false);
	let loadingTiles = $state(false);
	// Sample thresholds from the GeoMet RDPA-WXO hourly precipitation legend (mm).
	const scale = [
		[0.1, '#97cafd'], [0.5, '#0097fd'], [1, '#002dfd'], [2.5, '#00fd65'],
		[5, '#00ca00'], [15, '#fdfd32'], [25, '#fd9700'], [50, '#fd0000']
	] as const;
	let forecast = $state(false);
	const cityZoom = $derived(forecast ? 5 : 8);
	const layerName = $derived(t(forecast ? 'map.precipForecast' : 'map.radar', lang));

	let playTimer: ReturnType<typeof setInterval> | null = null;
	let destroyed = false;
	let now = $state(Date.now());
	let lastRequest = 0;
	let ready = $state(false);

	const activeFrame = $derived<PrecipitationFrame | null>(
		frames.length > 0 && frames[activeFrameIndex] ? frames[activeFrameIndex]! : null
	);

	const activeLabel = $derived<string>(
		!activeFrame ? '' : forecast
			? forecastInterval(activeFrame.time, location.current.timezone)
			: formatRadarFrameLabel(activeFrame.time, now, lang)
	);

	function updateOverlay() {
		if (!mapInstance || frames.length === 0 || !frames[activeFrameIndex]) return;
		const frame = frames[activeFrameIndex]!;
		if (overlayError) return;
		try {
			updateRadarLayer(mapInstance, frame.tileUrl, 0.75, layerType === 'precipitation', forecast);
		} catch {
			failOverlay();
		}
	}

	function failOverlay() {
		pause();
		overlayError = true;
		if (mapInstance?.getLayer(RADAR_LAYER_ID)) {
			mapInstance.setLayoutProperty(RADAR_LAYER_ID, 'visibility', 'none');
		}
	}

	function retry() {
		if (!ready) {
			void initMap();
		} else if (baseError) {
			baseError = false;
			mapInstance.getSource('basemap').setTiles(OSM_TILES);
		} else if (activeFrame && mapInstance.getSource(RADAR_SOURCE_ID)) {
			overlayError = false;
			mapInstance.getSource(RADAR_SOURCE_ID).setTiles([activeFrame.tileUrl]);
			updateOverlay();
		} else {
			void loadFrames();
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
		if (frames.length <= 1) return;
		isPlaying = true;
		if (playTimer) clearInterval(playTimer);

		playTimer = setInterval(() => {
			if (frames.length === 0 || !mapInstance.areTilesLoaded()) return;
			activeFrameIndex = (activeFrameIndex + 1) % frames.length;
			updateOverlay();
		}, 650);
	}

	function pause() {
		isPlaying = false;
		if (playTimer) {
			clearInterval(playTimer);
			playTimer = null;
		}
	}

	function selectFrame(index: number) {
		pause();
		activeFrameIndex = Math.max(0, Math.min(frames.length - 1, index));
		updateOverlay();
	}

	function nextFrame() {
		pause();
		if (frames.length === 0) return;
		activeFrameIndex = (activeFrameIndex + 1) % frames.length;
		updateOverlay();
	}

	function prevFrame() {
		pause();
		if (frames.length === 0) return;
		activeFrameIndex = (activeFrameIndex - 1 + frames.length) % frames.length;
		updateOverlay();
	}

	function toggleLayer() {
		pause();
		layerType = layerType === 'precipitation' ? 'standard' : 'precipitation';
		if (layerType === 'precipitation' && !overlayError && Date.now() - lastRequest >= 60_000) {
			void loadFrames();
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

	async function loadFrames() {
		if (!ready || destroyed || (lastRequest && loadingFrames)) return;
		lastRequest = Date.now();
		loadingFrames = true;
		overlayError = false;
		try {
			const next = forecast ? forecastFrames(lastRequest) : (await fetchRainViewerData()).frames;
			if (destroyed) return;
			if (!next.length) {
				frames = [];
				failOverlay();
				return;
			}
			const selected = activeFrame?.time;
			const followLatest = !forecast && activeFrameIndex === frames.findLastIndex(f => f.isPast);
			const previous = next.findIndex(f => f.time === selected);
			const initial = forecast ? 0 : next.findLastIndex(f => f.isPast);
			frames = next;
			activeFrameIndex = !followLatest && previous >= 0
				? previous : (initial >= 0 ? initial : next.length - 1);
			updateOverlay();
		} catch {
			if (!destroyed) failOverlay();
		} finally {
			loadingFrames = false;
		}
	}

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
		overlayError = false;
		if (!mapContainer) return;

		try {
			const [maplibregl, covered] = await Promise.all([
				import('maplibre-gl'), hasRadarCoverage(location.current)
			]);
			forecast = !covered;
			// User navigated away while the chunk was loading — do not mount on a detached container
			if (destroyed) return;

			const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
			const initialStyle = createBasemapStyle(isDark ? 'dark' : 'light');

			const map = new maplibregl.Map({
				container: mapContainer,
				style: initialStyle as any,
				center: [location.current.longitude, location.current.latitude],
				zoom: cityZoom,
				minZoom: 3,
				maxZoom: 16,
				attributionControl: false
			});

			map.on('sourcedataloading', (event) => {
				if (event.sourceId === RADAR_SOURCE_ID) loadingTiles = true;
			});
			map.on('idle', () => { loadingTiles = false; });
			map.on('error', (event) => {
				if (destroyed || !('sourceId' in event)) return;
				if (event.sourceId === 'basemap') {
					pause();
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
				.setLngLat([location.current.longitude, location.current.latitude])
				.addTo(map);

			markerInstance = pinMarker;
			mapInstance = map;

			map.once('load', async () => {
				if (destroyed) return;
				ready = true;
				isMapLoading = false;
				await loadFrames();
			});
		} catch (err) {
			console.error('Failed to initialize MapLibre map:', err);
			isMapLoading = false;
			overlayError = true;
		}
	}

	onDestroy(() => {
		destroyed = true;
		pause();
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
		{#if loadingTiles && !overlayError && !baseError && layerType === 'precipitation'}
			<span class="spinner" role="status" aria-label={t('map.loadingMap', lang)}></span>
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

	<!-- Bottom Radar Timeline Player -->
	<div class="map-player-card" hidden={isMapLoading || (ready && !baseError && layerType === 'standard')}>
		{#if baseError || overlayError}
			<div class="player-error" role="alert">
				<span>{t(!ready || baseError ? 'map.unavailable' : forecast ? 'map.forecastUnavailable' : 'map.radarUnavailable', lang)}</span>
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
						aria-label={isPlaying ? t('map.pause', lang) : t('map.play', lang)}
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
						<span class="status-label">{activeLabel || (loadingFrames ? t('map.loadingMap', lang) : '...')}</span>
					</span>
					{#if forecast}<small>{t('map.grid', lang)}</small>{/if}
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
					aria-valuetext={activeLabel}
					aria-label={t('map.timeline', lang)}
					disabled={frames.length === 0}
					oninput={(e) => selectFrame(Number((e.currentTarget as HTMLInputElement).value))}
				/>

				{#if frames.length > 0}
					<div class="slider-ticks" aria-hidden="true">
						{#each frames as f, i}
							<span class="slider-tick" class:active={i === activeFrameIndex} class:nowcast={f.isNowcast}></span>
						{/each}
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
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
	}

	.player-playback {
		display: flex;
		align-items: center;
		gap: var(--space-2);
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
		background: var(--divider);
		color: var(--text-primary);
		display: grid;
		place-items: center;
		cursor: pointer;
		transition: background 0.15s ease;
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
		gap: 2px;
	}

	.player-status small {
		font-size: 11px;
		color: var(--text-secondary);
		margin-inline-end: 6px;
	}

	.status-badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 8px;
		background: rgba(59, 130, 246, 0.12);
		color: var(--accent-strong);
		border-radius: 12px;
		font-size: 13px;
		font-weight: 600;
	}

	.status-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--accent);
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

	.slider-tick.nowcast {
		background: #10b981;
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
		.player-playback { gap: 2px; }
		.status-badge { font-size: 12px; padding-inline: 5px; }
		.map-title { font-size: 14px; padding-inline: 12px; }
		.map-player-card { left: 6px; right: 6px; padding-inline: 8px; }
	}

</style>
