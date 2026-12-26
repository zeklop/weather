<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { FRESH_MS } from '$lib/cache/limits';
	import { onMount, untrack } from 'svelte';
	import { pwaInfo } from 'virtual:pwa-info';
	import { getFavoritesStore, isUnnamedLocation } from '$lib/stores/favorites.svelte';
	import { getLocationStore, STORAGE_KEY as LOCATION_KEY } from '$lib/stores/location.svelte';
	import { relocalizeStoredNames } from '$lib/stores/localizeNames';
	import { getSettingsStore } from '$lib/stores/settings.svelte';
	import { createForecastStore } from '$lib/stores/forecast.svelte';
	import { createAlertsStore } from '$lib/stores/alerts.svelte';
	import { setAlertsStore, setForecastStore } from '$lib/stores/context';
	import { t } from '$lib/i18n';
	import { updateDynamicFavicon } from '$lib/weather/dynamicFavicon';
	import { updateAppBadge } from '$lib/weather/badging';
	import { celsiusToFahrenheit, formatTemp } from '$lib/weather/units';
	import { getWeatherVisual } from '$lib/weather/wmo';
	import { isDay } from '$lib/weather/dayNight';
	import SearchSheet, { openSearch } from '$lib/components/SearchSheet.svelte';
	import PwaInstallBanner from '$lib/components/PwaInstallBanner.svelte';
	import PwaInstallModal, { openPwaInstallModal } from '$lib/components/PwaInstallModal.svelte';
	import PushOnboardingBanner from '$lib/components/PushOnboardingBanner.svelte';
	import { alertPreferences, pushClient } from '$lib/pwa/pushManager';

	let { children } = $props();

	let mounted = $state(false);

	onMount(async () => {
		mounted = true;
		// First launch only (nothing stored yet): resolve the user's city by
		// IP as a better default; the store itself guards against races.
		try {
			if (localStorage.getItem(LOCATION_KEY) === null) {
				void location.resolveInitialByIp(lang);
			}
		} catch {
			/* storage unavailable — keep the default location */
		}
		if (pwaInfo) {
			// registerType: 'autoUpdate' — new SW activates silently without user action
			const { registerSW } = await import('virtual:pwa-register');
			registerSW({ immediate: true });
		}
	});

	const location = getLocationStore();
	const favorites = getFavoritesStore();
	const settings = getSettingsStore();
	const lang = $derived(settings.language);
	const forecastStore = createForecastStore({ locationStore: location, minSpinMs: 600 });
	setForecastStore(forecastStore);

	const alertsStore = createAlertsStore({
		settingsStore: settings,
		getCityId: () => location.current.id,
		getPayload: () => forecastStore.status === 'fresh' ? forecastStore.payload : null
	});
	setAlertsStore(alertsStore);

	$effect(() => {
		const selected = location.current;
		untrack(() => forecastStore.load(selected));
	});

	$effect(() => {
		alertsStore.evaluate();
	});

	// Re-syncs subscription city/language/wind-unit to the server; intentionally
	// tracks `lang` and `windUnit` so switching either updates the stored
	// subscription without a manual re-subscribe.
	$effect(() => {
		if (mounted && location.current) {
			const city = location.current;
			const language = lang;
			const unit = settings.windUnit;
			const flags = alertPreferences(settings);
			const sync = () => void pushClient.syncLocation(city, language, unit, flags);
			sync();
			window.addEventListener('online', sync);
			return () => window.removeEventListener('online', sync);
		}
	});

	onMount(() => {
		void pushClient.sendPing('', lang);
	});

	// Persisted city names keep the language of the moment they were saved.
	// On a language switch re-resolve them best-effort so the whole UI shows
	// cities in the active language. The initial run only records the baseline.
	let lastLocalizedLang: typeof lang | null = null;
	$effect(() => {
		const current = lang;
		if (!mounted || lastLocalizedLang === null) {
			lastLocalizedLang = current;
			return;
		}
		if (current === lastLocalizedLang) return;
		lastLocalizedLang = current;
		const controller = new AbortController();
		untrack(() => void relocalizeStoredNames(location, favorites, current, controller.signal));
		return () => controller.abort();
	});

	$effect(() => {
		function onVisibilityChange(): void {
			if (document.visibilityState === 'visible') {
				forecastStore.load(location.current);
			}
		}
		function onPageshow(): void {
			forecastStore.load(location.current);
		}
		// Visible tabs must age even without a navigation or focus change.
		let lastAttempt = 0;
		const timer = setInterval(() => {
			if (document.hidden || !navigator.onLine || forecastStore.refreshing) return;
			const now = Date.now();
			if (now - (forecastStore.fetchedAt ?? 0) >= FRESH_MS && now - lastAttempt >= 300_000) {
				lastAttempt = now;
				forecastStore.load(location.current);
			}
		}, 60_000);

		document.addEventListener('visibilitychange', onVisibilityChange);
		window.addEventListener('pageshow', onPageshow);
		window.addEventListener('offline', onPageshow);

		return () => {
			document.removeEventListener('visibilitychange', onVisibilityChange);
			window.removeEventListener('pageshow', onPageshow);
			window.removeEventListener('offline', onPageshow);
			clearInterval(timer);
			forecastStore.destroy();
		};
	});

	$effect(() => {
		if (typeof window === 'undefined') return;

		document.documentElement.lang = lang;
		const currentTheme = settings.theme;
		const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

		function applyTheme(): void {
			const resolvedTheme =
				currentTheme === 'system'
					? mediaQuery.matches
						? 'dark'
						: 'light'
					: currentTheme;

			document.documentElement.setAttribute('data-theme', resolvedTheme);
			const metaTheme = document.querySelector('meta[name="theme-color"]');
			if (metaTheme) {
				metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#152b42' : '#dceaf5');
			}
		}

		applyTheme();

		if (currentTheme === 'system') {
			mediaQuery.addEventListener('change', applyTheme);
			return () => {
				mediaQuery.removeEventListener('change', applyTheme);
			};
		}
	});

	$effect(() => {
		if (typeof window === 'undefined') return;

		const payload = forecastStore.payload;
		const badgeEnabled = settings.badgeEnabled;
		const currentTheme = settings.theme;
		const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
		const resolvedTheme: 'light' | 'dark' =
			currentTheme === 'system'
				? mediaQuery.matches
					? 'dark'
					: 'light'
				: currentTheme;

		if (forecastStore.status === 'fresh' && payload?.current) {
			const temp = settings.tempUnit === 'fahrenheit'
				? celsiusToFahrenheit(payload.current.temperature)
				: payload.current.temperature;
			const weatherCode = payload.current.weatherCode;
			const day = isDay(
				payload.current.time,
				payload.daily[0]?.sunrise ?? null,
				payload.daily[0]?.sunset ?? null
			).isDay;

			updateDynamicFavicon(temp, day, weatherCode, resolvedTheme);
			updateAppBadge(temp, badgeEnabled);
		} else {
			updateAppBadge(null, badgeEnabled);
		}
	});

	const routeId = $derived(page.route.id);

	const navItems = $derived([
		{ href: '/', route: '/', label: t('nav.home', lang), icon: 'home' },
		{ href: '/forecast/', route: '/forecast', label: t('nav.forecast', lang), icon: 'forecast' },
		{ href: '/map/', route: '/map', label: t('nav.map', lang), icon: 'map' },
		{ href: '/favorites/', route: '/favorites', label: t('nav.favorites', lang), icon: 'star' },
		{ href: '/settings/', route: '/settings', label: t('nav.settings', lang), icon: 'settings' }
	]);

	function isActive(item: { href: string; route: string; label: string; icon: string }): boolean {
		return routeId === item.route;
	}

	const isFavorite = $derived(favorites.isFavorite(location.current));
	const isUnnamed = $derived(isUnnamedLocation(location.current));
	// Geolocation marker is stored as a fixed string; localize at render time.
	const displayName = $derived(isUnnamed ? t('header.myLocation', lang) : location.current.name);
	const isRefreshing = $derived(
		forecastStore.status === 'loading' || forecastStore.refreshing
	);
	const starLabel = $derived(
		isUnnamed
			? t('header.unnamedLocationStar', lang)
			: isFavorite
				? t('header.removeFromFavorites', lang)
				: t('header.addToFavorites', lang)
	);
	const starTitle = $derived(
		isUnnamed ? t('header.unnamedLocationTitle', lang) : undefined
	);

	const section = $derived(routeId?.slice(1) || 'app');
	const description = $derived(page.status >= 400
		? t(page.status === 404 ? 'errorPage.notFoundTitle' : 'errorPage.genericTitle', lang)
		: t(section === 'stats' ? 'stats.subtitle' : section + '.description', lang));
	const pageTitle = $derived.by(() => {
		const brand = t('app.title', lang);
		if (page.status >= 400) return page.status + ' | ' + brand;
		if (section !== 'app') {
			const city = mounted && (section === 'forecast' || section === 'map') ? ' — ' + displayName : '';
			return t(section + '.title', lang) + city + ' | ' + brand;
		}
		if (!mounted) return brand;
		if (forecastStore.status === 'fresh' && forecastStore.payload) {
			const tempStr = formatTemp(forecastStore.payload.current.temperature);
			const visual = getWeatherVisual(forecastStore.payload.current.weatherCode, lang);
			return `${tempStr} ${visual.shortLabel} — ${displayName} | ${t('app.title', lang)}`;
		}
		return `${t('app.title', lang)} — ${displayName}`;
	});
</script>

<svelte:head>
	<title>{pageTitle}</title>
	<meta name="description" content={description} />
	<link rel="icon" href={favicon} />
	<link rel="apple-touch-icon" href="{base}/icons/app/icon-180.png" />
	<link rel="manifest" href="{base}/manifest.webmanifest" />
</svelte:head>

<div class="shell" class:map-shell={routeId === '/map'}>
	<header class="app-header">
		<div class="container">
			<div class="header-row">
				<a class="app-title" title={displayName} href="{base}/favorites/">{mounted ? displayName : '…'}<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="2" fill="none"><path d="m3 6 5 5 5-5"/></svg></a>
				<div class="header-actions">
					<button
						class="icon-btn"
						type="button"
						aria-label={t('header.refresh', lang)}
						aria-busy={isRefreshing}
						onclick={() => forecastStore.refresh()}
					>
						<svg
							class="icon"
							class:spinning={isRefreshing}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
							<path d="M3 3v5h5" />
							<path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
							<path d="M21 21v-5h-5" />
						</svg>
					</button>
					<button class="icon-btn" type="button" aria-label={t('header.search', lang)} onclick={() => openSearch()}>
						<svg
							class="icon"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<circle cx="11" cy="11" r="8" />
							<path d="m21 21-4.3-4.3" />
						</svg>
					</button>
					<button
						class="icon-btn"
						class:favorited={isFavorite}
						type="button"
						disabled={isUnnamed}
						aria-disabled={isUnnamed ? 'true' : undefined}
						title={starTitle}
						aria-label={starLabel}
						aria-pressed={isFavorite}
						onclick={() => favorites.toggleFavorite(location.current)}
					>
						<svg
							class="icon"
							viewBox="0 0 24 24"
							fill={isFavorite ? 'currentColor' : 'none'}
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path
								d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"
							/>
						</svg>
					</button>
				</div>
			</div>
		</div>
	</header>

	<PwaInstallBanner onopenmodal={openPwaInstallModal} />
	<PushOnboardingBanner />

	<main class="app-main" class:map-page={routeId === '/map'}>
		<!-- A first-launch city lookup can finish after the map has mounted. -->
		{#key routeId === '/map' ? location.current.id : null}
			{@render children()}
		{/key}
	</main>

	<SearchSheet />
	<PwaInstallModal />
</div>

<nav class="bottom-nav" aria-label={t('nav.ariaLabel', lang)}>
	<div class="container nav-inner">
		<div class="brand"><img src="{base}/icons/app/icon-180.png" alt="" width="40" height="40" />Gradus</div>
		{#each navItems as item}
			<a
				class="nav-item"
				class:active={isActive(item)}
				aria-current={isActive(item) ? 'page' : undefined}
				href={base + item.href}
			>
				{@render navIcon(item.icon)}
				<span class="nav-label">{item.label}</span>
			</a>
		{/each}
	</div>
</nav>

{#snippet navIcon(name: string)}
	{#if name === 'home'}
		<svg
			class="nav-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
			<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
		</svg>
	{:else if name === 'forecast'}
		<svg
			class="nav-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M8 2v4" />
			<path d="M16 2v4" />
			<rect width="18" height="18" x="3" y="4" rx="2" />
			<path d="M3 10h18" />
			<path d="M8 14h.01" />
			<path d="M12 14h.01" />
			<path d="M16 14h.01" />
			<path d="M8 18h.01" />
			<path d="M12 18h.01" />
			<path d="M16 18h.01" />
		</svg>
	{:else if name === 'map'}
		<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" aria-hidden="true">
			<path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17"/>
		</svg>
	{:else if name === 'star'}
		<svg
			class="nav-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path
				d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"
			/>
		</svg>
	{:else}
		<svg
			class="nav-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path
				d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
			/>
			<circle cx="12" cy="12" r="3" />
		</svg>
	{/if}
{/snippet}

<style>
	.shell {
		min-height: 100dvh;
		margin-left: var(--side);
		padding-left: env(safe-area-inset-left);
		padding-right: env(safe-area-inset-right);
		display: flex;
		flex-direction: column;
		max-width: 100%;
		min-width: 0;
	}

	.container {
		width: 100%;
		max-width: var(--content);
		margin-inline: auto;
		padding-inline: var(--space-4);
		min-width: 0;
	}

	.app-header {
		position: sticky;
		top: 0;
		z-index: 20;
		padding-top: calc(10px + env(safe-area-inset-top));
		padding-bottom: 6px;
		background: linear-gradient(var(--bg-page-top) 35%, transparent);
	}

	.app-title, .header-actions, .bottom-nav {
		background: var(--nav-bg);
		box-shadow: var(--floating-shadow);
		border-radius: 32px;
		-webkit-backdrop-filter: blur(24px) saturate(1.5);
		backdrop-filter: blur(24px) saturate(1.5);
	}

	.app-title { padding: 0 15px; }
	.app-title svg { margin-left: 6px; color: var(--accent-strong); }

	.header-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		min-height: 48px;
		min-width: 0;
	}

	.app-title {
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 44px;
		min-width: 44px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: inherit;
		text-decoration: none;
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 0;
		flex-shrink: 0;
	}

	.icon-btn {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: none;
		border-radius: var(--radius-control);
		background: transparent;
		color: var(--text-primary);
	}

	.icon-btn:disabled {
		opacity: 0.5;
	}

	.icon-btn:active {
		background: var(--surface-control);
	}

	.icon-btn.favorited {
		color: var(--accent-strong);
	}

	.icon {
		width: 22px;
		height: 22px;
	}

	.icon.spinning {
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.app-main {
		flex: 1;
		width: 100%;
		max-width: var(--content);
		margin-inline: auto;
		padding: var(--space-3) var(--space-4) calc(var(--nav-height, 64px) + env(safe-area-inset-bottom, 0px) + 24px);
		min-width: 0;
	}

	/* Map route: lock the shell to the viewport so the flex chain below it
	   (main → map card) gets definite heights on mobile browsers, and the
	   radar player never hides behind the bottom nav (notch/home-indicator phones). */
	.shell.map-shell {
		height: 100vh;
		height: 100dvh;
	}

	.app-main.map-page {
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding-bottom: calc(var(--nav-height) + env(safe-area-inset-bottom));
	}

	.bottom-nav {
		position: fixed;
		bottom: calc(10px + env(safe-area-inset-bottom));
		inset-inline: 8px;
		z-index: 20;
		max-width: 520px;
		margin: auto;
		padding: 5px;
	}
	.nav-inner { display: flex; padding: 0; }
	.brand { display: none; }
	.nav-item {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		min-height: 54px;
		color: var(--text-secondary);
		text-decoration: none;
		font-size: clamp(10px, 2.85vw, 12px);
		font-weight: 550;
		line-height: 1.2;
		min-width: 0;
		border-radius: 27px;
		transition: background .18s;
	}
	.nav-label { overflow-wrap: anywhere; }
	.nav-item.active {
		color: var(--accent-strong);
		background: var(--tint);
		font-weight: 700;
	}
	.nav-icon { width: 23px; height: 23px; stroke-width: 1.8; }
	.active .nav-icon { stroke-width: 2.25; }
	@media (hover: hover) {
		.nav-item:not(.active):hover, .icon-btn:hover { background: var(--surface-control); }
	}
	@media (max-height: 490px) and (orientation: landscape) {
		.nav-item { flex-direction: row; gap: 5px; min-height: 44px; }
		.app-header { position: static; padding-top: max(4px, env(safe-area-inset-top)); }
		.app-main { padding-top: 2px; }
	}
	@media (min-width: 960px) {
		.bottom-nav {
			inset: 20px auto 20px 16px;
			width: calc(var(--side) - 16px);
			padding: 12px;
			border-radius: 26px;
			overflow: auto;
		}
		.nav-inner { flex-direction: column; gap: 5px; }
		.brand {
			display: flex;
			align-items: center;
			gap: 10px;
			margin: 8px 10px 24px;
			font-size: 1.45rem;
			font-weight: 700;
			letter-spacing: -.04em;
		}
		.brand img { border-radius: 11px; }
		.nav-item {
			flex-direction: row;
			justify-content: start;
			padding-inline: 14px;
			min-height: 46px;
			font-size: 1rem;
			gap: 12px;
			border-radius: 15px;
		}
		.app-header { padding-top: 20px; }
	}
</style>
