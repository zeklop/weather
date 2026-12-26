<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { getForecastStore } from '$lib/stores/context';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { t } from '$lib/i18n';
	import WeatherIcon from '$lib/components/WeatherIcon.svelte';
	import { getWeatherVisual, type WeatherVisual } from '$lib/weather/wmo';
	import {
		formatDayAndDate,
		formatDayHeader,
		formatHour,
		formatStaleTime,
		isToday
	} from '$lib/weather/format';
	import { getHourStartIdx, getWallNow } from '$lib/weather/now';
	import {
		formatPrecipMm,
		formatTemp,
		formatWindNumber,
		formatWindSpeed,
		windUnitLabel
	} from '$lib/weather/units';
	import {
		formatWindDirectionDetail,
		windDirectionAngle,
		windDirectionSector
	} from '$lib/weather/direction';
	import { isDay } from '$lib/weather/dayNight';
	import type { DayForecast } from '$lib/types';

	const daily = $derived(page.url.searchParams.get('view') === 'daily' || page.url.hash === '#daily');
	const store = getForecastStore();
	const settings = getSettingsStore();
	const lang = $derived(settings.language);
	const payload = $derived(store.payload);
	const status = $derived(store.status);

	// Minute ticker keeps «Сейчас»/current-hour highlight honest while the SPA
	// stays open across an hour boundary.
	let nowMs = $state(Date.now());
	onMount(() => {
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 60_000);
		return () => clearInterval(id);
	});

	const nowIso = $derived(payload ? getWallNow(payload.timezone, nowMs) : null);

	const rawHourStartIdx = $derived(
		payload && nowIso ? getHourStartIdx(payload.hourly.map((h) => h.time), nowIso) : 0
	);
	const hourStartIdx = $derived(rawHourStartIdx >= 0 ? rawHourStartIdx : 0);

	const hourRows = $derived(payload && rawHourStartIdx >= 0 ? payload.hourly.slice(hourStartIdx, hourStartIdx + 48) : []);
	const dailyRows = $derived(payload && nowIso && rawHourStartIdx >= 0 ? payload.daily.filter(d => d.date >= nowIso.slice(0, 10)).slice(0, 16) : []);
	const isCurrentHour = $derived(
		!!(payload && nowIso && payload.current.time.slice(0, 13) === nowIso.slice(0, 13) && payload.hourly[hourStartIdx]?.time.slice(0, 13) === nowIso.slice(0, 13))
	);
	let openWindKey = $state<string | null>(null);

	function toggleWindDetail(key: string): void {
		openWindKey = openWindKey === key ? null : key;
	}

	const dayByDate = $derived(
		payload ? new Map(payload.daily.map((d) => [d.date, d])) : new Map<string, DayForecast>()
	);

	function iconName(visual: WeatherVisual, day: boolean): string {
		return day ? visual.iconDay : visual.iconNight;
	}

	function dayNightFor(isoTime: string): boolean {
		const d = dayByDate.get(isoTime.slice(0, 10));
		return isDay(isoTime, d?.sunrise ?? null, d?.sunset ?? null).isDay;
	}

	// Day icon at 12:00 wall time; isDay falls back to 07:00–19:00 when
	// sunrise/sunset are missing (polar day/night, provider gap).
	function dayIsDay(d: DayForecast): boolean {
		return isDay(`${d.date}T12:00`, d.sunrise, d.sunset).isDay;
	}

	function precipProbClass(prob: number | null): string {
		if (prob == null) return 'empty';
		if (prob <= 0) return 'zero';
		if (prob < 30) return 'prob-low';
		if (prob < 70) return 'prob-med';
		return 'prob-high';
	}

	function formatUvMax(value: number, language: 'ru' | 'en'): string {
		if (value > 0 && value < 1) {
			const v = value.toFixed(1);
			return language === 'ru' ? v.replace('.', ',') : v;
		}
		return String(Math.round(value));
	}
</script>

{#if !payload && (status === 'idle' || status === 'loading')}
	<div class="forecast" aria-busy="true">
		<div class="sk sk-line w40"></div>
		<div class="card sk-card">
			{#each [1, 2, 3, 4, 5, 6] as _}
				<div class="sk-row">
					<div class="sk sk-block"></div>
					<div class="sk sk-line w30"></div>
				</div>
			{/each}
		</div>
		<div class="sk sk-line w40"></div>
		<div class="card sk-card">
			{#each [1, 2, 3, 4, 5] as _}
				<div class="sk-row">
					<div class="sk sk-block"></div>
					<div class="sk sk-line w50"></div>
				</div>
			{/each}
		</div>
		<span class="sr-only">{t('home.loading', lang)}</span>
	</div>
{:else if !payload && (status === 'error' || status === 'offline')}
	<div class="forecast">
		<div class="card state">
			<div class="state-title">{status === 'error' ? t('home.errorTitle', lang) : t('home.offlineTitle', lang)}</div>
			{#if status === 'offline'}
				<div class="state-text">{t('home.offlineText', lang)}</div>
			{/if}
			<button class="retry-btn" type="button" onclick={() => store.refresh()}>{t('home.retry', lang)}</button>
		</div>
	</div>
{:else if payload}
	<div class="forecast">
		{#if hourRows.length && (status === 'error' || status === 'offline')}
			<div class="banner" role="status">
				<span>
					{status === 'error'
						? t('home.staleFailedShown', lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })
						: t('home.staleOfflineShown', lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })}
				</span>
				<button class="retry-btn" type="button" onclick={() => store.refresh()}>{t('home.retry', lang)}</button>
			</div>
		{/if}

		<h1 class="page-heading">{t('forecast.title', lang)}</h1>

		{#if hourRows.length}
			<nav class="period" aria-label={t('forecast.title', lang)}>
				<a href="?view=hourly" aria-current={!daily ? 'page' : undefined}>{t('forecast.byHour', lang)}</a>
				<a href="?view=daily" aria-current={daily ? 'page' : undefined}>{t('forecast.byDay', lang)}</a>
			</nav>
			<section class:inactive={daily}>
				<h2 class="section-title">{t('forecast.hourlyTitle', lang)}</h2>
				<div class="card hourly">
					<div class="hour-header" aria-hidden="true">
						<span class="col-time">{t('forecast.time', lang)}</span>
						<span class="col-icon" title={t('forecast.weather', lang)}></span>
						<span class="col-temp">{settings.tempUnit === 'fahrenheit' ? '°F' : '°C'}</span>
						<span class="col-precip">{t('forecast.precip', lang)}</span>
						<span class="col-wind">{t('forecast.windWithUnit', lang, { unit: windUnitLabel(lang) })}</span>
					</div>
					{#each hourRows as h, i}
						{@const isNowRow = isCurrentHour && i === 0}
						{@const shown = isNowRow ? payload.current : h}
						{@const v = getWeatherVisual(shown.weatherCode, lang)}
						{@const showDayHeader = i === 0 || h.time.slice(0, 10) !== hourRows[i - 1]?.time.slice(0, 10)}
						{@const windSpeed = typeof shown.windSpeed === 'number' && Number.isFinite(shown.windSpeed) ? shown.windSpeed : null}
						{@const windDir = typeof shown.windDirection === 'number' && Number.isFinite(shown.windDirection) ? shown.windDirection : null}
						{@const isCalm = windSpeed !== null && windSpeed === 0}
						{@const windKey = isNowRow ? 'now' : h.time}
						{@const windDetail = windDir !== null ? formatWindDirectionDetail(windDir, lang) : null}
						{@const windSector = windDir !== null ? windDirectionSector(windDir) : null}
						{#if showDayHeader}
							<div class="day-divider" role="heading" aria-level="3">
								<span>{formatDayHeader(h.time.slice(0, 10), nowIso, lang)}</span>
							</div>
						{/if}
						<div class="hour-row" class:current={isNowRow}>
							<span class="hour-time">{isNowRow ? t('home.now', lang) : formatHour(h.time)}</span>
							<div class="hour-icon">
								<WeatherIcon name={iconName(v, dayNightFor(h.time))} size={32} />
								<span class="sr-only">{v.shortLabel}</span>
							</div>
							<span class="hour-temp">{formatTemp(shown.temperature)}</span>
							{#if isNowRow}
								{@const currentPrecip = typeof shown.precipitation === 'number' && Number.isFinite(shown.precipitation) ? shown.precipitation : null}
								{#if currentPrecip === null}
									<span class="hour-precip empty" title={t('forecast.noData', lang)}>
										<span class="sr-only">{t('forecast.noData', lang)}</span>
										<span aria-hidden="true">–</span>
									</span>
								{:else if currentPrecip === 0}
									<span class="hour-precip dry" title={t('forecast.noPrecipitation', lang)}>
										{t('forecast.dry', lang)}
									</span>
								{:else}
									<span class="hour-precip prob-high" title={formatPrecipMm(currentPrecip, lang)}>
										{formatPrecipMm(currentPrecip, lang)}
									</span>
								{/if}
							{:else}
								{@const prob = h.precipitationProbability}
								{#if prob != null && Number.isFinite(prob)}
									{@const probLabel = `${prob}%`}
									<span class="hour-precip {precipProbClass(prob)}" title={t('forecast.precipProbabilityTitle', lang, { prob: probLabel })}>
										{probLabel}<span class="sr-only"> {t('home.precipProbability', lang)}</span>
									</span>
								{:else}
									<span class="hour-precip empty" title={t('forecast.noData', lang)}>
										<span class="sr-only">{t('forecast.noData', lang)}</span>
										<span aria-hidden="true">–</span>
									</span>
								{/if}
							{/if}
							<span class="hour-wind">
								{#if windSpeed === null}
									<span class="wind-empty" title={t('forecast.noData', lang)}>
										<span class="sr-only">{t('forecast.noData', lang)}</span>
										<span aria-hidden="true">–</span>
									</span>
								{:else if isCalm}
									<span class="wind-calm" title={t('forecast.calm', lang)}>
										{formatWindNumber(windSpeed, lang)}<span class="sr-only"> {windUnitLabel(lang)}, {t('forecast.calm', lang)}</span>
									</span>
								{:else if windDir === null || !windDetail || !windSector}
									<span class="wind-no-dir" title={t('forecast.directionUnknown', lang)}>
										{formatWindNumber(windSpeed, lang)}<span class="sr-only"> {windUnitLabel(lang)}, {t('forecast.directionUnknown', lang)}</span>
									</span>
								{:else}
									<button
										type="button"
										class="wind-btn"
										aria-expanded={openWindKey === windKey}
										aria-label="{formatWindSpeed(windSpeed, lang)}, {windDetail}"
										title={windDetail}
										onclick={() => toggleWindDetail(windKey)}
									>
										<span class="wind-num">{formatWindNumber(windSpeed, lang)}</span>
										<svg
											class="wind-arrow wind-dir-{windSector}"
											viewBox="0 0 16 16"
											width="13"
											height="13"
											aria-hidden="true"
											style:transform="rotate({windDirectionAngle(windDir)}deg)"
										>
											<path
												d="M8 2.2 12.6 12.8 8 10.3 3.4 12.8Z"
												fill="currentColor"
											/>
										</svg>
									</button>
								{/if}
							</span>
							{#if openWindKey === windKey && windDetail && !isCalm}
								<div class="wind-detail" role="status">
									<span class="wind-detail-dot wind-dir-{windSector}" aria-hidden="true"></span>
									<span>{windDetail}</span>
								</div>
							{/if}
						</div>
					{/each}
				</div>

			</section>
			<section class:inactive={!daily}>
				<h2 class="section-title" id="daily">{t('forecast.dailyTitle', lang)}</h2>
				<div class="card daily">
					<div class="daily-header" aria-hidden="true">
						<span class="col-day">{t('forecast.day', lang)}</span>
						<span class="col-icon" title={t('forecast.weather', lang)}></span>
						<span class="col-precip">{t('forecast.precip', lang)}</span>
						<span class="col-temps">{t('forecast.minMax', lang)}</span>
					</div>
					{#each dailyRows as d, di}
						{@const dv = getWeatherVisual(d.weatherCode, lang)}
						{@const today = !!nowIso && isToday(d.date, nowIso)}
						{@const hasProb = d.precipitationProbabilityMax != null}
						{@const hasMm = d.precipitationSum != null && d.precipitationSum > 0}
						{#if di === 10}
							<div class="extended-note" role="note">{t('forecast.extendedAccuracyNote', lang)}</div>
						{/if}
						<div class="day-row">
							<div class="day-meta">
								<span class="day-label" class:today title={today ? t('home.today', lang) : formatDayAndDate(d.date, lang)}>
									{today ? t('home.today', lang) : formatDayAndDate(d.date, lang)}
								</span>
								{#if d.uvIndexMax != null && Number.isFinite(d.uvIndexMax)}
									{@const uvText = formatUvMax(d.uvIndexMax, lang)}
									<span class="day-uv" title={t('forecast.uvMaxSr', lang, { value: uvText })}>
										{t('forecast.uvMax', lang, { value: uvText })}<span class="sr-only"> ({t('forecast.uvMaxSr', lang, { value: uvText })})</span>
									</span>
								{/if}
							</div>
							<div class="day-icon">
								<WeatherIcon name={iconName(dv, dayIsDay(d))} size={32} />
								<span class="sr-only">{dv.shortLabel}</span>
							</div>
							<div class="day-precip">
								{#if hasProb || hasMm}
									<div class="day-precip-box">
										{#if hasProb}
											<span class="precip-prob">{d.precipitationProbabilityMax}%<span class="sr-only"> {t('home.precipProbability', lang)}</span></span>
										{/if}
										{#if hasMm && d.precipitationSum != null}
											<span class="precip-mm">{formatPrecipMm(d.precipitationSum, lang)}</span>
										{/if}
									</div>
								{:else}
									<span class="day-precip-empty" title={t('forecast.noData', lang)}>
										<span class="sr-only">{t('forecast.noData', lang)}</span>
										<span aria-hidden="true">–</span>
									</span>
								{/if}
							</div>
							<div class="day-temps">
								<span class="day-high" title={t('forecast.dayMax', lang)}>{formatTemp(d.temperatureMax)}</span>
								<span class="day-sep" aria-hidden="true">/</span>
								<span class="day-low" title={t('forecast.nightMin', lang)}>{formatTemp(d.temperatureMin)}</span>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{:else}
			<div class="card state" role="status">
				<div class="state-title">{t('forecast.expired', lang)}</div>
				<p class="state-text">{t(status === 'offline' ? 'home.staleOfflineShown' : 'home.staleShown',
					lang, { time: formatStaleTime(payload.current.time, nowIso, lang) })}</p>
				<div>{formatTemp(payload.current.temperature)}{settings.tempUnit === 'fahrenheit' ? 'F' : 'C'} · {getWeatherVisual(payload.current.weatherCode, lang).label}</div>
				<button class="retry-btn" type="button" disabled={store.refreshing} onclick={() => store.refresh()}>{t('header.refresh', lang)}</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.period {
		display: flex;
		background: var(--surface-control);
		border-radius: 26px;
		padding: 4px;
	}
	@media (prefers-contrast: more) {
		.period {
			border: 1px solid var(--text-primary);
		}
		.period a[aria-current] {
			border: 1px solid var(--text-primary);
		}
	}
	.period a {
		flex: 1;
		display: grid;
		place-items: center;
		color: var(--text-secondary);
		font-size: .94rem;
		font-weight: 600;
		text-decoration: none;
		min-height: 44px;
		border-radius: 24px;
	}
	.period a[aria-current] {
		background: var(--bg-card);
		box-shadow: var(--floating-shadow);
		color: var(--text-primary);
	}
	.page-heading { margin: 0; }
	section { min-width: 0; }
	@media (max-width: 1119px) {
		.inactive, .section-title { display: none; }
	}
	@media (min-width: 1120px) {
		.period { display: none; }
		.forecast:has(section) { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
		.page-heading, .banner { grid-column: 1 / -1; }
	}
	.forecast {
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

	.sk-line {
		height: 16px;
	}

	.w30 {
		width: 30%;
	}
	.w40 {
		width: 40%;
	}
	.w50 {
		width: 50%;
	}

	.sk-card {
		padding: var(--space-2) var(--space-4);
	}

	.sk-row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 49px;
		border-bottom: 1px solid var(--divider);
	}

	.sk-row:last-child {
		border-bottom: none;
	}

	.sk-block {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		flex-shrink: 0;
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

	/* ---------- sections ---------- */
	.section-title {
		margin: 0 0 12px;
		font-size: 17px;
		font-weight: 600;
	}

	/* ---------- hourly table ---------- */
	.hourly {
		padding: var(--space-2) var(--space-4);
		max-width: 100%;
		min-width: 0;
	}

	.hour-header {
		display: grid;
		grid-template-columns: minmax(46px, 1fr) 34px minmax(38px, .7fr) minmax(48px, 1fr) minmax(66px, 1.15fr);
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--divider);
		font-size: 12px;
		font-weight: 500;
		color: var(--text-secondary);
		min-width: 0;
	}

	.hour-header .col-time {
		text-align: left;
	}
	.hour-header .col-icon {
		text-align: center;
	}
	.hour-header .col-temp {
		text-align: left;
	}
	.hour-header .col-precip {
		text-align: right;
	}
	.hour-header .col-wind {
		text-align: right;
		white-space: nowrap;
	}

	.day-divider {
		position: sticky;
		top: calc(66px + env(safe-area-inset-top));
		z-index: 2;
		background: var(--bg-card);
		backdrop-filter: blur(8px);
		padding: var(--space-3) 0 var(--space-2);
		font-size: 14px;
		font-weight: 600;
		color: var(--text-primary);
		border-bottom: 1px solid var(--divider);
	}

	.hour-row {
		display: grid;
		grid-template-columns: minmax(46px, 1fr) 34px minmax(38px, .7fr) minmax(48px, 1fr) minmax(66px, 1.15fr);
		align-items: center;
		gap: var(--space-2);
		min-height: 49px;
		border-bottom: 1px solid var(--divider);
		min-width: 0;
	}

	.hour-row:last-child {
		border-bottom: none;
	}

	.hour-row.current {
		background: var(--tint);
		margin-inline: calc(var(--space-4) * -1);
		padding-inline: var(--space-4);
	}

	.hour-time {
		font-size: .875rem;
		color: var(--text-secondary);
	}

	.hour-row.current .hour-time {
		color: var(--accent-strong);
		font-weight: 600;
	}

	.hour-icon {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.hour-temp {
		font-size: 1rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.hour-precip {
		font-size: .875rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.hour-precip.empty,
	.hour-precip.dry,
	.hour-precip.zero {
		color: var(--text-secondary);
	}

	.hour-precip.prob-low {
		color: color-mix(in srgb, var(--accent-strong) 72%, var(--text-secondary));
		font-weight: 500;
	}

	.hour-precip.prob-med {
		color: var(--accent-strong);
		font-weight: 600;
	}

	.hour-precip.prob-high {
		color: var(--accent-strong);
		font-weight: 700;
	}

	.hour-wind {
		font-size: 14px;
		text-align: right;
		color: var(--text-primary);
		font-variant-numeric: tabular-nums;
		display: flex;
		justify-content: flex-end;
		align-items: center;
	}

	.wind-empty,
	.wind-calm,
	.wind-no-dir {
		color: var(--text-secondary);
		padding-inline: 2px;
	}

	.wind-btn {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 4px;
		min-height: 36px;
		padding: 0 2px;
		border: none;
		background: transparent;
		color: var(--text-primary);
		font: inherit;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
		border-radius: 8px;
		white-space: nowrap;
	}

	.wind-arrow {
		flex-shrink: 0;
		display: block;
	}

	.wind-dir-n { color: #1d4ed8; }
	.wind-dir-ne, .wind-dir-nw { color: #0284c7; }
	.wind-dir-e, .wind-dir-w { color: #0f766e; }
	.wind-dir-se, .wind-dir-sw { color: #c2410c; }
	.wind-dir-s { color: #d9485f; }

	:global([data-theme='dark']) .wind-dir-n { color: #60a5fa; }
	:global([data-theme='dark']) .wind-dir-ne, :global([data-theme='dark']) .wind-dir-nw { color: #38bdf8; }
	:global([data-theme='dark']) .wind-dir-e, :global([data-theme='dark']) .wind-dir-w { color: #2dd4bf; }
	:global([data-theme='dark']) .wind-dir-se, :global([data-theme='dark']) .wind-dir-sw { color: #fb923c; }
	:global([data-theme='dark']) .wind-dir-s { color: #fb7185; }

	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme='light'])) .wind-dir-n { color: #60a5fa; }
		:global(:root:not([data-theme='light'])) .wind-dir-ne, :global(:root:not([data-theme='light'])) .wind-dir-nw { color: #38bdf8; }
		:global(:root:not([data-theme='light'])) .wind-dir-e, :global(:root:not([data-theme='light'])) .wind-dir-w { color: #2dd4bf; }
		:global(:root:not([data-theme='light'])) .wind-dir-se, :global(:root:not([data-theme='light'])) .wind-dir-sw { color: #fb923c; }
		:global(:root:not([data-theme='light'])) .wind-dir-s { color: #fb7185; }
	}

	.wind-detail {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		padding: 0 2px 8px;
		font-size: 12px;
		color: var(--text-secondary);
	}

	.wind-detail-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: currentColor;
		flex-shrink: 0;
	}

	.extended-note {
		padding: 10px 0 8px;
		border-bottom: 1px solid var(--divider);
		font-size: 12px;
		color: var(--text-secondary);
	}

	/* ---------- daily table ---------- */
	.daily {
		padding: var(--space-2) var(--space-4);
		max-width: 100%;
		min-width: 0;
	}

	.daily-header {
		display: grid;
		grid-template-columns: minmax(73px, 1fr) 36px minmax(45px, 1fr) minmax(76px, auto);
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--divider);
		font-size: 12px;
		font-weight: 500;
		color: var(--text-secondary);
		min-width: 0;
	}

	.daily-header .col-day {
		text-align: left;
	}
	.daily-header .col-icon {
		text-align: center;
	}
	.daily-header .col-precip {
		text-align: right;
	}
	.daily-header .col-temps {
		text-align: right;
	}

	.day-row {
		display: grid;
		grid-template-columns: minmax(73px, 1fr) 36px minmax(45px, 1fr) minmax(76px, auto);
		align-items: center;
		gap: var(--space-2);
		min-height: 48px;
		border-bottom: 1px solid var(--divider);
		min-width: 0;
	}

	.day-row:last-child {
		border-bottom: none;
	}

	.day-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.2;
	}

	.day-label {
		font-size: 14px;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.day-uv {
		font-size: 11px;
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.day-label.today {
		color: var(--accent-strong);
		font-weight: 600;
	}

	.day-icon {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.day-precip {
		min-width: 0;
		display: flex;
		justify-content: flex-end;
	}

	.day-precip-box {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.2;
	}

	.precip-prob {
		font-size: .875rem;
		font-weight: 500;
		color: var(--accent-strong);
	}

	.precip-mm {
		font-size: 11px;
		color: var(--text-secondary);
	}

	.day-precip-empty {
		font-size: .875rem;
		color: var(--text-secondary);
		text-align: right;
	}

	.day-temps {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-1);
		text-align: right;
		font-size: 15px;
		font-variant-numeric: tabular-nums;
	}

	.day-low {
		color: var(--text-secondary);
		font-weight: 500;
	}

	.day-sep {
		color: var(--text-secondary);
		font-size: 12px;
	}

	.day-high {
		color: var(--text-primary);
		font-weight: 600;
	}
	@media (max-width: 420px) {
		.hourly, .daily { padding-inline: 8px; }
		.hour-row, .hour-header, .day-row, .daily-header { column-gap: 2px; }
		.day-precip { padding-right: 6px; }
		.col-icon { visibility: hidden; overflow: hidden; }
		.hour-row.current { margin-inline: -8px; padding-inline: 8px; }
		.hour-wind, .day-temps { font-size: .875rem; white-space: nowrap; }
	}
</style>