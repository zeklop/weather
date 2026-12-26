<script lang="ts">
	import type { CurrentWeather, HourForecast } from '$lib/types';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { t } from '$lib/i18n';
	import { formatHour } from '$lib/weather/format';
	import { buildPressureSummary } from '$lib/weather/pressure';
	import {
		formatPressure,
		formatPressureDelta,
		STANDARD_PRESSURE_HPA
	} from '$lib/weather/units';

	interface Props {
		current: CurrentWeather;
		hourly: HourForecast[];
		lang?: 'ru' | 'en';
	}

	let { current, hourly = [], lang: propLang }: Props = $props();

	const settings = getSettingsStore();
	const lang = $derived(propLang ?? settings.language);
	let expanded = $state(false);
	const detailsId = 'pressure-details';

	const width = 360;
	const height = 132;
	const padding = { top: 18, right: 14, bottom: 24, left: 14 };

	const summary = $derived(
		buildPressureSummary(
			{ time: current.time, pressureHpa: current.pressureHpa },
			hourly,
			{ width, height, padding }
		)
	);

	const currentLabel = $derived(formatPressure(summary.currentHpa, lang));
	const standardLabel = $derived(formatPressure(STANDARD_PRESSURE_HPA, lang));
	const deltaLabel = $derived(
		summary.delta6hHpa !== null ? formatPressureDelta(summary.delta6hHpa, lang) : null
	);
	const trendLabel = $derived(
		summary.trend === 'rising'
			? t('home.pressureRising', lang)
			: summary.trend === 'falling'
				? t('home.pressureFalling', lang)
				: summary.trend === 'steady'
					? t('home.pressureSteady', lang)
					: null
	);

	const chartAriaLabel = $derived(
		trendLabel && deltaLabel
			? t('home.pressureChartAriaWithTrend', lang, {
					current: currentLabel,
					trend: trendLabel,
					delta: deltaLabel,
					standard: standardLabel
				})
			: t('home.pressureChartAria', lang, {
					current: currentLabel,
					standard: standardLabel
				})
	);

	const standardTextY = $derived(
		summary.standardY > padding.top + 14 ? summary.standardY - 5 : summary.standardY + 12
	);
</script>

<section class="card pressure-card" aria-label={t('home.pressureTitle', lang)}>
	<button
		type="button"
		class="pressure-toggle"
		aria-expanded={expanded}
		aria-controls={detailsId}
		onclick={() => (expanded = !expanded)}
	>
		<span class="pressure-row-main">
			<span class="pressure-title">{t('home.pressureTitle', lang)}</span>
			<span class="pressure-summary">
				<span class="pressure-current">{currentLabel}</span>
				{#if trendLabel && deltaLabel}
					<span class="pressure-trend trend-{summary.trend}" title="{trendLabel} · {t('home.pressureChange6h', lang, { delta: deltaLabel })}">
						<svg
							class="trend-icon"
							viewBox="0 0 16 16"
							width="14"
							height="14"
							aria-hidden="true"
						>
							{#if summary.trend === 'rising'}
								<path d="M3 12 12.5 3.5M12.5 3.5H6.5M12.5 3.5V9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
							{:else if summary.trend === 'falling'}
								<path d="M3 4 12.5 12.5M12.5 12.5H6.5M12.5 12.5V6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
							{:else}
								<path d="M2.5 8H13.5M10 4.5 13.5 8 10 11.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
							{/if}
						</svg>
						<span class="sr-only">{trendLabel} · {t('home.pressureChange6h', lang, { delta: deltaLabel })}</span>
					</span>
				{/if}
			</span>
		</span>
		<svg
			class="pressure-chevron"
			class:open={expanded}
			viewBox="0 0 16 16"
			width="14"
			height="14"
			aria-hidden="true"
		>
			<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	</button>

	{#if expanded}
		<div id={detailsId} class="pressure-details">
			<div class="pressure-meta">
				{#if trendLabel && deltaLabel}
					<span class="pressure-trend trend-{summary.trend}">
						<span>{trendLabel}</span>
						<span class="pressure-sep" aria-hidden="true">·</span>
						<span class="pressure-delta">{t('home.pressureChange6h', lang, { delta: deltaLabel })}</span>
					</span>
				{:else if summary.hasHistory}
					<span class="pressure-muted">{t('home.pressureNo6hData', lang)}</span>
				{/if}
				<span class="pressure-ref">{t('home.pressureStandardRef', lang, { value: standardLabel })}</span>
			</div>

			{#if summary.hasHistory}
				<div class="pressure-chart-wrap">
					<svg
						class="pressure-svg"
						viewBox="0 0 {width} {height}"
						role="img"
						aria-label={chartAriaLabel}
						preserveAspectRatio="xMidYMid meet"
					>
						<line
							class="ref-line"
							x1={padding.left}
							x2={width - padding.right}
							y1={summary.standardY}
							y2={summary.standardY}
							stroke-dasharray="4 4"
						/>
						<text class="ref-label" x={padding.left} y={standardTextY}>
							{standardLabel}
						</text>

						<line
							class="now-line"
							x1={summary.nowX}
							x2={summary.nowX}
							y1={padding.top}
							y2={height - padding.bottom}
							stroke-dasharray="2 3"
						/>

						{#each summary.segments as d}
							<path class="pressure-line" {d} fill="none" />
						{/each}

						<circle class="now-dot" cx={summary.nowX} cy={summary.nowY} r="4.5" />

						<text class="axis-label" x={padding.left} y={height - 6} text-anchor="start">
							{t('home.pressure24hAgo', lang)}
						</text>
						<text class="axis-label" x={width / 2} y={height - 6} text-anchor="middle">
							{formatHour(summary.windowMidIso)}
						</text>
						<text class="axis-label axis-now" x={width - padding.right} y={height - 6} text-anchor="end">
							{t('home.pressureNow', lang)}
						</text>
					</svg>
				</div>
			{:else}
				<p class="pressure-empty">{t('home.pressureNoHistory', lang)}</p>
			{/if}
		</div>
	{/if}
</section>

<style>
	.pressure-card {
		padding: 0;
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		align-self: start;
	}

	.pressure-toggle {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		column-gap: var(--space-2);
		width: 100%;
		min-height: 58px;
		padding: 10px var(--space-4);
		border: none;
		border-radius: inherit;
		background: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}

	.pressure-row-main {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 2px var(--space-2);
		min-width: 0;
	}

	@media (max-width: 360px) {
		.pressure-toggle {
			padding-inline: 12px;
			column-gap: 6px;
		}
		.pressure-row-main {
			column-gap: 6px;
		}
	}

	.pressure-title {
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: -0.018em;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.pressure-summary {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		flex-wrap: nowrap;
		margin-inline-start: auto;
		min-width: 0;
	}

	.pressure-current {
		font-size: 1rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		color: var(--text-primary);
		white-space: nowrap;
	}

	.pressure-chevron {
		flex-shrink: 0;
		color: var(--text-secondary);
		transition: transform 0.2s ease;
	}

	.pressure-chevron.open {
		transform: rotate(180deg);
	}

	.pressure-details {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 0 var(--space-4) var(--space-4);
	}

	.pressure-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		flex-wrap: wrap;
		font-size: 13px;
		color: var(--text-secondary);
	}

	.pressure-trend {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 13px;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		color: var(--text-primary);
		white-space: nowrap;
	}

	.pressure-trend.trend-rising .trend-icon {
		color: #0284c7;
	}

	.pressure-trend.trend-falling .trend-icon {
		color: #d97706;
	}

	.pressure-trend.trend-steady .trend-icon {
		color: var(--text-secondary);
	}

	:global([data-theme='dark']) .pressure-trend.trend-rising .trend-icon {
		color: #38bdf8;
	}

	:global([data-theme='dark']) .pressure-trend.trend-falling .trend-icon {
		color: #fbbf24;
	}

	.trend-icon {
		flex-shrink: 0;
	}

	.pressure-delta {
		color: var(--text-secondary);
		font-weight: 500;
	}

	.pressure-sep {
		color: var(--text-secondary);
	}

	.pressure-muted,
	.pressure-ref {
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.pressure-chart-wrap {
		width: 100%;
		min-width: 0;
		margin-top: 2px;
	}

	.pressure-svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}

	.ref-line {
		stroke: var(--text-secondary);
		stroke-opacity: 0.55;
		stroke-width: 1;
	}

	.ref-label {
		fill: var(--text-secondary);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.now-line {
		stroke: var(--accent-strong);
		stroke-opacity: 0.35;
		stroke-width: 1;
	}

	.pressure-line {
		stroke: var(--accent-strong);
		stroke-width: 2.25;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.now-dot {
		fill: var(--accent-strong);
		stroke: var(--bg-card);
		stroke-width: 2;
	}

	.axis-label {
		fill: var(--text-secondary);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.axis-now {
		fill: var(--text-primary);
		font-weight: 600;
	}

	.pressure-empty {
		margin: 4px 0 0;
		font-size: 14px;
		color: var(--text-secondary);
	}
</style>
