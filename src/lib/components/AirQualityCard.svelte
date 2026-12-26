<script lang="ts">
	import { t } from '$lib/i18n';
	import type { Language } from '$lib/i18n/translations';
	import type { AirQualityData, PollenLevels, Pollutants } from '$lib/types';
	import { hasAnyAirQualityData } from '$lib/api/airQuality';
	import {
		getAqiCategory,
		getAqiColor,
		getDominantAllergen,
		getPollenCategory,
		getPollutantCategory,
		type AqiCategory,
		type MetricCategory,
		type PollenCategory
	} from '$lib/weather/airQualityUtils';

	interface Props {
		data: AirQualityData | null;
		lang: Language;
		status?: 'loading' | 'loaded' | 'empty' | 'error';
	}

	const { data, lang, status }: Props = $props();

	let isExpanded = $state(false);

	const effectiveStatus = $derived(
		status ?? (data && hasAnyAirQualityData(data) ? 'loaded' : 'empty')
	);
	const hasAqi = $derived(data?.aqi !== null && data?.aqi !== undefined);
	const aqi = $derived(data?.aqi ?? null);
	const category = $derived<AqiCategory | null>(getAqiCategory(aqi));
	const aqiColor = $derived(getAqiColor(category));
	const categoryLabel = $derived(category ? t(`airQualityDetails.${category}`, lang) : '—');

	const dominantAllergen = $derived.by(() => {
		if (!data || !data.hasPollenCoverage) return null;
		return getDominantAllergen(data.pollen);
	});

	const activePollenCount = $derived.by(() => {
		if (!data || !data.hasPollenCoverage) return 0;
		return Object.values(data.pollen).filter((v) => typeof v === 'number' && v > 0).length;
	});

	// Pollutants list definition
	const pollutantList: Array<{ key: keyof Pollutants; isCo?: boolean }> = [
		{ key: 'pm2_5' },
		{ key: 'pm10' },
		{ key: 'nitrogenDioxide' },
		{ key: 'ozone' },
		{ key: 'sulphurDioxide' },
		{ key: 'carbonMonoxide', isCo: true }
	];

	// Pollen plants list
	const pollenList: Array<{ key: keyof PollenLevels }> = [
		{ key: 'birch' },
		{ key: 'grass' },
		{ key: 'alder' },
		{ key: 'ragweed' },
		{ key: 'mugwort' },
		{ key: 'olive' }
	];

	const availablePollutants = $derived(
		data ? pollutantList.filter((p) => data.pollutants[p.key] !== null) : []
	);
	const availablePollen = $derived(
		data ? pollenList.filter((pl) => data.pollen[pl.key] !== null) : []
	);
	const hasPollen = $derived(!!data && data.hasPollenCoverage && availablePollen.length > 0);
	const hasDetails = $derived(
		availablePollutants.length > 0 || hasPollen
	);
	const hasAnyData = $derived(hasAqi || hasDetails);

	function formatPollutantValue(val: number | null, isCo?: boolean): string {
		if (val === null) return '—';
		if (isCo) {
			// API returns µg/m³, display in mg/m³ (e.g. 250 µg/m³ -> 0.3 mg/m³)
			return (val / 1000).toFixed(1).replace('.', lang === 'ru' ? ',' : '.');
		}
		return Math.round(val).toString();
	}

	function getMetricBadgeClass(cat: MetricCategory | PollenCategory | null): string {
		if (!cat || cat === 'none' || cat === 'good' || cat === 'low') return 'badge-good';
		if (cat === 'moderate') return 'badge-mod';
		if (cat === 'high') return 'badge-high';
		return 'badge-danger';
	}
</script>

{#if effectiveStatus === 'loading'}
	<div class="air-quality-card loading" data-no-ptr aria-busy="true" role="status">
		<div class="loading-row">
			<span class="section-title">{t('airQualityDetails.title', lang)}</span>
			<span class="loading-note">{t('airQualityDetails.loading', lang)}</span>
		</div>
	</div>
{:else if effectiveStatus === 'error' || effectiveStatus === 'empty' || !hasAnyData || !data}
	<div class="air-quality-card unavailable" data-no-ptr role="status">
		<span class="unavailable-text">{t('airQualityDetails.unavailable', lang)}</span>
	</div>
{:else}
	<div class="air-quality-card" data-no-ptr>
		<div class="card-top">
			<div class="header-left">
				<h2 class="section-title">{t('airQualityDetails.title', lang)}</h2>
				{#if hasAqi}
					<div class="subtitle">{t('airQualityDetails.subtitle', lang)}</div>
				{/if}
			</div>

			{#if hasAqi && aqi !== null}
				<div class="aqi-badge-top" style="--aqi-color: {aqiColor};">
					<span class="aqi-num">{Math.round(aqi)}</span>
					<span class="aqi-status">{categoryLabel}</span>
				</div>
			{/if}
		</div>

		<!-- Visual AQI Gauge Bar -->
		{#if hasAqi && aqi !== null}
			<div class="gauge-wrap" aria-hidden="true">
				<div class="gauge-bar">
					<div class="gauge-segment s-good"></div>
					<div class="gauge-segment s-fair"></div>
					<div class="gauge-segment s-moderate"></div>
					<div class="gauge-segment s-poor"></div>
					<div class="gauge-segment s-very-poor"></div>
					<div class="gauge-segment s-hazardous"></div>
				</div>
				<!-- Marker indicator -->
				<div
					class="gauge-marker"
					style="left: {Math.max(2, Math.min(98, (aqi / 120) * 100))}%; --marker-color: {aqiColor};"
				></div>
			</div>
		{/if}

		<!-- Dominant Allergen Pill (if Moderate+) -->
		{#if dominantAllergen}
			<div class="allergen-pill">
				<span class="pill-icon" aria-hidden="true">🌸</span>
				<span class="pill-text">
					{t('airQualityDetails.dominantAllergen', lang, {
						name: t(`airQualityDetails.${dominantAllergen.key}`, lang),
						level: t(`airQualityDetails.${dominantAllergen.category}`, lang)
					})}
				</span>
			</div>
		{/if}

		<!-- Toggle Accordion Button -->
		{#if hasDetails}
			<button
				type="button"
				class="accordion-toggle"
				aria-expanded={isExpanded}
				onclick={() => (isExpanded = !isExpanded)}
			>
				<span>{isExpanded ? t('airQualityDetails.hideDetailsBtn', lang) : t('airQualityDetails.detailsBtn', lang)}</span>
				<span class="chevron" class:open={isExpanded} aria-hidden="true">▼</span>
			</button>
		{/if}

		<!-- Accordion Content (Lazy rendered when expanded) -->
		{#if isExpanded && hasDetails}
			<div class="accordion-content" role="region" aria-label={t('airQualityDetails.title', lang)}>
				{#if availablePollutants.length > 0}
					<!-- Pollutants Sub-section -->
					<div class="pollutants-section">
						<div class="sub-heading">{t('airQualityDetails.pollutants', lang)}</div>
						<div class="pollutants-grid">
							{#each availablePollutants as p}
								{@const val = data.pollutants[p.key]}
								{@const pCat = getPollutantCategory(p.key, val)}
								<div class="pollutant-row">
									<div class="p-info">
										<span class="p-name">{t(`airQualityDetails.${p.key}`, lang)}</span>
										<span class="p-val">
											{formatPollutantValue(val, p.isCo)} <span class="p-unit">{p.isCo ? (lang === 'ru' ? 'мг/м³' : 'mg/m³') : (lang === 'ru' ? 'мкг/м³' : 'µg/m³')}</span>
										</span>
									</div>
									{#if pCat}
										<span class="badge {getMetricBadgeClass(pCat)}">
											{t(`airQualityDetails.${pCat}`, lang)}
										</span>
									{/if}
								</div>
							{/each}
						</div>
						<div class="who-note">{t('airQualityDetails.who24hNote', lang)}</div>
					</div>
				{/if}

				<!-- Pollen Sub-section -->
				{#if hasPollen || !data.hasPollenCoverage}
					<div class="pollen-section">
						<div class="sub-heading">{t('airQualityDetails.pollenTitle', lang)}</div>

						{#if !data.hasPollenCoverage}
							<div class="pollen-status-note">{t('airQualityDetails.noPollenCoverage', lang)}</div>
						{:else if activePollenCount === 0}
							<div class="pollen-status-note green">{t('airQualityDetails.noAllergens', lang)}</div>
						{:else}
							<div class="pollen-grid">
								{#each availablePollen as pl}
									{@const pVal = data.pollen[pl.key]}
									{@const polCat = getPollenCategory(pVal)}
									<div class="pollen-cell">
										<span class="pollen-name">{t(`airQualityDetails.${pl.key}`, lang)}</span>
										<span class="pollen-count">{pVal !== null ? Math.round(pVal) : '—'} <span class="p-unit">{lang === 'ru' ? '/м³' : '/m³'}</span></span>
										{#if polCat}
											<span class="badge {getMetricBadgeClass(polCat)}">
												{t(`airQualityDetails.${polCat}`, lang)}
											</span>
										{/if}
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		<!-- Screen Reader Summary -->
		<div class="sr-only">
			{#if hasAqi && aqi !== null}
				{t('airQualityDetails.title', lang)}: {Math.round(aqi)}, {categoryLabel}.
			{:else if dominantAllergen}
				{t('airQualityDetails.title', lang)}: {t('airQualityDetails.dominantAllergen', lang, {
					name: t(`airQualityDetails.${dominantAllergen.key}`, lang),
					level: t(`airQualityDetails.${dominantAllergen.category}`, lang)
				})}.
			{:else}
				{t('airQualityDetails.title', lang)}.
			{/if}
		</div>
	</div>
{/if}

<style>
	.air-quality-card {
		container-type: inline-size;
		background: var(--bg-card);
		border-radius: var(--radius-card);
		box-shadow: var(--card-shadow);
		padding: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-width: 0;
	}

	.card-top {
		flex-wrap: wrap;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.header-left {
		flex: 1 1 150px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.section-title {
		font-size: 1.0625rem;
		font-weight: 600;
		letter-spacing: -.018em;
		color: var(--text-primary);
		margin: 0;
	}

	.subtitle {
		font-size: .775rem;
		color: var(--text-secondary);
	}

	.aqi-badge-top {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		background: color-mix(in srgb, var(--aqi-color, var(--accent)) 12%, var(--bg-card));
		border: 1px solid color-mix(in srgb, var(--aqi-color, var(--accent)) 30%, transparent);
		padding: 4px 12px;
		border-radius: 999px;
	}

	@media (prefers-contrast: more) {
		.aqi-badge-top {
			border-color: var(--aqi-color, var(--accent));
		}
	}

	.aqi-num {
		font-size: 1.5rem;
		font-weight: 700;
		color: var(--text-primary);
	}

	.aqi-status {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--text-primary);
	}

	.gauge-wrap {
		position: relative;
		width: 100%;
		padding: 4px 0;
	}

	.gauge-bar {
		display: flex;
		height: 6px;
		width: 100%;
		border-radius: 3px;
		overflow: hidden;
		background: var(--border);
	}

	.gauge-segment {
		flex: 1;
		height: 100%;
	}

	.s-good { background: #10b981; }
	.s-fair { background: #84cc16; }
	.s-moderate { background: #eab308; }
	.s-poor { background: #f97316; }
	.s-very-poor { background: #ef4444; }
	.s-hazardous { background: #a855f7; }

	.gauge-marker {
		position: absolute;
		top: 1px;
		width: 12px;
		height: 12px;
		background: var(--marker-color, #3b82f6);
		border: 2px solid #fff;
		border-radius: 50%;
		transform: translateX(-50%);
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
		transition: left 0.3s ease;
	}

	.allergen-pill {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		background: rgba(234, 179, 8, 0.12);
		border: 1px solid rgba(234, 179, 8, 0.3);
		border-radius: var(--radius-control);
		padding: 6px 10px;
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--text-primary);
	}

	:global([data-theme='dark']) .allergen-pill {
		background: rgba(234, 179, 8, 0.18);
		border-color: rgba(234, 179, 8, 0.4);
	}

	.pill-icon {
		font-size: 0.875rem;
	}

	.accordion-toggle {
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		background: var(--tint);
		border: none;
		border-radius: 22px;
		padding: 8px 12px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--text-primary);
		cursor: pointer;
		transition: background 0.15s ease;
	}

	.air-quality-card.unavailable {
		padding: var(--space-3) var(--space-4);
	}

	.unavailable-text {
		font-size: 0.9375rem;
		color: var(--text-secondary);
	}

	.air-quality-card.loading {
		padding: var(--space-3) var(--space-4);
	}

	.loading-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.loading-note {
		font-size: 0.875rem;
		color: var(--text-secondary);
		animation: aq-status-pulse 1.6s ease-in-out infinite;
	}

	@keyframes aq-status-pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.55;
		}
	}

	.accordion-toggle:hover {
		background: var(--surface-control);
	}

	.chevron {
		font-size: .73rem;
		transition: transform 0.2s ease;
		color: var(--text-secondary);
	}

	.chevron.open {
		transform: rotate(180deg);
	}

	.accordion-content {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding-top: var(--space-2);
		animation: expandFade 0.2s ease;
	}

	@keyframes expandFade {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.sub-heading {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-transform: uppercase;
		margin-bottom: var(--space-2);
	}

	.pollutants-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
	}

	@container (max-width: 420px) {
		.pollutants-grid {
			grid-template-columns: 1fr;
		}
	}

	.pollutant-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		background: var(--bg-card);
		padding: 6px 10px;
		border-radius: 8px;
	}

	.p-info {
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.p-name {
		font-size: .775rem;
		color: var(--text-secondary);
	}

	.p-val {
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--text-primary);
	}

	.p-unit {
		font-size: .73rem;
		font-weight: 400;
		color: var(--text-secondary);
	}

	.who-note {
		font-size: .73rem;
		color: var(--text-secondary);
		margin-top: var(--space-2);
	}

	.pollen-status-note {
		font-size: 0.75rem;
		color: var(--text-secondary);
		background: var(--bg-card);
		padding: 8px 12px;
		border-radius: 8px;
	}

	.pollen-status-note.green {
		color: #006447;
		font-weight: 500;
	}

	.pollen-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		gap: var(--space-2);
	}

	.pollen-cell {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		background: var(--bg-card);
		padding: 6px 10px;
		border-radius: 8px;
	}

	.pollen-name {
		font-size: .775rem;
		font-weight: 600;
		color: var(--text-primary);
	}

	.pollen-count {
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--text-secondary);
	}

	.badge {
		font-size: .73rem;
		font-weight: 700;
		padding: 1px 6px;
		border-radius: 6px;
		text-transform: capitalize;
	}

	.badge-good {
		background: rgba(16, 185, 129, 0.15);
		color: #006447;
	}

	:global([data-theme='dark']) .badge-good, :global([data-theme='dark']) .pollen-status-note.green {
		color: #71edbf;
	}

	.badge-mod {
		background: rgba(234, 179, 8, 0.18);
		color: #844108;
	}

	:global([data-theme='dark']) .badge-mod {
		color: #facc15;
	}

	.badge-high {
		background: rgba(249, 115, 22, 0.18);
		color: #913207;
	}

	:global([data-theme='dark']) .badge-high {
		color: #fb923c;
	}

	.badge-danger {
		background: rgba(239, 68, 68, 0.18);
		color: #b91c1c;
	}

	:global([data-theme='dark']) .badge-danger {
		color: #ffacab;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border-width: 0;
	}
</style>
