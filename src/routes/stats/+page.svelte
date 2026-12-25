<script lang="ts">
	import { browserStorage } from '$lib/stores/memoryStorage';
	import { onMount } from 'svelte';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { t } from '$lib/i18n';
	import { pushClient } from '$lib/pwa/pushManager';

	// Mirrors serverless/src/types.ts StatsSummary — duplicated on purpose so
	// the static frontend does not depend on the worker's source tree.
	interface StatsSummary {
		totalSubscribers: number;
		activeLast7Days: number;
		alertsSentLast7Days: number;
		platforms: { ios: number; android: number; desktop: number };
		languages: { ru: number; en: number };
		dailyActivity: { day: string; opens: number; alerts: number }[];
		funnel: { totalInstalls: number; pushOptIns: number };
		alertTypes: { alertType: string; count: number; recipients: number }[];
		health: { deadSubscriptions: number; autoRemovedLast7Days: number; neverAlerted: number };
		topCities: { cityName: string; nameRu: string | null; nameEn: string | null; latitude: number; longitude: number; subscribers: number }[];
		recentAlerts: { alertType: string; cityName: string; recipientsCount: number; timestamp: number }[];
	}

	const settings = getSettingsStore();
	const lang = $derived(settings.language);

	let adminToken = $state('');
	let isUnlocked = $state(false);
	let loading = $state(false);
	let errorMessage = $state<string | null>(null);
	let statsData = $state<StatsSummary | null>(null);

	let bcTitle = $state('');
	let bcBody = $state('');
	let bcLanguage = $state<'all' | 'ru' | 'en'>('all');
	let bcCity = $state('');
	const draft = $derived(JSON.stringify([bcTitle, bcBody, bcLanguage, bcCity]));
	let preview = $state('');
	const bcDryRun = $derived(preview !== draft);
	let session = new AbortController();
	let remember = $state(false);
	let sending = $state(false);
	let broadcastResult = $state<{ targeted: number; sent: number; failed: number; removed: number; dryRun?: boolean } | null>(null);
	let broadcastError = $state<string | null>(null);

	const STORAGE_TOKEN_KEY = 'weather:stats_admin_token';

	onMount(() => {
		if (typeof window === 'undefined') return;
		let saved: string | null = null;
		try { saved = browserStorage()?.getItem(STORAGE_TOKEN_KEY) ?? null; }
		catch { /* session only */ }
		if (saved) {
			remember = true;
			adminToken = saved;
			loadStats(saved);
		}
		return () => session.abort();
	});

	async function loadStats(token: string): Promise<void> {
		if (loading || !pushClient.isConfigured) return;
		const { signal } = session;
		loading = true;
		errorMessage = null;

		try {
			const res = await fetch(`${pushClient.baseUrl}/api/stats/summary`, {
				signal,
				headers: {
					Authorization: `Bearer ${token}`
				}
			});

			if (signal.aborted) return;
			if (res.status === 401) {
				handleLock();
				errorMessage = t('stats.unauthorized', lang);
			} else if (!res.ok) {
				errorMessage = t('stats.loadError', lang) + ' (' + res.status + ')';
			} else {
				const data = await res.json();
				if (signal.aborted) return;
				statsData = data;
				adminToken = token;
				isUnlocked = true;
				if (remember) {
					try { browserStorage()?.setItem(STORAGE_TOKEN_KEY, token); }
					catch { remember = false; }
				}
			}
		} catch {
			if (signal.aborted) return;
			errorMessage = t('stats.loadError', lang);
		} finally {
			if (!signal.aborted) loading = false;
		}
	}

	function handleUnlock(): void {
		if (!adminToken.trim()) return;
		loadStats(adminToken.trim());
	}

	function handleLock(): void {
		session.abort();
		session = new AbortController();
		loading = sending = remember = false;
		errorMessage = null;
		adminToken = '';
		isUnlocked = false;
		statsData = null;
		try { browserStorage()?.removeItem(STORAGE_TOKEN_KEY); }
		catch { errorMessage = t('settings.saveError', lang); }
		bcTitle = '';
		bcBody = '';
		bcLanguage = 'all';
		bcCity = '';
		preview = '';
		broadcastResult = null;
		broadcastError = null;
	}

	async function handleBroadcast(): Promise<void> {
		if (!isUnlocked || !bcBody.trim() || sending || !pushClient.isConfigured) return;

		const city = statsData?.topCities.find((c) => `${c.latitude},${c.longitude}` === bcCity);
		if (bcCity && !city) return;
		const { signal } = session;
		const snapshot = draft;
		const dryRun = bcDryRun;
		if (!dryRun) {
			const language = t('stats.broadcast.' + ({ all: 'langAll', en: 'langEn', ru: 'langRu' })[bcLanguage], lang);
			const target = city ? cityDisplayName(city) : t('stats.broadcast.cityAll', lang);
			if (
				!confirm(
					t('stats.broadcast.confirmText', lang, { target, language, count: broadcastResult?.targeted ?? 0 })
				)
			) {
				return;
			}
		}

		sending = true;
		preview = '';
		broadcastError = null;
		broadcastResult = null;

		try {
			const payload: Record<string, unknown> = { body: bcBody.trim() };
			if (bcTitle.trim()) payload.title = bcTitle.trim();
			if (bcLanguage !== 'all') payload.language = bcLanguage;
			if (city) {
				payload.latitude = city.latitude;
				payload.longitude = city.longitude;
			}
			if (dryRun) payload.dryRun = true;

			const res = await fetch(`${pushClient.baseUrl}/api/push/broadcast`, {
				method: 'POST',
				signal,
				headers: {
					Authorization: `Bearer ${adminToken}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify(payload)
			});

			if (signal.aborted) return;
			if (res.status === 401) {
				handleLock();
				errorMessage = t('stats.unauthorized', lang);
				return;
			}
			if (!res.ok) {
				broadcastError = `${t('stats.broadcast.sendError', lang)} (${res.status})`;
				return;
			}
			const result = await res.json();
			if (signal.aborted || draft !== snapshot) return;
			broadcastResult = result;
			preview = dryRun && result.dryRun && result.targeted > 0 ? snapshot : '';
			if (!dryRun) {
				bcTitle = '';
				bcBody = '';
				await loadStats(adminToken);
			}
		} catch {
			if (signal.aborted) return;
			broadcastError = t('stats.broadcast.sendError', lang);
		} finally {
			if (!signal.aborted) sending = false;
		}
	}

	function formatTimestamp(ts: number): string {
		try {
			return new Date(ts).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			});
		} catch {
			return String(ts);
		}
	}

	const platformPercentages = $derived.by(() => {
		if (!statsData || statsData.totalSubscribers === 0) {
			return { ios: 0, android: 0, desktop: 0 };
		}
		const total = statsData.totalSubscribers;
		return {
			ios: Math.round((statsData.platforms.ios / total) * 100),
			android: Math.round((statsData.platforms.android / total) * 100),
			desktop: Math.round((statsData.platforms.desktop / total) * 100)
		};
	});

	const langPercentages = $derived.by(() => {
		if (!statsData || statsData.totalSubscribers === 0) {
			return { ru: 0, en: 0 };
		}
		const total = statsData.languages.ru + statsData.languages.en;
		if (total === 0) return { ru: 0, en: 0 };
		return {
			ru: Math.round((statsData.languages.ru / total) * 100),
			en: Math.round((statsData.languages.en / total) * 100)
		};
	});

	const peak = $derived(Math.max(1, ...(statsData?.dailyActivity ?? []).map(d => Math.max(d.opens, d.alerts))));

	function barHeight(value: number, max: number): number {
		if (value <= 0) return 0;
		return (value / max) * 100;
	}

	function formatDay(day: string, locale: string): string {
		try {
			return new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
		} catch {
			return day;
		}
	}

	function cityDisplayName(city: { cityName: string; nameRu: string | null; nameEn: string | null }): string {
		if (lang === 'ru') return city.nameRu || city.cityName;
		return city.nameEn || city.cityName;
	}
</script>

<section class="stats-page">
	<div class="stats-top">
		<div class="stats-header">
			<h1 class="page-heading">{t('stats.title', lang)}</h1>
			<p class="page-subtitle">{t('stats.subtitle', lang)}</p>
		</div>
		{#if isUnlocked}
			<div class="stats-toolbar">
				<button class="tool-btn" type="button" onclick={() => loadStats(adminToken)} disabled={loading} aria-label={t('stats.refresh', lang)}>
					<svg class="tool-icon" class:spinning={loading} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
						<path d="M3 3v5h5" />
						<path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
						<path d="M21 21v-5h-5" />
					</svg>
				</button>
				<button class="tool-btn icon-only" type="button" onclick={handleLock} aria-label={t('stats.lock', lang)} title={t('stats.lock', lang)}>
					<svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
						<rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
						<path d="M7 11V7a5 5 0 0 1 10 0v4" />
					</svg>
				</button>
			</div>
		{/if}
	</div>

	{#if !pushClient.isConfigured}
		<p class="auth-card card">{t('stats.unavailable', lang)}</p>
	{:else if !isUnlocked}
		<div class="auth-card card">
			<div class="auth-icon-wrap" aria-hidden="true">
				<svg class="auth-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
					<rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
					<path d="M7 11V7a5 5 0 0 1 10 0v4" />
				</svg>
			</div>
			<div class="auth-form">
				<input
					type="password"
					class="token-input"
					disabled={loading}
					aria-label={t('stats.tokenPlaceholder', lang)}
					placeholder={t('stats.tokenPlaceholder', lang)}
					bind:value={adminToken}
					onkeydown={(e) => e.key === 'Enter' && handleUnlock()}
				/>
				<button class="unlock-btn" type="button" disabled={loading || !adminToken.trim()} onclick={handleUnlock}>
					{loading ? t('stats.loading', lang) : t('stats.unlockBtn', lang)}
				</button>
			</div>
			<label class="remember"><input type="checkbox" disabled={loading} bind:checked={remember} /> {t('stats.remember', lang)}</label>
			{#if errorMessage}
				<div class="error-banner">{errorMessage}</div>
			{/if}
		</div>
	{:else}
		{#if errorMessage}<div class="error-banner" role="alert">{errorMessage}</div>{/if}
		{#if statsData}
			<!-- Metric cards -->
			<div class="metrics-grid">
				<div class="metric-card card">
					<div class="metric-label">{t('stats.totalSubscribers', lang)}</div>
					<div class="metric-value">{statsData.totalSubscribers.toLocaleString()}</div>
				</div>
				<div class="metric-card card">
					<div class="metric-label">{t('stats.active7Days', lang)}</div>
					<div class="metric-value">{statsData.activeLast7Days.toLocaleString()}</div>
				</div>
				<div class="metric-card card">
					<div class="metric-label">{t('stats.alertsSent7Days', lang)}</div>
					<div class="metric-value">{statsData.alertsSentLast7Days.toLocaleString()}</div>
				</div>
			</div>

			<!-- Platform breakdown -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.platforms', lang)}</h2>
				<div class="platform-bar-wrap">
					<div class="platform-bar-track">
						<div class="bar-seg ios" style="width: {platformPercentages.ios}%" title="iOS: {platformPercentages.ios}%"></div>
						<div class="bar-seg android" style="width: {platformPercentages.android}%" title="Android: {platformPercentages.android}%"></div>
						<div class="bar-seg desktop" style="width: {platformPercentages.desktop}%" title="Desktop: {platformPercentages.desktop}%"></div>
					</div>
					<div class="platform-legend">
						<div class="legend-item">
							<span class="legend-dot ios"></span>
							<span class="legend-name">{t('stats.iosStandalone', lang)}</span>
							<span class="legend-val">{statsData.platforms.ios} ({platformPercentages.ios}%)</span>
						</div>
						<div class="legend-item">
							<span class="legend-dot android"></span>
							<span class="legend-name">{t('stats.android', lang)}</span>
							<span class="legend-val">{statsData.platforms.android} ({platformPercentages.android}%)</span>
						</div>
						<div class="legend-item">
							<span class="legend-dot desktop"></span>
							<span class="legend-name">{t('stats.desktop', lang)}</span>
							<span class="legend-val">{statsData.platforms.desktop} ({platformPercentages.desktop}%)</span>
						</div>
					</div>
				</div>
			</div>

			<!-- Language breakdown -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.languages', lang)}</h2>
				<div class="platform-bar-wrap">
					<div class="platform-bar-track">
						<div class="bar-seg lang-ru" style="width: {langPercentages.ru}%" title="RU: {langPercentages.ru}%"></div>
						<div class="bar-seg lang-en" style="width: {langPercentages.en}%" title="EN: {langPercentages.en}%"></div>
					</div>
					<div class="platform-legend">
						<div class="legend-item">
							<span class="legend-dot lang-ru"></span>
							<span class="legend-name">Русский</span>
							<span class="legend-val">{statsData.languages.ru} ({langPercentages.ru}%)</span>
						</div>
						<div class="legend-item">
							<span class="legend-dot lang-en"></span>
							<span class="legend-name">English</span>
							<span class="legend-val">{statsData.languages.en} ({langPercentages.en}%)</span>
						</div>
					</div>
				</div>
			</div>

			<!-- Activity chart (30 days) -->
			<div class="section-card card">
				<div class="section-head">
					<h2 class="section-title">{t('stats.activityTitle', lang)}</h2>
					<div class="chart-legend">
						<span class="legend-item compact"><span class="legend-dot bar-opens"></span>{t('stats.legendOpens', lang)}</span>
						<span class="legend-item compact"><span class="legend-dot bar-alerts"></span>{t('stats.legendAlerts', lang)}</span>
					</div>
				</div>
				<div class="activity-chart" role="img" aria-label={t('stats.activityTitle', lang)}>
					{#each statsData.dailyActivity as d (d.day)}
						<div
							class="chart-col"
							title="{formatDay(d.day, lang === 'ru' ? 'ru-RU' : 'en-US')}: {d.opens} {t('stats.legendOpens', lang).toLowerCase()}, {d.alerts} {t('stats.legendAlerts', lang).toLowerCase()}"
						>
							<div class="chart-bars">
								<div class="chart-bar bar-opens" style="height: {barHeight(d.opens, peak)}%"></div>
								<div class="chart-bar bar-alerts" style="height: {barHeight(d.alerts, peak)}%"></div>
							</div>
						</div>
					{/each}
				</div>
				<div class="chart-axis">
					<span>{formatDay(statsData.dailyActivity[0]?.day ?? '', lang === 'ru' ? 'ru-RU' : 'en-US')}</span>
					<span>{t('stats.days', lang)}</span>
					<span>{formatDay(statsData.dailyActivity[statsData.dailyActivity.length - 1]?.day ?? '', lang === 'ru' ? 'ru-RU' : 'en-US')}</span>
				</div>
				<details>
					<summary>{t('stats.activityTitle', lang)} (UTC)</summary>
					<table>
						<thead><tr><th>UTC</th><th>{t('stats.legendOpens', lang)}</th><th>{t('stats.legendAlerts', lang)}</th></tr></thead>
						<tbody>
							{#each statsData.dailyActivity as d (d.day)}
								<tr><th scope="row">{d.day}</th><td>{d.opens}</td><td>{d.alerts}</td></tr>
							{/each}
						</tbody>
					</table>
				</details>
			</div>

			<!-- Independent metrics, not a conversion funnel. -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.funnelTitle', lang)}</h2>
				<div class="funnel-row">
					<div class="funnel-step">
						<div class="metric-label">{t('stats.funnelInstalls', lang)}</div>
						<div class="funnel-value">{statsData.funnel.totalInstalls.toLocaleString()}</div>
					</div>

					<div class="funnel-step">
						<div class="metric-label">{t('stats.funnelOptIns', lang)}</div>
						<div class="funnel-value">{statsData.funnel.pushOptIns.toLocaleString()}</div>

					</div>

					<div class="funnel-step">
						<div class="metric-label">{t('stats.totalSubscribers', lang)}</div>
						<div class="funnel-value">{statsData.totalSubscribers.toLocaleString()}</div>
					</div>
				</div>
			</div>

			<!-- Alert types -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.alertTypesTitle', lang)}</h2>
				{#if statsData.alertTypes.length === 0}
					<div class="empty-text">{t('stats.noAlerts', lang)}</div>
				{:else}
					<div class="cities-list">
						{#each statsData.alertTypes as at}
							<div class="city-item">
								<span class="alert-type badge">{at.alertType}</span>
								<span class="city-name"></span>
								<span class="city-count">{at.count} × ({at.recipients} {t('stats.recipients', lang)})</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Subscription health -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.healthTitle', lang)}</h2>
				<div class="health-row">
					<div class="health-item">
						<div class="health-value" class:warn={statsData.health.deadSubscriptions > 0}>{statsData.health.deadSubscriptions}</div>
						<div class="health-label">{t('stats.healthDead', lang)}</div>
					</div>
					<div class="health-item">
						<div class="health-value">{statsData.health.autoRemovedLast7Days}</div>
						<div class="health-label">{t('stats.healthAutoRemoved', lang)}</div>
					</div>
					<div class="health-item">
						<div class="health-value">{statsData.health.neverAlerted}</div>
						<div class="health-label">{t('stats.healthNeverAlerted', lang)}</div>
					</div>
				</div>
			</div>

			<!-- Top Cities -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.topCities', lang)}</h2>
				{#if statsData.topCities.length === 0}
					<div class="empty-text">{t('stats.noData', lang)}</div>
				{:else}
					<div class="cities-list">
						{#each statsData.topCities as city, idx}
							<div class="city-item">
								<span class="city-rank">#{idx + 1}</span>
								<span class="city-name">{cityDisplayName(city)}</span>
								<span class="city-count">{city.subscribers} {t('stats.subscribersCount', lang)}</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Recent Alerts -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.recentAlerts', lang)}</h2>
				{#if statsData.recentAlerts.length === 0}
					<div class="empty-text">{t('stats.noAlerts', lang)}</div>
				{:else}
					<div class="alerts-list">
						{#each statsData.recentAlerts as alert}
							<div class="alert-item">
								<div class="alert-meta">
									<span class="alert-type badge">{alert.alertType}</span>
									<span class="alert-time">{formatTimestamp(alert.timestamp)}</span>
								</div>
								<div class="alert-body">
									<span class="alert-city">{alert.cityName}</span>
									<span class="alert-recipients">{alert.recipientsCount} {t('stats.recipients', lang)}</span>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
			<!-- Broadcast -->
			<div class="section-card card">
				<h2 class="section-title">{t('stats.broadcast.title', lang)}</h2>
				<p class="broadcast-hint">{t('stats.broadcast.description', lang)}</p>
				<div class="broadcast-form">
					<label class="broadcast-field">
						<span class="broadcast-label">{t('stats.broadcast.titleLabel', lang)}</span>
						<input type="text" maxlength={100} bind:value={bcTitle} placeholder={t('stats.broadcast.titlePlaceholder', lang)} />
					</label>
					<label class="broadcast-field">
						<span class="broadcast-label">{t('stats.broadcast.bodyLabel', lang)}</span>
						<textarea maxlength={500} rows={3} bind:value={bcBody} placeholder={t('stats.broadcast.bodyPlaceholder', lang)}></textarea>
					</label>
					<div class="broadcast-row">
						<label class="broadcast-field">
							<span class="broadcast-label">{t('stats.broadcast.languageLabel', lang)}</span>
							<select bind:value={bcLanguage}>
								<option value="all">{t('stats.broadcast.langAll', lang)}</option>
								<option value="ru">{t('stats.broadcast.langRu', lang)}</option>
								<option value="en">{t('stats.broadcast.langEn', lang)}</option>
							</select>
						</label>
						<label class="broadcast-field">
							<span class="broadcast-label">{t('stats.broadcast.cityLabel', lang)}</span>
							<select bind:value={bcCity}>
								<option value="">{t('stats.broadcast.cityAll', lang)}</option>
								{#each statsData.topCities as city (city.latitude + ',' + city.longitude)}
									<option value="{city.latitude},{city.longitude}">{cityDisplayName(city)} ({city.subscribers})</option>
								{/each}
							</select>
						</label>
					</div>
				<button class="unlock-btn broadcast-send" type="button" disabled={sending || !bcBody.trim()} onclick={handleBroadcast}>
					{bcDryRun ? t('stats.broadcast.countBtn', lang) : t('stats.broadcast.sendBtn', lang)}
				</button>
				{#if broadcastResult && (!broadcastResult.dryRun || preview === draft || !broadcastResult.targeted)}
					<div class="broadcast-result">
						{broadcastResult.dryRun
							? t('stats.broadcast.dryRunResult', lang, { targeted: broadcastResult.targeted })
							: t('stats.broadcast.resultLine', lang, {
									targeted: broadcastResult.targeted,
									sent: broadcastResult.sent,
									failed: broadcastResult.failed,
									removed: broadcastResult.removed
								})}
					</div>
				{/if}
					{#if broadcastError}
						<div class="error-banner">{broadcastError}</div>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</section>

<style>
	.stats-page {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		max-width: var(--content);
		margin-inline: auto;
	}

	.stats-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.stats-header {
		min-width: 0;
	}

	.page-heading { margin: 0; }
	.page-subtitle {
		font-size: .92rem;
		color: var(--text-secondary);
		margin: 6px 0 0;
	}

	.stats-page:has(.auth-card) {
		max-width: 520px;
		margin-top: clamp(12px, 7vh, 70px);
		text-align: center;
	}
	.stats-page:has(.auth-card) .stats-top { justify-content: center; }

	.auth-card {
		padding: var(--space-6) var(--space-4);
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
	}

	.auth-icon-wrap {
		width: 48px;
		height: 48px;
		border-radius: 12px;
		background: rgba(33, 150, 243, 0.12);
		color: var(--accent-strong);
		display: grid;
		place-items: center;
	}

	.auth-icon {
		width: 24px;
		height: 24px;
	}

	details { font-size: 13px; margin-top: var(--space-3); }
	summary { cursor: pointer; color: var(--accent-strong); }
	table { width: 100%; text-align: right; font-size: 12px; }
	th:first-child { text-align: left; }

	.auth-form {
		display: flex;
		gap: var(--space-2);
		width: 100%;
		max-width: 420px;
	}

	@media (max-width: 460px) {
		.auth-form { flex-direction: column; }
	}

	.token-input {
		min-width: 0;
		min-height: 44px;
		flex: 1;
		padding: 0 var(--space-3);
		border-radius: var(--radius-control);
		border: 1px solid var(--divider);
		background: var(--bg-card);
		color: var(--text-primary);
		font-size: 14px;
	}

	.unlock-btn {
		min-height: 44px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-control);
		background: var(--accent);
		color: #ffffff;
		border: none;
		font-weight: 600;
		font-size: 13px;
		cursor: pointer;
	}

	.unlock-btn:disabled {
		opacity: 0.6;
	}

	.error-banner {
		font-size: 13px;
		color: #e53935;
		background: rgba(229, 57, 53, 0.08);
		padding: var(--space-2) var(--space-3);
		border-radius: 8px;
	}

	.stats-toolbar {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		flex-shrink: 0;
	}

	.tool-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 44px;
		min-width: 44px;
		justify-content: center;
		padding: 0 var(--space-3);
		border-radius: 8px;
		background: var(--bg-card);
		color: var(--text-primary);
		border: 1px solid var(--divider);
		font-size: 12px;
		font-weight: 600;
		cursor: pointer;
	}

	.tool-btn.icon-only {
		width: 44px;
		padding: 0;
		justify-content: center;
	}

	.tool-icon {
		width: 20px;
		height: 20px;
	}

	.tool-icon.spinning {
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to { transform: rotate(360deg); }
	}

	.metrics-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-3);
	}

	@media (max-width: 600px) {
		.metrics-grid {
			grid-template-columns: 1fr;
		}
	}

	.metric-card {
		padding: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.metric-label {
		font-size: 12px;
		color: var(--text-secondary);
		font-weight: 500;
	}

	.metric-value {
		font-size: 2rem;
		font-weight: 700;
		color: var(--text-primary);
		letter-spacing: -0.02em;
	}

	.section-card {
		padding: var(--space-4);
	}

	.section-title {
		font-size: 15px;
		font-weight: 600;
		color: var(--text-primary);
		margin: 0 0 var(--space-3);
	}

	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
		flex-wrap: wrap;
	}

	.chart-legend {
		display: flex;
		gap: var(--space-3);
	}

	.legend-item.compact {
		font-size: 11px;
		color: var(--text-secondary);
		gap: 5px;
	}

	.bar-opens { background: var(--accent-strong, #2196f3); }
	.bar-alerts { background: #ff7043; }

	.activity-chart {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 122px;
		margin-bottom: var(--space-2);
	}

	.chart-col {
		flex: 1;
		min-width: 0;
		height: 100%;
		display: flex;
		align-items: flex-end;
	}

	.chart-bars {
		display: flex;
		align-items: flex-end;
		gap: 1px;
		width: 100%;
		height: 100%;
	}

	.chart-bar {
		flex: 1;
		min-height: 0;
		border-radius: 2px 2px 0 0;
	}

	.chart-axis {
		display: flex;
		justify-content: space-between;
		font-size: 10px;
		color: var(--text-secondary);
	}

	.funnel-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		flex-wrap: wrap;
	}

	.funnel-step {
		text-align: center;
		flex: 1;
		min-width: 90px;
	}

	.funnel-value {
		font-size: 22px;
		font-weight: 700;
		color: var(--text-primary);
		letter-spacing: -0.02em;
	}



	.health-row {
		display: flex;
		gap: var(--space-4);
		flex-wrap: wrap;
	}

	.health-item {
		flex: 1;
		min-width: 100px;
	}

	.health-value {
		font-size: 22px;
		font-weight: 700;
		color: var(--text-primary);
	}

	.health-value.warn {
		color: #e53935;
	}

	.health-label {
		font-size: 12px;
		color: var(--text-secondary);
	}

	.platform-bar-track {
		height: 12px;
		background: var(--divider);
		border-radius: 6px;
		display: flex;
		overflow: hidden;
		margin-bottom: var(--space-3);
	}

	.bar-seg.ios { background: #007aff; }
	.bar-seg.android { background: #34a853; }
	.bar-seg.desktop { background: #fbbc05; }
	.bar-seg.lang-ru { background: #7c4dff; }
	.bar-seg.lang-en { background: #00acc1; }

	.platform-legend {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.legend-item {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}

	.legend-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
	}
	.legend-dot.ios { background: #007aff; }
	.legend-dot.android { background: #34a853; }
	.legend-dot.desktop { background: #fbbc05; }
	.legend-dot.lang-ru { background: #7c4dff; }
	.legend-dot.lang-en { background: #00acc1; }

	.legend-name {
		flex: 1;
		color: var(--text-secondary);
	}

	.legend-val {
		font-weight: 600;
		color: var(--text-primary);
	}

	.cities-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.city-item {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		font-size: 13px;
		padding-block: 4px;
		border-bottom: 1px solid var(--divider);
	}

	.city-item:last-child {
		border-bottom: none;
	}

	.city-rank {
		font-weight: 700;
		color: var(--text-secondary);
		width: 24px;
	}

	.city-name {
		flex: 1;
		font-weight: 500;
		color: var(--text-primary);
	}

	.city-count {
		font-weight: 600;
		color: var(--accent-strong);
	}

	.alerts-list {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.alert-item {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--divider);
	}

	.alert-item:last-child {
		border-bottom: none;
	}

	.alert-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.alert-type.badge {
		font-size: 11px;
		font-weight: 600;
		text-transform: uppercase;
		background: rgba(33, 150, 243, 0.12);
		color: var(--accent-strong);
		padding: 2px 6px;
		border-radius: 4px;
	}

	.alert-time {
		font-size: 11px;
		color: var(--text-secondary);
	}

	.alert-body {
		display: flex;
		justify-content: space-between;
		font-size: 13px;
	}

	.alert-city {
		font-weight: 600;
		color: var(--text-primary);
	}

	.alert-recipients {
		color: var(--text-secondary);
	}

	.empty-text {
		font-size: 13px;
		color: var(--text-secondary);
		font-style: italic;
	}

	.broadcast-hint {
		font-size: 12px;
		color: var(--text-secondary);
		margin-bottom: var(--space-3);
	}

	.broadcast-form {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.broadcast-field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		flex: 1;
		min-width: 0;
	}

	.broadcast-label {
		font-size: 12px;
		color: var(--text-secondary);
		font-weight: 500;
	}

	.broadcast-field input,
	.broadcast-field textarea,
	.broadcast-field select {
		padding: 8px var(--space-3);
		border-radius: var(--radius-control);
		border: 1px solid var(--divider);
		background: var(--bg-card);
		color: var(--text-primary);
		font-size: 13px;
		font-family: inherit;
		resize: vertical;
	}

	.broadcast-row {
		display: flex;
		gap: var(--space-3);
		flex-wrap: wrap;
	}

	.broadcast-send {
		align-self: flex-start;
	}

	.remember {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: 13px;
		cursor: pointer;
	}

	.broadcast-result {
		font-size: 13px;
		color: var(--accent-strong);
		background: rgba(33, 150, 243, 0.08);
		padding: var(--space-2) var(--space-3);
		border-radius: 8px;
	}

	.auth-icon-wrap { border-radius: 50%; width: 64px; height: 64px; }
	.remember, summary { min-height: 44px; }
	.token-input, .broadcast-field :is(input, textarea, select) {
		font-size: 1rem;
		min-height: 44px;
		background: var(--bg-primary);
	}
	.tool-btn { border-radius: 50%; border: none; box-shadow: var(--floating-shadow); }
	.unlock-btn { border-radius: 24px; font-size: .94rem; }
	.metric-card:first-child { background: var(--accent); }
	.metric-card:first-child :is(.metric-label, .metric-value) { color: white; }
	.section-title { font-size: 1.08rem; }
	@media (max-width: 600px) {
		.stats-top .page-heading { font-size: 1.55rem; }
		.metrics-grid { gap: 0; background: var(--bg-card); border-radius: var(--radius-card); }
		.metric-card { flex-direction: row; align-items: center; justify-content: space-between; padding-block: 8px; box-shadow: none; }
		.metric-value { font-size: 1.5rem; }
		.broadcast-row { flex-direction: column; }
	}
	@media (min-width: 840px) {
		.stats-page:has(.metrics-grid) {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.stats-top, .metrics-grid, .error-banner, .section-card:has(.activity-chart, .broadcast-form) { grid-column: 1 / -1; }
	}

</style>
