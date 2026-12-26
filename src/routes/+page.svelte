<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import { getAlertsStoreContext, getForecastStore } from '$lib/stores/context';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { getLocationStore } from '$lib/stores/location.svelte';
	import { getDetailedAirQualityResult } from '$lib/api/airQuality';
	import { t } from '$lib/i18n';
	import { buildRangeGradient, getRangeBarGeometry, getTempColor } from '$lib/weather/tempRange';
	import Landscape from '$lib/components/Landscape.svelte';
	import WeatherIcon from '$lib/components/WeatherIcon.svelte';
	import WeatherAlertCard from '$lib/components/WeatherAlertCard.svelte';
	import PrecipitationChart from '$lib/components/PrecipitationChart.svelte';
	import AstronomyCard from '$lib/components/AstronomyCard.svelte';
	import AirQualityCard from '$lib/components/AirQualityCard.svelte';
	import MarineBadge from '$lib/components/MarineBadge.svelte';
	import PullToRefresh from '$lib/components/PullToRefresh.svelte';
	import type { AirQualityData, MarineData } from '$lib/types';
	import { getMarineData } from '$lib/api/marine';
	import {
		createInitialPtrState,
		reducePtrState,
		type PtrMachineState
	} from '$lib/weather/pullToRefresh';
	import { getWeatherVisual, type WeatherVisual } from '$lib/weather/wmo';
	import {
		formatDayShort,
		formatHour,
		formatRailDateBadge,
		formatStaleTime,
		isToday
	} from '$lib/weather/format';
	import {
		getHourStartIdx,
		getWallNow,
		precipitationWindow
	} from '$lib/weather/now';
	import { formatPressure, formatTemp, formatWindSpeed } from '$lib/weather/units';
	import { formatWindDirection } from '$lib/weather/direction';
	import { isDay } from '$lib/weather/dayNight';
	import { hasMeaningfulPrecipitation } from '$lib/weather/chart';
	import type { DayForecast } from '$lib/types';

	const store = getForecastStore();
	const alertsStore = getAlertsStoreContext();
	const settings = getSettingsStore();
	const location = getLocationStore();
	const lang = $derived(settings.language);
	const payload = $derived(store.payload);
	const status = $derived(store.status);
	const activeAlert = $derived(alertsStore.activeAlert);

	// Minute ticker keeps «Сейчас»/current-hour highlight honest while the SPA
	// stays open across an hour boundary.
	let nowMs = $state(Date.now());

	// Pull-to-Refresh state machine
	let ptr = $state<PtrMachineState>(createInitialPtrState());
	let touchStartX = 0;
	let touchStartY = 0;

	onMount(() => {
		const ticker = setInterval(() => {
			nowMs = Date.now();
		}, 60_000);

		function handleTouchStart(e: TouchEvent) {
			if (e.touches.length !== 1) {
				ptr = reducePtrState(ptr, {
					type: 'TOUCH_START',
					scrollY: window.scrollY,
					targetHasNoPtr: false,
					isMultiTouch: true
				});
				return;
			}
			const target = e.target as Element | null;
			const targetHasNoPtr = !!target?.closest('[data-no-ptr]');
			touchStartX = e.touches[0].clientX;
			touchStartY = e.touches[0].clientY;

			ptr = reducePtrState(ptr, {
				type: 'TOUCH_START',
				scrollY: window.scrollY,
				targetHasNoPtr,
				isMultiTouch: false
			});
		}

		function handleTouchMove(e: TouchEvent) {
			if (ptr.state === 'loading') return;
			if (ptr.isLockedAngle === false) return;
			if (e.touches.length !== 1) return;

			const touch = e.touches[0];
			const deltaX = touch.clientX - touchStartX;
			const deltaY = touch.clientY - touchStartY;

			const next = reducePtrState(ptr, {
				type: 'TOUCH_MOVE',
				deltaX,
				deltaY
			});

			if (next.state === 'pulling' || next.state === 'ready') {
				if (e.cancelable) e.preventDefault();
			}

			if (ptr.state !== 'ready' && next.state === 'ready') {
				if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
					try {
						navigator.vibrate(12);
					} catch {}
				}
			}

			ptr = next;
		}

		async function handleTouchEnd() {
			if (ptr.state === 'ready') {
				ptr = reducePtrState(ptr, { type: 'TOUCH_END' });
				try {
					const refreshed = await store.refresh();
					ptr = reducePtrState(ptr, { type: refreshed ? 'REFRESH_SUCCESS' : 'REFRESH_ERROR' });
					setTimeout(() => {
						ptr = reducePtrState(ptr, { type: 'RESET' });
					}, refreshed ? 400 : 1200);
				} catch {
					ptr = reducePtrState(ptr, { type: 'REFRESH_ERROR' });
					setTimeout(() => {
						ptr = reducePtrState(ptr, { type: 'RESET' });
					}, 1200);
				}
			} else if (ptr.state !== 'loading') {
				ptr = reducePtrState(ptr, { type: 'TOUCH_END' });
			}
		}

		function cancelPull() {
			if (ptr.state !== 'loading') ptr = createInitialPtrState();
		}

		window.addEventListener('touchstart', handleTouchStart, { passive: true });
		window.addEventListener('touchmove', handleTouchMove, { passive: false });
		window.addEventListener('touchend', handleTouchEnd, { passive: true });
		window.addEventListener('touchcancel', cancelPull, { passive: true });

		return () => {
			clearInterval(ticker);
			window.removeEventListener('touchstart', handleTouchStart);
			window.removeEventListener('touchmove', handleTouchMove);
			window.removeEventListener('touchend', handleTouchEnd);
			window.removeEventListener('touchcancel', cancelPull);
		};
	});

	const nowIso = $derived(payload ? getWallNow(payload.timezone, nowMs) : null);

	const rawHourStartIdx = $derived(
		payload && nowIso ? getHourStartIdx(payload.hourly.map((h) => h.time), nowIso) : 0
	);
	const hourStartIdx = $derived(rawHourStartIdx >= 0 ? rawHourStartIdx : 0);
	const isExpired = $derived(rawHourStartIdx === -1);

	const railHours = $derived(payload && !isExpired ? payload.hourly.slice(hourStartIdx, hourStartIdx + 24) : []);
	const isCurrentHour = $derived(
		!!(payload && nowIso && payload.current.time.slice(0, 13) === nowIso.slice(0, 13) && payload.hourly[hourStartIdx]?.time.slice(0, 13) === nowIso.slice(0, 13))
	);
	const chartHours = $derived(payload && !isExpired ? payload.hourly.slice(hourStartIdx + 1, hourStartIdx + 25) : []);
	const hasPrecipData = $derived(hasMeaningfulPrecipitation(chartHours));

	const todayDay = $derived(payload && nowIso && !isExpired
		? payload.daily.find((d) => isToday(d.date, nowIso))
		: null);
	const dayByDate = $derived(payload ? new Map(payload.daily.map((d) => [d.date, d])) : new Map<string, DayForecast>());
	const previewDays = $derived.by(() => {
		if (!payload) return [];
		const todayIdx = nowIso ? payload.daily.findIndex((d) => isToday(d.date, nowIso)) : -1;
		if (todayIdx < 0 || isExpired) return [];
		const start = todayIdx + 1;
		return payload.daily.slice(start, start + 7);
	});

	const coldest = $derived(Math.min(...previewDays.map(d => d.temperatureMin)));
	const hottest = $derived(Math.max(...previewDays.map(d => d.temperatureMax)));
	const weeklyGradient = $derived(buildRangeGradient(coldest, hottest));
	let showScaleHelp = $state(false);

	// Deterministic heuristic over hourly data (§13.3) — no invented nowcasting:
	// window is the next 2 full hours; card hidden when the window has no
	// probability/amount data at all.
	const precipCard = $derived.by((): string | null => {
		if (!payload || !nowIso) return null;
		if (isExpired) return null;
		const win = payload.hourly.slice(hourStartIdx + 1, hourStartIdx + 3);
		if (win.length === 0) return null;
		const hasData = win.some((h) => h.precipitationProbability != null || h.precipitation > 0);
		if (!hasData) return null;
		if (isCurrentHour && payload.current.precipitation > 0) {
			const visual = getWeatherVisual(payload.current.weatherCode, lang);
			const label = payload.current.weatherCode < 51 ? (lang === 'ru' ? 'осадки' : 'precipitation') : visual.shortLabel;
			return (lang === 'ru' ? 'Сейчас — ' : 'Now — ') + label.toLocaleLowerCase(lang);
		}
		const soon = win.find((h) => (h.precipitationProbability ?? 0) >= 50 || h.precipitation > 0 ||
			(h.precipitationProbability == null && h.weatherCode >= 51));
		if (!soon) {
			const probability = Math.max(...win.map(h => h.precipitationProbability ?? 0));
			return probability > 0
				? (lang === 'ru' ? 'Вероятность осадков до ' : 'Chance of precipitation up to ') + probability + '%'
				: t('home.noPrecipitation', lang);
		}
		return precipitationWindow(soon, lang);
	});

	function iconName(visual: WeatherVisual, day: boolean): string {
		return day ? visual.iconDay : visual.iconNight;
	}

	// Best-effort AQI per active location with explicit loading/empty/error states
	// and a request counter guarding against out-of-order responses on rapid city switches.
	let airQualityData = $state<AirQualityData | null>(null);
	let airQualityStatus = $state<'loading' | 'loaded' | 'empty' | 'error'>('loading');
	let airQualityReqId = 0;
	$effect(() => {
		const loc = location.current;
		const reqId = ++airQualityReqId;
		airQualityData = null;
		if (!store.payload || isExpired || (!settings.visibleSections.airQuality && !settings.visibleSections.metrics)) {
			airQualityStatus = 'empty';
			return;
		}
		airQualityStatus = 'loading';
		const controller = new AbortController();
		getDetailedAirQualityResult(loc.latitude, loc.longitude, controller.signal).then((result) => {
			if (controller.signal.aborted || reqId !== airQualityReqId) return;
			airQualityData = result.data;
			airQualityStatus = result.status;
		});
		return () => controller.abort();
	});

	// Best-effort Marine data (sea temp/waves) for coastal locations
	let marineData = $state<MarineData | null>(null);
	$effect(() => {
		const loc = location.current;
		marineData = null;
		if (!store.payload || isExpired || !settings.visibleSections.marine) return;
		const controller = new AbortController();
		getMarineData(loc.latitude, loc.longitude, controller.signal).then((value) => {
			if (!controller.signal.aborted) marineData = value;
		});
		return () => controller.abort();
	});

	const aqi = $derived(airQualityData?.aqi ?? null);
	const uvToday = $derived(todayDay?.uvIndexMax ?? null);

	function dayNightFor(isoTime: string): boolean {
		const d = dayByDate.get(isoTime.slice(0, 10));
		return isDay(isoTime, d?.sunrise ?? null, d?.sunset ?? null).isDay;
	}

	// Hour Scrubber state
	let selectedHourTime = $state<string | null>(null);
	let lastLocId = $state<string>(location.current.id);

	$effect(() => {
		if (location.current.id !== lastLocId) {
			lastLocId = location.current.id;
			selectedHourTime = null;
		}
	});

	const selectedHour = $derived(
		selectedHourTime && payload && !isExpired
			? (railHours.find((h, i) => h.time === selectedHourTime && (i > 0 || !isCurrentHour)) ?? null)
			: null
	);

	$effect(() => {
		if (selectedHourTime && payload && !selectedHour) {
			selectedHourTime = null;
		}
	});

	let pointerDownPos = { x: 0, y: 0 };
	function onCellPointerDown(e: PointerEvent) {
		pointerDownPos = { x: e.clientX, y: e.clientY };
	}
	function handleCellSelect(hTime: string, isCurrent: boolean, e: MouseEvent) {
		const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
		if (e.detail !== 0 && dist > 10) return; // ignore horizontal swipe gesture
		if (isCurrent || selectedHourTime === hTime) {
			selectedHourTime = null;
		} else {
			selectedHourTime = hTime;
		}
	}
</script>

{#if !payload && (status === 'idle' || status === 'loading')}
	<div class="home" aria-busy="true">
		<div class="hero">
			<div class="sk sk-temp"></div>
			<div class="sk sk-line w60"></div>
			<div class="sk sk-line w40"></div>
			<div class="sk sk-line w70"></div>
		</div>
		<div class="card sk-card">
			<div class="sk sk-line w80"></div>
			<div class="sk-rail">
				{#each [1, 2, 3, 4, 5, 6] as _}
					<div class="sk-cell">
						<div class="sk sk-block"></div>
						<div class="sk sk-block sm"></div>
					</div>
				{/each}
			</div>
		</div>
		<div class="card sk-card">
			<div class="sk sk-line w50"></div>
			<div class="sk sk-line w70"></div>
		</div>
		<div class="card sk-card">
			<div class="sk sk-line w90"></div>
			<div class="sk sk-line w60"></div>
			<div class="sk sk-line w80"></div>
		</div>
		<span class="sr-only">{t('home.loading', lang)}</span>
	</div>
{:else if !payload && (status === 'error' || status === 'offline')}
	<div class="home">
		<div class="card state">
			<div class="state-title">{status === 'error' ? t('home.errorTitle', lang) : t('home.offlineTitle', lang)}</div>
			{#if status === 'offline'}
				<div class="state-text">{t('home.offlineText', lang)}</div>
			{/if}
			<button class="retry-btn" type="button" onclick={() => store.refresh()}>{t('home.retry', lang)}</button>
		</div>
	</div>
{:else if payload}
	{@const heroVisual = getWeatherVisual(payload.current.weatherCode, lang)}
	{@const activeHour = selectedHour}
	{@const activeVisual = activeHour ? getWeatherVisual(activeHour.weatherCode, lang) : heroVisual}
	{@const activeTemp = activeHour ? activeHour.temperature : payload.current.temperature}
	{@const activeApparent = activeHour ? activeHour.apparentTemperature : payload.current.apparentTemperature}
	{@const activeWindSpeed = activeHour ? activeHour.windSpeed : payload.current.windSpeed}
	{@const activeWindDir = activeHour ? activeHour.windDirection : payload.current.windDirection}
	{@const activeTime = activeHour ? activeHour.time : payload.current.time}
	{@const activeDayNight = dayNightFor(activeTime)}
	<div class="home">
		<PullToRefresh state={ptr.state} distance={ptr.distance} {lang} />

		{#if isExpired || !isCurrentHour}
			<div class="banner" role="status">
				<span>{t(status === 'offline' ? 'home.staleOfflineShown' : 'home.staleShown', lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })}</span>
				<button class="retry-btn" type="button" onclick={() => store.refresh()}>{t('home.update', lang)}</button>
			</div>
		{:else if status === 'error' || status === 'offline'}
			<div class="banner" role="status">
				<span>
					{status === 'error'
						? t('home.staleFailedShown', lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })
						: t('home.staleOfflineShown', lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })}
				</span>
				<button class="retry-btn" type="button" onclick={() => store.refresh()}>{t('home.retry', lang)}</button>
			</div>
		{/if}

		<h1 class="sr-only">{isCurrentHour ? t('home.weatherNowSr', lang) : t('forecast.title', lang)}</h1>

		{#each settings.sectionOrder as secId (secId)}
			{#if settings.visibleSections[secId] !== false}
				{#if secId === 'hero'}
					<div class="hero">
						<Landscape day={activeDayNight} code={activeHour?.weatherCode ?? payload.current.weatherCode} />
						{#if activeHour && nowIso}
							{@const isTomorrow = activeHour.time.slice(0, 10) !== nowIso.slice(0, 10)}
							<div class="scrubber-badge">
								<span class="scrubber-label">
									{isTomorrow
										? t('scrubber.forecastForTomorrow', lang, { time: formatHour(activeHour.time) })
										: t('scrubber.forecastFor', lang, { time: formatHour(activeHour.time) })}
								</span>
								<button
									type="button"
									class="scrubber-reset-btn"
									onclick={() => (selectedHourTime = null)}
								>
									{t('scrubber.resetNow', lang)}
								</button>
							</div>
						{/if}

						<div class="hero-temp" class:triple={formatTemp(activeTemp).length > 4}>{formatTemp(activeTemp)}<span class="hero-unit">{settings.tempUnit === 'fahrenheit' ? 'F' : 'C'}</span></div>
						<div class="hero-label">
							<WeatherIcon name={iconName(activeVisual, activeDayNight)} size={40} />
							{activeVisual.label}
						</div>
						<div class="hero-feels">{t('home.feelsLike', lang, { temp: formatTemp(activeApparent) })}</div>
						<div class="hero-secondary">
							<span>{activeWindDir != null ? t('home.wind', lang, { speed: formatWindSpeed(activeWindSpeed, lang), dir: formatWindDirection(activeWindDir, lang) }) : formatWindSpeed(activeWindSpeed, lang)}</span>
							{#if !activeHour}
								<span>{t('home.pressure', lang, { pressure: formatPressure(payload.current.pressureHpa, lang) })}</span>
							{:else if activeHour.precipitationProbability != null}
								<span>{t('home.precipProbability', lang)}: {activeHour.precipitationProbability}%</span>
							{/if}
						</div>
					</div>
				{:else if secId === 'alerts'}
					{#if activeAlert && !isExpired && (activeAlert.type !== 'precipitation' || !settings.visibleSections.precipHeuristic || !precipCard)}
						<WeatherAlertCard
							alert={activeAlert}
							ondismiss={() => alertsStore.dismissAlert(activeAlert.id)}
						/>
					{/if}
				{:else if secId === 'marine'}
					{#if !activeHour && marineData?.seaTemperature !== null && marineData?.seaTemperature !== undefined}
						<div class="marine-section">
							<MarineBadge marine={marineData} {lang} />
						</div>
					{/if}
				{:else if secId === 'precipHeuristic'}
					{#if precipCard}
						<a class="card precip" href={base + '/map/'}>
							<div class="precip-header">
								<div class="precip-title">{t('home.next2Hours', lang)}</div>
								<div class="precip-map-link">{t('home.showOnMap', lang)}</div>
							</div>
							<div class="precip-text">{precipCard}</div>
						</a>
					{/if}
				{:else if secId === 'metrics' && !isExpired}
					<div class="card metrics" role="group" aria-label={t('home.metricsTitle', lang)}>
						{#if activeHour}<strong class="metric-heading">{t('home.weatherNowSr', lang)}</strong>{/if}
						<div class="metric">
							<span class="metric-label">{t('home.uvIndex', lang)}</span>
							<span class="metric-value">{uvToday != null ? Math.round(uvToday) : '—'}</span>
						</div>
						<div class="metric">
							<span class="metric-label">{t('home.humidity', lang)}</span>
							<span class="metric-value">{payload.current.humidity}%</span>
						</div>
						<div class="metric">
							<span class="metric-label">{t('home.dewPoint', lang)}</span>
							<span class="metric-value">
								{payload.current.dewPoint != null ? formatTemp(payload.current.dewPoint) : '—'}
							</span>
						</div>
						<div class="metric">
							<span class="metric-label">{t('home.airQuality', lang)}</span>
							<span class="metric-value">{aqi != null ? Math.round(aqi) : '—'}</span>
						</div>
					</div>
				{:else if secId === 'hourlyRail'}
					{#if !isExpired && railHours.length > 0}
						<div class="card rail">
							<h2>{t('home.hourlyForecast', lang)}</h2>
							<div class="rail-scroll" role="group" aria-label={t('home.hourlyForecast', lang)}>
								{#each railHours as h, i}
									{@const current = isCurrentHour && i === 0}
									{@const v = current ? heroVisual : getWeatherVisual(h.weatherCode, lang)}
									{@const prob = current ? null : h.precipitationProbability}
									{@const day = current ? dayNightFor(payload.current.time) : dayNightFor(h.time)}
									{@const isNewDay = i > 0 && h.time.slice(0, 10) !== railHours[i - 1].time.slice(0, 10)}
									{#if isNewDay}
										<div class="rail-date-divider" role="separator" aria-label={formatRailDateBadge(h.time.slice(0, 10), nowIso, lang)}>
											<span class="date-divider-badge">{formatRailDateBadge(h.time.slice(0, 10), nowIso, lang)}</span>
										</div>
									{/if}
									<button
										type="button"
										class="rail-cell"
										class:current={current && !selectedHourTime}
										class:selected={selectedHourTime === h.time}
										aria-pressed={current ? !selectedHourTime : selectedHourTime === h.time}
										onkeydown={(e) => {
											if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
											e.preventDefault();
											const buttons = e.currentTarget.parentElement?.querySelectorAll('button');
											buttons?.[i + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus();
										}}
										onpointerdown={onCellPointerDown}
										onclick={(e) => handleCellSelect(h.time, current, e)}
									>
										<span class="cell-time">{current ? t('home.now', lang) : formatHour(h.time)}</span>
										<WeatherIcon name={iconName(v, day)} size={36} />
										<span class="sr-only">{v.label}</span>
										<span class="cell-temp">{formatTemp(current ? payload.current.temperature : h.temperature)}</span>
										{#if prob != null && prob >= 10}
											<span class="cell-precip">{prob}%<span class="sr-only"> {t('home.precipProbability', lang)}</span></span>
										{/if}
									</button>
								{/each}
							</div>
						</div>
					{/if}
				{:else if secId === 'precipChart'}
					{#if !isExpired && railHours.length > 0 && hasPrecipData}
						<PrecipitationChart hours={chartHours} {lang} />
					{/if}
				{:else if secId === 'airQuality' && !isExpired}
					<AirQualityCard data={airQualityData} status={airQualityStatus} {lang} />
				{:else if secId === 'astronomy'}
					{#if todayDay}
						<AstronomyCard
							sunrise={todayDay.sunrise}
							sunset={todayDay.sunset}
							nextSunrise={payload.daily.find(d => d.date > todayDay.date)?.sunrise}
							timezone={payload.timezone}
							latitude={location.current.latitude}
							{lang}
						/>
					{/if}
				{:else if secId === 'today'}
					{#if todayDay}
						{@const todayVisual = getWeatherVisual(todayDay.weatherCode, lang)}
						<div class="card today">
							<div class="today-main">
								<div class="today-text">
									<div class="today-title">{t('home.today', lang)}</div>
									<div class="today-temps">
										{t('home.dayAndNight', lang, { day: formatTemp(todayDay.temperatureMax), night: formatTemp(todayDay.temperatureMin) })}
									</div>
									{#if todayDay.precipitationSum != null && todayDay.precipitationSum < 1}
										<div class="today-note">{t('home.noSignificantPrecip', lang)}</div>
									{/if}
								</div>
								<div class="today-icon">
									<WeatherIcon name={todayVisual.iconDay} size={56} />
									<span class="sr-only">{todayVisual.label}</span>
								</div>
							</div>
						</div>
					{/if}
				{:else if secId === 'dailyForecast'}
					{#if previewDays.length > 0}
						<div class="card daily">
							<div class="daily-header-row">
								<h2>
									<button
										type="button"
										class="daily-heading-btn"
										aria-expanded={showScaleHelp}
										aria-controls="weekly-scale-help"
										onclick={() => (showScaleHelp = !showScaleHelp)}
									>
										<span>{t('sections.dailyForecast', lang)}</span>
										<span class="daily-info-icon" aria-hidden="true">i</span>
									</button>
								</h2>
							</div>
							{#if showScaleHelp}
								<p id="weekly-scale-help" class="daily-scale-help">
									{t('home.weeklyScaleHint', lang, { min: formatTemp(coldest), max: formatTemp(hottest) })}
								</p>
							{/if}
							<div class="daily-cols" aria-hidden="true">
								<span class="daily-col-min">{t('home.minShort', lang)}</span>
								<span></span>
								<span class="daily-col-max">{t('home.maxShort', lang)}</span>
							</div>
							{#each previewDays as d}
								{@const dv = getWeatherVisual(d.weatherCode, lang)}
								{@const bar = getRangeBarGeometry(d.temperatureMin, d.temperatureMax, coldest, hottest)}
								<div class="day-row">
									<span class="day-label">{formatDayShort(d.date, lang)}</span>
									<div class="day-icon">
										<WeatherIcon name={dv.iconDay} size={32} />
										<span class="sr-only">{dv.label}</span>
									</div>
									<span class="day-precip">
										{#if d.precipitationProbabilityMax != null && d.precipitationProbabilityMax >= 10}
											{d.precipitationProbabilityMax}%<span class="sr-only"> {t('home.precipProbability', lang)}</span>
										{/if}
									</span>
									<span class="day-low"><span class="sr-only">{t('forecast.nightMin', lang)} </span>{formatTemp(d.temperatureMin)}</span>
									<div class="range" aria-hidden="true">
										{#if bar.singlePoint && hottest === coldest}
											<div
												class="range-fill"
												style:background={getTempColor(d.temperatureMin)}
												style:clip-path="inset(0 0% 0 0% round 999px)"
											></div>
										{:else if bar.singlePoint}
											<span
												class="range-dot"
												style:left={`${bar.leftPct}%`}
												style:background={getTempColor(d.temperatureMin)}
											></span>
										{:else}
											<div
												class="range-fill"
												style:background={weeklyGradient}
												style:clip-path={`inset(0 ${bar.rightPct}% 0 ${bar.leftPct}% round 999px)`}
											></div>
										{/if}
									</div>
									<span class="day-high"><span class="sr-only">{t('forecast.dayMax', lang)} </span>{formatTemp(d.temperatureMax)}</span>
								</div>
							{/each}
							<a class="daily-link" href={base + '/forecast/?view=daily'}>{t('home.forecast10Days', lang)}</a>
						</div>
					{/if}
				{/if}
			{/if}
		{/each}
	</div>
{/if}

<style>
	.home {
		position: relative;
		display: grid;
		gap: var(--space-4);
		max-width: 100%;
		min-width: 0;
	}

	/* ---------- skeleton ---------- */
	.sk {
		background: var(--divider);
		border-radius: 8px;
		animation: sk-pulse 1.2s ease-in-out infinite;
	}

	@keyframes sk-pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.45;
		}
	}

	.sk-temp {
		width: 120px;
		height: 68px;
		margin-bottom: var(--space-2);
	}

	.sk-line {
		height: 16px;
		margin-top: var(--space-2);
	}

	.w40 {
		width: 40%;
	}
	.w50 {
		width: 50%;
	}
	.w60 {
		width: 60%;
	}
	.w70 {
		width: 70%;
	}
	.w80 {
		width: 80%;
	}
	.w90 {
		width: 90%;
	}

	.sk-card {
		overflow: hidden;
		padding: var(--space-4);
	}

	.sk-rail {
		display: flex;
		gap: var(--space-3);
		margin-top: var(--space-5);
	}

	.sk-cell {
		flex: 0 0 60px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-2);
	}

	.sk-block {
		width: 32px;
		height: 32px;
		border-radius: 50%;
	}

	.sk-block.sm {
		width: 44px;
		height: 12px;
		border-radius: 6px;
	}

	/* ---------- states ---------- */
	.state {
		padding: var(--space-7) var(--space-5);
		text-align: center;
	}

	.state-title {
		font-size: 17px;
		font-weight: 600;
	}

	.state-text {
		color: var(--text-secondary);
		font-size: 15px;
		margin-top: var(--space-1);
		margin-bottom: var(--space-5);
	}

	.state .retry-btn {
		margin-top: var(--space-5);
	}

	.banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-control);
		background: #fff7ed;
		border: 1px solid #fed7aa;
		color: #7c2d12;
		font-size: 14px;
	}

	:global([data-theme='dark']) .banner {
		background: rgba(249, 115, 22, 0.15);
		border-color: rgba(249, 115, 22, 0.35);
		color: #fdba74;
	}

	.retry-btn {
		flex-shrink: 0;
		min-height: 44px;
		padding: 0 var(--space-4);
		border: none;
		border-radius: var(--radius-control);
		background: var(--accent);
		color: #fff;
		font-size: 14px;
		font-weight: 600;
	}

	.retry-btn:active {
		opacity: 0.85;
	}

	/* ---------- hero ---------- */
	.hero {
		position: relative;
		isolation: isolate;
		border-radius: calc(var(--radius-card) + 4px);
		overflow: hidden;
		background: var(--bg-card);
		padding: var(--space-5);
		color: white;
		text-shadow: 0 1px 5px #0e294c85;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
	}

	.scrubber-badge {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		background: #102e4c;
		border-radius: var(--radius-control);
		padding-inline: 12px;
		margin-bottom: var(--space-3);
		animation: fadeIn 0.2s ease;
	}

	.scrubber-label {
		font-size: 13px;
		font-weight: 600;
	}

	.scrubber-reset-btn {
		min-height: 44px;
		background: none;
		border: none;
		color: inherit;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
		padding: 2px 6px;
		border-radius: 6px;
		transition: background 0.15s ease;
	}

	.scrubber-reset-btn:hover {
		background: rgba(59, 130, 246, 0.15);
	}

	@keyframes fadeIn {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.hero-temp {
		font-size: clamp(60px, 19vw, 5.6rem);
		font-weight: 350;
		line-height: 1;
		letter-spacing: -.055em;
	}
	.hero-temp.triple { font-size: clamp(3rem, 14vw, 4.5rem); }
	.hero-unit { font-size: .34em; font-weight: 500; vertical-align: top; line-height: 1.65; }
	.hero-label {
		display: flex;
		align-items: center;
		line-height: 1.12;
		font-size: 1.2rem;
		font-weight: 600;
		margin-left: -5px;
		gap: 4px;
	}
	.hero-feels { font-size: .96rem; }
	.hero-secondary {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: .84rem;
		font-weight: 500;
		margin-top: 24px;
	}
	.metric-heading { grid-column: 1 / -1; padding: 10px 16px; background: var(--bg-card); }
	h2 {
		font-size: 1.0625rem;
		letter-spacing: -.018em;
		margin: 4px 0 10px;
	}
	.rail h2 { margin-inline: var(--space-4); }
	.range {
		background: var(--surface-control);
		height: 8px;
		border-radius: 999px;
		position: relative;
		overflow: hidden;
	}
	.range-fill {
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.range-dot {
		position: absolute;
		top: 50%;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		transform: translate(-50%, -50%);
	}
	.daily-header-row h2 {
		margin: 0;
	}
	.daily-heading-btn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.daily-info-icon {
		display: inline-grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1px solid var(--text-secondary);
		color: var(--text-secondary);
		font-size: 11px;
		font-weight: 700;
		line-height: 1;
		flex-shrink: 0;
	}
	.daily-scale-help {
		margin: 0 0 8px;
		padding: 8px 12px;
		border-radius: var(--radius-control);
		background: var(--tint);
		color: var(--text-primary);
		font-size: 13px;
		line-height: 1.4;
	}
	.daily-cols {
		display: grid;
		grid-template-columns: minmax(44px, 1fr) 32px 38px auto minmax(26px, 1.2fr) auto;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		font-weight: 600;
		color: var(--text-secondary);
		padding-bottom: 4px;
		border-bottom: 1px solid var(--divider);
	}
	.daily-col-min {
		grid-column: 4;
		min-width: 36px;
		text-align: right;
	}
	.daily-col-max {
		grid-column: 6;
		min-width: 36px;
		text-align: right;
	}
	@media (max-width: 380px) {
		.daily-cols { gap: 4px; }
	}
	@media (min-width: 760px) {
		.home {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 16px;
		}
		.home > :global(*) { grid-column: 1 / -1; }
		.home .hero:has(+ .precip + .rail), .home .daily:has(+ :global(.chart-card + .metrics)) {
			grid-column: 1;
			grid-row: span 2;
		}
		.hero + .precip:has(+ .rail), .hero + .precip + .rail,
		.daily + :global(.chart-card:has(+ .metrics)), .daily + :global(.chart-card + .metrics) {
			grid-column: 2;
		}
		.home :global(.air-quality-card:has(+ .astronomy-card)),
		.home :global(.air-quality-card + .astronomy-card) { grid-column: auto; }
		.hero { padding: 30px; }
	}
	.marine-section {
		display: flex;
	}

	/* ---------- near-term precipitation card ---------- */
	.precip {
		padding: 14px var(--space-4);
		text-decoration: none;
		color: inherit;
		display: block;
	}

	a.precip {
		transition: opacity 0.15s ease, transform 0.15s ease;
	}

	a.precip:active {
		transform: scale(0.99);
		opacity: 0.9;
	}

	.precip-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.precip-title {
		font-size: 15px;
		font-weight: 600;
	}

	.precip-map-link {
		font-size: 13px;
		font-weight: 600;
		color: var(--accent-strong);
	}

	.precip-text {
		font-size: 1rem;
		margin-top: 2px;
	}

	/* ---------- weather details metrics ---------- */
	.metrics {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 1px;
		padding: 0;
		overflow: hidden;
		background: var(--divider);
	}

	.metric {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-3) var(--space-4);
		background: var(--bg-card);
	}

	.metric-label {
		font-size: 13px;
		color: var(--text-secondary);
	}

	.metric-value {
		font-size: 1.6rem;
		font-weight: 600;
	}

	/* ---------- hourly rail ---------- */
	.rail {
		padding: var(--space-3) 0;
		max-width: 100%;
		min-width: 0;
	}

	.rail-scroll {
		position: relative;
		display: flex;
		gap: var(--space-1);
		overflow-x: auto;
		max-width: 100%;
		-webkit-overflow-scrolling: touch;
		scroll-snap-type: x proximity;
		scroll-padding-inline: var(--space-4);
		padding-block: 4px;
		padding-inline: var(--space-4);
		scrollbar-width: thin;
	}

	.rail-scroll::-webkit-scrollbar {
		height: 5px;
	}

	.rail-date-divider {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 var(--space-2);
		margin: var(--space-1) 0;
		border-left: 1px dashed var(--divider);
		border-right: 1px dashed var(--divider);
		background: rgba(0, 0, 0, 0.02);
		border-radius: var(--radius-control);
	}

	:global([data-theme='dark']) .rail-date-divider {
		background: rgba(255, 255, 255, 0.04);
	}

	.date-divider-badge {
		font-size: 12px;
		font-weight: 600;
		color: var(--accent-strong);
		white-space: nowrap;
		padding: 2px 6px;
		border-radius: 4px;
		background: rgba(37, 99, 235, 0.08);
	}

	.rail-cell {
		flex: 0 0 60px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: var(--space-2) 0;
		border-radius: var(--radius-control);
		scroll-snap-align: start;
		background: none;
		border: 1px solid transparent;
		color: inherit;
		cursor: pointer;
		font: inherit;
		transition: transform .15s ease;
	}

	.rail-cell:active { transform: scale(.96); }

	.rail-cell.current {
		background: var(--tint);
	}

	.rail-cell.selected {
		background: var(--accent);
		color: #ffffff;
		border-color: var(--accent-strong);
	}

	.cell-time {
		font-size: 13px;
		color: var(--text-secondary);
	}

	.rail-cell.current .cell-time {
		color: var(--accent-strong);
		font-weight: 600;
	}

	.rail-cell.selected .cell-time {
		color: #ffffff;
		font-weight: 600;
	}

	.cell-temp {
		font-size: 15px;
		font-weight: 600;
	}

	.cell-precip {
		font-size: 12px;
		color: var(--accent-strong);
	}

	.rail-cell.selected .cell-precip {
		color: #ffffff;
		font-weight: 600;
	}

	/* ---------- today card ---------- */
	.today {
		padding: var(--space-4);
	}

	.today-main {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.today-icon {
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}

	.today-title {
		font-size: 17px;
		font-weight: 600;
	}

	.today-temps {
		font-size: 1rem;
		margin-top: 2px;
	}

	.today-note {
		font-size: 13px;
		color: var(--text-secondary);
		margin-top: 2px;
	}

	/* ---------- daily preview ---------- */
	.daily {
		padding: var(--space-2) var(--space-4);
	}

	.day-row {
		display: grid;
		grid-template-columns: minmax(44px, 1fr) 32px 38px auto minmax(26px, 1.2fr) auto;
		align-items: center;
		gap: 6px;
		min-height: 48px;
		border-bottom: 1px solid var(--divider);
		min-width: 0;
	}

	@media (max-width: 380px) {
		.day-row { gap: 4px; }
		.day-high, .day-low { font-size: 14px; }
		.precip-header { flex-wrap: wrap; }
	}

	.day-row:last-of-type {
		border-bottom: none;
	}

	.day-label {
		font-size: 15px;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.day-icon {
		display: grid;
		place-items: center;
	}

	.day-precip {
		font-size: 13px;
		color: var(--accent-strong);
		font-weight: 500;
	}

	.day-high {
		font-size: 15px;
		font-weight: 600;
		min-width: 36px;
		text-align: right;
	}

	.day-low {
		font-size: 15px;
		color: var(--text-secondary);
		min-width: 36px;
		text-align: right;
	}

	.daily-link {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		margin-top: var(--space-1);
		color: var(--accent-strong);
		font-size: 15px;
		font-weight: 500;
		text-decoration: none;
	}
</style>