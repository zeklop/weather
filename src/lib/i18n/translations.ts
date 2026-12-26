export type Language = 'en' | 'ru';

export const DEFAULT_LANGUAGE: Language = 'en';

export const SUPPORTED_LANGUAGES: readonly Language[] = ['en', 'ru'] as const;

// First-run language: follow the browser when the user hasn't chosen one yet.
// Outside the browser (SSR/prerender) there is nothing to detect → DEFAULT_LANGUAGE.
export function detectBrowserLanguage(): Language {
	if (typeof navigator === 'undefined') return DEFAULT_LANGUAGE;
	const candidates = [navigator.language, ...(navigator.languages ?? [])];
	for (const tag of candidates) {
		if (!tag) continue;
		const base = tag.toLowerCase().split('-')[0];
		if ((SUPPORTED_LANGUAGES as readonly string[]).includes(base)) return base as Language;
	}
	return DEFAULT_LANGUAGE;
}

export interface Translations {
	app: {
		name: string;
		title: string;
		description: string;
	};
	nav: {
		home: string;
		forecast: string;
		favorites: string;
		settings: string;
		map: string;
		ariaLabel: string;
	};
	header: {
		refresh: string;
		search: string;
		addToFavorites: string;
		removeFromFavorites: string;
		unnamedLocationStar: string;
		unnamedLocationTitle: string;
		myLocation: string;
	};
	home: {
		loading: string;
		errorTitle: string;
		offlineTitle: string;
		offlineText: string;
		retry: string;
		update: string;
		staleBanner: string;
		staleShown: string;
		staleFailedShown: string;
		staleOfflineShown: string;
		weatherNowSr: string;
		feelsLike: string;
		wind: string;
		pressure: string;
		next2Hours: string;
		noPrecipitation: string;
		noPrecipitation2h: string;
		hourlyForecast: string;
		now: string;
		precipChance: string;
		precipProbability: string;
		today: string;
		tomorrow: string;
		daytime: string;
		nighttime: string;
		dayAndNight: string;
		noSignificantPrecip: string;
		sunrise: string;
		sunset: string;
		forecast10Days: string;
		precipitationChartTitle: string;
		precipitationVolume: string;
		precipitationProbability: string;
		noPrecipitation24h: string;
		showOnMap: string;
		metricsTitle: string;
		uvIndex: string;
		humidity: string;
		humidityValue: string;
		dewPoint: string;
		airQuality: string;
		pressureTitle: string;
		pressureRising: string;
		pressureFalling: string;
		pressureSteady: string;
		pressureChange6h: string;
		pressureNo6hData: string;
		pressureNoHistory: string;
		pressureStandardRef: string;
		pressureChartAria: string;
		pressureChartAriaWithTrend: string;
		pressureNow: string;
		pressure24hAgo: string;
		minShort: string;
		maxShort: string;
		weeklyScaleHint: string;
	};
	forecast: {
		title: string;
		description: string;
		expired: string;
		byHour: string;
		byDay: string;
		hourlyTitle: string;
		dailyTitle: string;
		time: string;
		weather: string;
		temp: string;
		precip: string;
		wind: string;
		windWithUnit: string;
		day: string;
		minMax: string;
		nightMin: string;
		dayMax: string;
		precipProbabilityTitle: string;
		noPrecipitation: string;
		dry: string;
		noData: string;
		calm: string;
		directionUnknown: string;
		extendedAccuracyNote: string;
		uvMax: string;
		uvMaxSr: string;
	};
	favorites: {
		title: string;
		description: string;
		loading: string;
		emptyTitle: string;
		emptyHint: string;
		addCity: string;
		noNetwork: string;
		failedToLoad: string;
		removeFavorite: string;
		reorder: string;
	};
	settings: {
		title: string;
		description: string;
		appearance: string;
		units: string;
		theme: string;
		themeSelectAria: string;
		themeSystem: string;
		themeLight: string;
		themeDark: string;
		language: string;
		languageSelectAria: string;
		city: string;
		changeCityAria: string;
		geolocation: string;
		geoLocating: string;
		geoRetry: string;
		geoAuto: string;
		geoDenied: string;
		geoUnavailable: string;
		geoTimeout: string;
		lastUpdated: string;
		updating: string;
		update: string;
		dataSource: string;
		appWebsite: string;
		weatherIcons: string;
		version: string;
		installApp: string;
		installAppHint: string;
		author: string;
		badgeLabel: string;
		analytics: string;
		privacy: string;
		saveError: string;
		alertsSection: string;
		alertsEnabled: string;
		pushNotifications: string;
		unitsTemperature: string;
		unitsPressure: string;
		unitsWind: string;
		unitsPrecipitation: string;
		precipitationAlerts: string;
		severeAlerts: string;
		freezeAlerts: string;
		quietHours: string;
		quietHoursDesc: string;
		customizeSectionsTitle: string;
		customizeSectionsDesc: string;
		moveUpAria: string;
		moveDownAria: string;
		resetSections: string;
		resetSectionsSuccess: string;
	};
	map: {
		title: string;
		description: string;
		toHome: string;
		radar: string;
		standard: string;
		play: string;
		pause: string;
		previous: string;
		next: string;
		timeline: string;
		unavailable: string;
		basemapUnavailable: string;
		loadingFrame: string;
		loadingTarget: string;
		frameTimeout: string;
		stop: string;
		recenter: string;
		zoomIn: string;
		zoomOut: string;
		loadingMap: string;
		precipForecast: string;
		forecastUnavailable: string;
		grid: string;
		perHour: string;
		radarUnavailable: string;
		recheckRadar: string;
		checkingRadar: string;
		past: string;
		now: string;
		forecast: string;
		layers: string;
	};
	search: {
		placeholder: string;
		ariaLabel: string;
		dialogAria: string;
		clear: string;
		close: string;
		minChars: string;
		loading: string;
		searchingSr: string;
		error: string;
		empty: string;
		emptySub: string;
		results: string;
	};
	errorPage: {
		notFoundTitle: string;
		genericTitle: string;
		notFoundText: string;
		genericText: string;
		toHome: string;
	};
	pwa: {
		installTitle: string;
		installBtn: string;
		bannerAndroidText: string;
		bannerIosText: string;
		bannerIosAction: string;
		bannerDismiss: string;
		modalTitle: string;
		modalStep1: string;
		modalStep2: string;
		modalStep3: string;
		modalClose: string;
	};
	units: {
		ms: string;
		mph: string;
		mmhg: string;
		inhg: string;
		hpa: string;
		mm: string;
		in: string;
		km: string;
		celsius: string;
	};
	alerts: {
		precipitationTitle: string;
		severeTitle: string;
		freezeTitle: string;
		dismiss: string;
	};
	push: {
		onboardingTitle: string;
		onboardingText: string;
		enableBtn: string;
		laterBtn: string;
		errorPrefix: string;
		disableError: string;
	};
	stats: {
		title: string;
		subtitle: string;
		totalSubscribers: string;
		active7Days: string;
		alertsSent7Days: string;
		platforms: string;
		languages: string;
		activityTitle: string;
		legendOpens: string;
		legendAlerts: string;
		days: string;
		funnelTitle: string;
		funnelInstalls: string;
		funnelOptIns: string;
		alertTypesTitle: string;
		healthTitle: string;
		healthDead: string;
		healthAutoRemoved: string;
		healthNeverAlerted: string;
		iosStandalone: string;
		android: string;
		desktop: string;
		topCities: string;
		recentAlerts: string;
		noAlerts: string;
		noData: string;
		lock: string;
		refresh: string;
		loadError: string;
		remember: string;
		unavailable: string;
		tokenPlaceholder: string;
		unlockBtn: string;
		unauthorized: string;
		loading: string;
		subscribersCount: string;
		recipients: string;
		broadcast: {
			title: string;
			description: string;
			titleLabel: string;
			titlePlaceholder: string;
			bodyLabel: string;
			bodyPlaceholder: string;
			languageLabel: string;
			langAll: string;
			langRu: string;
			langEn: string;
			cityLabel: string;
			cityAll: string;
			sendBtn: string;
			dryRunLabel: string;
			countBtn: string;
			confirmText: string;
			resultLine: string;
			dryRunResult: string;
			sendError: string;
		};
	};
	sections: {
		hero: string;
		alerts: string;
		precipHeuristic: string;
		hourlyRail: string;
		precipChart: string;
		pressure: string;
		airQuality: string;
		astronomy: string;
		marine: string;
		today: string;
		dailyForecast: string;
	};
	astronomy: {
		title: string;
		sunAndMoon: string;
		sunrise: string;
		sunset: string;
		daylight: string;
		untilSunset: string;
		untilSunrise: string;
		polarDay: string;
		polarNight: string;
		moonPhase: string;
		illumination: string;
		new_moon: string;
		waxing_crescent: string;
		first_quarter: string;
		waxing_gibbous: string;
		full_moon: string;
		waning_gibbous: string;
		last_quarter: string;
		waning_crescent: string;
		daysToFullMoon: string;
		daysToNewMoon: string;
		todayFullMoon: string;
		todayNewMoon: string;
	};
	scrubber: {
		forecastFor: string;
		forecastForTomorrow: string;
		resetNow: string;
		resetNowShort: string;
		srSelected: string;
	};
	airQualityDetails: {
		title: string;
		subtitle: string;
		loading: string;
		detailsBtn: string;
		hideDetailsBtn: string;
		pollutants: string;
		who24hNote: string;
		pollenTitle: string;
		noAllergens: string;
		noPollenCoverage: string;
		unavailable: string;
		dominantAllergen: string;
		good: string;
		fair: string;
		moderate: string;
		poor: string;
		very_poor: string;
		hazardous: string;
		low: string;
		high: string;
		very_high: string;
		none: string;
		pm2_5: string;
		pm10: string;
		nitrogenDioxide: string;
		sulphurDioxide: string;
		ozone: string;
		carbonMonoxide: string;
		alder: string;
		birch: string;
		grass: string;
		mugwort: string;
		olive: string;
		ragweed: string;
	};
	ptr: {
		pull: string;
		release: string;
		loading: string;
		success: string;
		error: string;
	};
	marineInfo: {
		title: string;
		waterTemp: string;
		waves: string;
		coastal: string;
	};
}

export const translations: Record<Language, Translations> = {
	en: {
		app: {
			name: 'Gradus',
			title: 'Gradus',
			description: 'Hourly and up to 16-day forecasts, precipitation maps and weather alerts.'
		},
		nav: {
			home: 'Now',
			forecast: 'Forecast',
			favorites: 'Cities',
			settings: 'Settings',
			map: 'Map',
			ariaLabel: 'Main navigation'
		},
		header: {
			refresh: 'Refresh forecast',
			search: 'Find city',
			addToFavorites: 'Add to favorites',
			removeFromFavorites: 'Remove from favorites',
			unnamedLocationStar: 'Not available for unnamed location',
			unnamedLocationTitle: 'Cannot add current unnamed location to favorites',
			myLocation: 'My location'
		},
		home: {
			loading: 'Loading forecast',
			errorTitle: 'Failed to load forecast',
			offlineTitle: 'No connection',
			offlineText: 'Check your internet connection and try again.',
			retry: 'Retry',
			update: 'Update',
			staleBanner: 'Data is outdated. Refresh to get the latest forecast.',
			staleShown: 'Showing data for {time}.',
			staleFailedShown: 'Failed to update forecast. Showing data for {time}.',
			staleOfflineShown: 'No connection. Showing data for {time}.',
			weatherNowSr: 'Weather now',
			feelsLike: 'Feels like {temp}',
			wind: 'Wind {speed}, {dir}',
			pressure: 'Pressure {pressure}',
			next2Hours: 'Next 2 hours',
			noPrecipitation: 'No precipitation',
			noPrecipitation2h: 'No precipitation in the next 2 hours',
			hourlyForecast: 'Hourly forecast',
			now: 'Now',
			precipChance: 'Precipitation chance: {prob}%',
			precipProbability: 'precipitation probability',
			today: 'Today',
			tomorrow: 'Tomorrow',
			daytime: 'Day {temp}',
			nighttime: 'Night {temp}',
			dayAndNight: 'Day {day} · Night {night}',
			noSignificantPrecip: 'No significant precipitation',
			sunrise: 'Sunrise: {time}',
			sunset: 'Sunset: {time}',
			forecast10Days: 'Up to 16 days →',
			precipitationChartTitle: 'Precipitation over 24 hours',
			precipitationVolume: 'Amount',
			precipitationProbability: 'Probability',
			noPrecipitation24h: 'No precipitation expected in the next 24 hours',
			showOnMap: 'Radar ›',
			metricsTitle: 'Weather details',
			uvIndex: 'UV index',
			humidity: 'Humidity',
			humidityValue: 'Humidity {humidity}',
			dewPoint: 'Dew point',
			airQuality: 'Air quality',
			pressureTitle: 'Pressure',
			pressureRising: 'Rising',
			pressureFalling: 'Falling',
			pressureSteady: 'Steady',
			pressureChange6h: '{delta} in 6h',
			pressureNo6hData: 'No reading 6h ago',
			pressureNoHistory: '24-hour pressure history is not available yet.',
			pressureStandardRef: 'Standard: {value}',
			pressureChartAria: 'Sea-level pressure over the last 24 hours. Current: {current}. Standard reference: {standard}.',
			pressureChartAriaWithTrend: 'Sea-level pressure over the last 24 hours. Current: {current}. {trend}, {delta} in 6 hours. Standard reference: {standard}.',
			pressureNow: 'Now',
			pressure24hAgo: '24h ago',
			minShort: 'Min.',
			maxShort: 'Max.',
			weeklyScaleHint: 'Shared temperature scale for the week: {min} to {max}. Bar position shows how warm or cool a day is, and length shows the daily range.'
		},
		forecast: {
			title: 'Forecast',
			byHour: 'Hourly',
			byDay: 'Daily',
			description: 'Detailed hourly forecast and outlook up to 16 days',
			expired: 'This forecast has expired',
			hourlyTitle: 'Hourly forecast',
			dailyTitle: 'Daily forecast',
			time: 'Time',
			weather: 'Weather',
			temp: 'Temp',
			precip: 'Precip',
			wind: 'Wind',
			windWithUnit: 'Wind, {unit}',
			day: 'Day',
			minMax: 'Max / Min',
			nightMin: 'Night min',
			dayMax: 'Day max',
			precipProbabilityTitle: 'Precipitation probability: {prob}',
			noPrecipitation: 'No precipitation',
			dry: 'Dry',
			noData: 'No data',
			calm: 'Calm',
			directionUnknown: 'Direction unavailable',
			extendedAccuracyNote: 'Lower accuracy beyond day 10',
			uvMax: 'Max UV {value}',
			uvMaxSr: 'Daily maximum UV index: {value}'
		},
		favorites: {
			title: 'Favorites',
			description: 'Saved locations and quick access to forecast',
			loading: 'Loading favorites',
			emptyTitle: 'No saved locations',
			emptyHint: 'Add a city to see its weather here.',
			addCity: 'Add city',
			noNetwork: 'No network',
			failedToLoad: 'Failed to load',
			removeFavorite: 'Remove {name} from favorites',
			reorder: 'Move {name} (position {position} of {total})'
		},
		settings: {
			title: 'Settings',
			description: 'Gradus app settings',
			appearance: 'Appearance and language',
			units: 'Units',
			theme: 'Theme',
			themeSelectAria: 'Select theme',
			themeSystem: 'System',
			themeLight: 'Light',
			themeDark: 'Dark',
			language: 'Language',
			languageSelectAria: 'Select language',
			city: 'City',
			changeCityAria: 'Change city, current: {city}',
			geolocation: 'Geolocation',
			geoLocating: 'Locating…',
			geoRetry: 'Retry',
			geoAuto: 'Use my location',
			geoDenied: 'Allow location access in your browser settings and try again.',
			geoUnavailable: 'Geolocation unavailable on this device',
			geoTimeout: 'Location request timed out.',
			lastUpdated: 'Last updated',
			updating: 'Updating…',
			update: 'Update',
			dataSource: 'Data source',
			appWebsite: 'App website',
			weatherIcons: 'Weather icons',
			version: 'Version',
			installApp: 'Install App',
			installAppHint: 'Tap Share, then Add to Home Screen.',
			author: 'Created by Zeklop',
			badgeLabel: 'Show temperatures above zero on the app icon',
			analytics: 'Share app usage',
			privacy: 'When you open Gradus, we store a random ID, platform, language and time for up to 90 days. Background notifications also require your selected location and a push subscription.',
			saveError: 'Could not save your preference on this device.',
			alertsSection: 'Weather alerts',
			alertsEnabled: 'While the app is open',
			pushNotifications: 'Even when the app is closed',
			unitsTemperature: 'Temperature',
			unitsPressure: 'Pressure',
			unitsWind: 'Wind speed',
			unitsPrecipitation: 'Precipitation',
			precipitationAlerts: 'Rain and snow',
			severeAlerts: 'Severe weather warnings',
			freezeAlerts: 'Frost and sudden temperature drops',
			quietHours: 'Quiet hours (23:00 – 07:00)',
			quietHoursDesc: 'Suppresses non-critical alerts at night',
			customizeSectionsTitle: 'Home screen',
			customizeSectionsDesc: 'Choose what appears on the home screen and in what order.',
			moveUpAria: 'Move section {name} up',
			moveDownAria: 'Move section {name} down',
			resetSections: 'Restore the default home screen',
			resetSectionsSuccess: 'Default layout restored'
		},
		map: {
			title: 'Map',
			description: 'Interactive weather map',
			toHome: 'Back to Home',
			radar: 'Radar',
			standard: 'Standard',
			play: 'Play',
			pause: 'Pause',
			previous: 'Previous frame',
			next: 'Next frame',
			timeline: 'Precipitation timeline',
			unavailable: 'Could not load the map.',
			basemapUnavailable: 'Map tiles could not load.',
			loadingFrame: 'Loading frame…',
			loadingTarget: 'Loading {time}…',
			frameTimeout: 'Frame took too long to load.',
			stop: 'Stop',
			recenter: 'My city',
			zoomIn: 'Zoom in',
			zoomOut: 'Zoom out',
			loadingMap: 'Loading map…',
			precipForecast: 'Precipitation forecast',
			forecastUnavailable: 'Precipitation forecast unavailable',
			grid: 'GDPS · 15 km',
			perHour: 'mm/h',
			radarUnavailable: 'Radar data currently unavailable',
			recheckRadar: 'Check radar',
			checkingRadar: 'Checking radar…',
			past: 'Past',
			now: 'Now',
			forecast: 'Forecast',
			layers: 'Layers'
		},
		search: {
			placeholder: 'City, region or country',
			ariaLabel: 'City name',
			dialogAria: 'Find city',
			clear: 'Clear input',
			close: 'Close search',
			minChars: 'Type at least 2 characters',
			loading: 'Searching cities...',
			searchingSr: 'Searching cities',
			error: 'Failed to search. Check connection.',
			empty: 'Nothing found',
			emptySub: 'Check city spelling or specify region/country',
			results: 'Search results'
		},
		errorPage: {
			notFoundTitle: 'Page not found',
			genericTitle: 'An error occurred',
			notFoundText: 'The requested page does not exist or was moved.',
			genericText: 'Something went wrong. Try returning to the home page.',
			toHome: 'To home page'
		},
		pwa: {
			installTitle: 'Install Gradus',
			installBtn: 'Install',
			bannerAndroidText: 'Install Gradus to view forecasts offline',
			bannerIosText: 'Add Gradus to your Home Screen',
			bannerIosAction: 'How to install',
			bannerDismiss: 'Dismiss',
			modalTitle: 'How to install',
			modalStep1: 'Tap the Share button in Safari',
			modalStep2: 'Scroll and select "Add to Home Screen"',
			modalStep3: 'Tap "Add" in the top-right corner',
			modalClose: 'Got it'
		},
		units: {
			ms: 'm/s',
			mph: 'mph',
			mmhg: 'mmHg',
			inhg: 'inHg',
			hpa: 'hPa',
			mm: 'mm',
			in: 'in',
			km: 'km',
			celsius: '°C'
		},
		alerts: {
			precipitationTitle: 'Precipitation Alert',
			severeTitle: 'Severe Weather Alert',
			freezeTitle: 'Freeze Warning',
			dismiss: 'Dismiss alert'
		},
		push: {
			onboardingTitle: 'Weather alerts',
			onboardingText: 'Get notified before rain, snow or frost.',
			enableBtn: 'Enable',
			laterBtn: 'Later',
			errorPrefix: 'Could not enable notifications',
			disableError: 'Could not disable notifications'
		},
		stats: {
			title: 'Analytics and subscriptions',
			subtitle: 'App activity and notifications sent',
			totalSubscribers: 'Subscribers',
			active7Days: 'Active browsers in the last 7 days',
			alertsSent7Days: 'Alerts sent in the last 7 days',
			platforms: 'Subscribers by platform',
			languages: 'Languages',
			activityTitle: 'Activity over the last 30 days',
			legendOpens: 'Browsers',
			legendAlerts: 'Alerts',
			days: '30 days',
			funnelTitle: 'App usage and subscriptions',
			funnelInstalls: 'Active browsers in 90 days',
			funnelOptIns: 'New subscriptions in 90 days',
			alertTypesTitle: 'Alert types',
			healthTitle: 'Subscription health',
			healthDead: 'Inactive for over 90 days',
			healthAutoRemoved: 'Auto-removed (7 days)',
			healthNeverAlerted: 'Never alerted',
			iosStandalone: 'iOS (Standalone PWA)',
			android: 'Android Chrome',
			desktop: 'Desktop Browser',
			topCities: 'Top 10 cities by subscribers',
			recentAlerts: 'Recent alerts',
			noAlerts: 'No alerts sent recently',
			noData: 'No data yet',
			lock: 'Lock',
			refresh: 'Refresh statistics',
			loadError: 'Could not load statistics.',
			remember: 'Remember the admin token on this device',
			unavailable: 'Statistics are unavailable in this version.',
			tokenPlaceholder: 'Admin token',
			unlockBtn: 'View statistics',
			unauthorized: 'Invalid admin token or unauthorized access.',
			loading: 'Loading statistics…',
			subscribersCount: 'subscribers',
			recipients: 'recipients',
			broadcast: {
				title: 'Send a notification',
				description: 'Check the recipient count before sending.',
				titleLabel: 'Title (optional)',
				titlePlaceholder: 'Notification title',
				bodyLabel: 'Message',
				bodyPlaceholder: 'Notification text (max 500 characters)',
				languageLabel: 'Language',
				langAll: 'All languages',
				langRu: 'Russian',
				langEn: 'English',
				cityLabel: 'City',
				cityAll: 'All cities',
				sendBtn: 'Send notification',
				dryRunLabel: 'Dry run (no sending)',
				countBtn: 'Count recipients',
				confirmText: 'Send to {target} ({language})? Estimated recipients: {count}.',
				resultLine: 'Targeted: {targeted}, sent: {sent}, failed: {failed}, removed: {removed}',
				dryRunResult: 'Estimated recipients: {targeted}',
				sendError: 'Broadcast failed'
			}
		},
		sections: {
			hero: 'Current weather',
			alerts: 'Weather alerts',
			precipHeuristic: 'Precipitation in the next 2 hours',
			hourlyRail: 'Hourly forecast',
			precipChart: '24-hour precipitation chart',
			pressure: 'Pressure',
			airQuality: 'Air quality & Pollen',
			astronomy: 'Sun & Moon',
			marine: 'Water temperature',
			today: 'Today summary',
			dailyForecast: '7-day forecast'
		},
		astronomy: {
			title: 'Sun & Moon',
			sunAndMoon: 'Sun & Moon',
			sunrise: 'Sunrise',
			sunset: 'Sunset',
			daylight: 'Daylight',
			untilSunset: 'Sunset in {time}',
			untilSunrise: 'Sunrise in {time}',
			polarDay: 'Polar day (sun does not set)',
			polarNight: 'Polar night (sun does not rise)',
			moonPhase: 'Moon Phase',
			illumination: 'Illumination',
			new_moon: 'New Moon',
			waxing_crescent: 'Waxing Crescent',
			first_quarter: 'First Quarter',
			waxing_gibbous: 'Waxing Gibbous',
			full_moon: 'Full Moon',
			waning_gibbous: 'Waning Gibbous',
			last_quarter: 'Last Quarter',
			waning_crescent: 'Waning Crescent',
			daysToFullMoon: 'Full moon in ~{days} d.',
			daysToNewMoon: 'New moon in ~{days} d.',
			todayFullMoon: 'Full moon today',
			todayNewMoon: 'New moon today'
		},
		scrubber: {
			forecastFor: 'Today, {time}',
			forecastForTomorrow: 'Tomorrow, {time}',
			resetNow: 'Back to now',
			resetNowShort: 'Now',
			srSelected: 'Selected forecast for {time}: {temp}, {condition}'
		},
		airQualityDetails: {
			title: 'Air Quality & Pollen',
			subtitle: 'European Air Quality Index',
			loading: 'Loading…',
			detailsBtn: 'Detailed breakdown',
			hideDetailsBtn: 'Hide details',
			pollutants: 'Air pollutants',
			who24hNote: 'These estimates are for the current hour. Daily averages may differ.',
			pollenTitle: 'Pollen & Allergens',
			noAllergens: 'No pollen reported for the types covered.',
			noPollenCoverage: 'Pollen data unavailable for this region',
			unavailable: 'Air quality data unavailable',
			dominantAllergen: 'Main allergen: {name} ({level})',
			good: 'Good',
			fair: 'Fair',
			moderate: 'Moderate',
			poor: 'Poor',
			very_poor: 'Very Poor',
			hazardous: 'Hazardous',
			low: 'Low',
			high: 'High',
			very_high: 'Very High',
			none: 'None',
			pm2_5: 'Fine particles (PM2.5)',
			pm10: 'Inhalable particles (PM10)',
			nitrogenDioxide: 'Nitrogen dioxide (NO₂)',
			sulphurDioxide: 'Sulphur dioxide (SO₂)',
			ozone: 'Ozone (O₃)',
			carbonMonoxide: 'Carbon monoxide (CO)',
			alder: 'Alder',
			birch: 'Birch',
			grass: 'Grasses',
			mugwort: 'Mugwort',
			olive: 'Olive',
			ragweed: 'Ragweed'
		},
		ptr: {
			pull: 'Pull down to refresh',
			release: 'Release to update',
			loading: 'Updating forecast…',
			success: 'Forecast updated',
			error: 'Failed to update'
		},
		marineInfo: {
			title: 'Water temperature',
			waterTemp: 'Sea water: {temp}',
			waves: 'Waves: {height}',
			coastal: 'Coastal water'
		}
	},
	ru: {
		app: {
			name: 'Градус',
			title: 'Градус',
			description: 'Погода по часам и до 16 дней, карта осадков и уведомления.'
		},
		nav: {
			home: 'Сейчас',
			forecast: 'Прогноз',
			favorites: 'Города',
			settings: 'Настройки',
			map: 'Карта',
			ariaLabel: 'Основная навигация'
		},
		header: {
			refresh: 'Обновить прогноз',
			search: 'Найти город',
			addToFavorites: 'Добавить в избранное',
			removeFromFavorites: 'Убрать из избранного',
			unnamedLocationStar: 'Недоступно для безымянного местоположения',
			unnamedLocationTitle: 'Нельзя добавить текущее местоположение без названия в избранное',
			myLocation: 'Моё местоположение'
		},
		home: {
			loading: 'Загрузка прогноза',
			errorTitle: 'Не удалось обновить прогноз',
			offlineTitle: 'Нет соединения',
			offlineText: 'Проверьте подключение к интернету и попробуйте ещё раз.',
			retry: 'Повторить',
			update: 'Обновить',
			staleBanner: 'Данные устарели. Нажмите кнопку обновления, чтобы получить актуальный прогноз.',
			staleShown: 'Показаны данные на {time}.',
			staleFailedShown: 'Не удалось обновить прогноз. Показаны данные на {time}.',
			staleOfflineShown: 'Нет соединения. Показаны данные на {time}.',
			weatherNowSr: 'Погода сейчас',
			feelsLike: 'Ощущается как {temp}',
			wind: 'Ветер {speed}, {dir}',
			pressure: 'Давление {pressure}',
			next2Hours: 'В ближайшие 2 часа',
			noPrecipitation: 'Без осадков',
			noPrecipitation2h: 'Без осадков в ближайшие 2 часа',
			hourlyForecast: 'Прогноз по часам',
			now: 'Сейчас',
			precipChance: 'Вероятность осадков: {prob}%',
			precipProbability: 'вероятность осадков',
			today: 'Сегодня',
			tomorrow: 'Завтра',
			daytime: 'Днём {temp}',
			nighttime: 'Ночью {temp}',
			dayAndNight: 'Днём {day} · Ночью {night}',
			noSignificantPrecip: 'Без существенных осадков',
			sunrise: 'Восход: {time}',
			sunset: 'Закат: {time}',
			forecast10Days: 'До 16 дней →',
			precipitationChartTitle: 'Осадки на 24 часа',
			precipitationVolume: 'Количество',
			precipitationProbability: 'Вероятность',
			noPrecipitation24h: 'Без осадков в ближайшие 24 часа',
			showOnMap: 'Радар ›',
			metricsTitle: 'Подробно о погоде',
			uvIndex: 'УФ-индекс',
			humidity: 'Влажность',
			humidityValue: 'Влажность {humidity}',
			dewPoint: 'Точка росы',
			airQuality: 'Качество воздуха',
			pressureTitle: 'Давление',
			pressureRising: 'Растёт',
			pressureFalling: 'Падает',
			pressureSteady: 'Без изменений',
			pressureChange6h: '{delta} за 6 ч',
			pressureNo6hData: 'Нет данных 6 ч назад',
			pressureNoHistory: 'История давления за 24 часа пока недоступна.',
			pressureStandardRef: 'Стандарт: {value}',
			pressureChartAria: 'Давление на уровне моря за последние 24 часа. Сейчас: {current}. Стандартный ориентир: {standard}.',
			pressureChartAriaWithTrend: 'Давление на уровне моря за последние 24 часа. Сейчас: {current}. {trend}, {delta} за 6 часов. Стандартный ориентир: {standard}.',
			pressureNow: 'Сейчас',
			pressure24hAgo: '24 ч назад',
			minShort: 'Мин.',
			maxShort: 'Макс.',
			weeklyScaleHint: 'Общая шкала температур на неделю: от {min} до {max}. Положение полосы показывает, насколько день теплее или холоднее остальных, а длина — суточный перепад.'
		},
		forecast: {
			title: 'Прогноз',
			byHour: 'По часам',
			byDay: 'По дням',
			description: 'Подробный почасовой прогноз и прогноз до 16 дней',
			expired: 'Срок прогноза истёк',
			hourlyTitle: 'Почасовой прогноз',
			dailyTitle: 'Прогноз по дням',
			time: 'Время',
			weather: 'Погода',
			temp: 'Темп',
			precip: 'Осадки',
			wind: 'Ветер',
			windWithUnit: 'Ветер, {unit}',
			day: 'День',
			minMax: 'Макс / Мин',
			nightMin: 'Ночной минимум',
			dayMax: 'Дневной максимум',
			precipProbabilityTitle: 'Вероятность осадков: {prob}',
			noPrecipitation: 'Без осадков',
			dry: 'Сухо',
			noData: 'Нет данных',
			calm: 'Штиль',
			directionUnknown: 'Направление неизвестно',
			extendedAccuracyNote: 'Дальше 10-го дня точность прогноза ниже',
			uvMax: 'Макс. УФ {value}',
			uvMaxSr: 'Дневной максимум УФ-индекса: {value}'
		},
		favorites: {
			title: 'Избранное',
			description: 'Сохранённые города и быстрый доступ к прогнозу',
			loading: 'Загрузка избранного',
			emptyTitle: 'Нет избранных городов',
			emptyHint: 'Добавьте город, чтобы видеть здесь погоду в нём.',
			addCity: 'Добавить город',
			noNetwork: 'Нет сети',
			failedToLoad: 'Не удалось загрузить',
			removeFavorite: 'Удалить {name} из избранного',
			reorder: 'Переместить {name} (позиция {position} из {total})'
		},
		settings: {
			title: 'Настройки',
			description: 'Настройки приложения Градус',
			appearance: 'Оформление и язык',
			units: 'Единицы измерения',
			theme: 'Тема',
			themeSelectAria: 'Выбор темы',
			themeSystem: 'Системная',
			themeLight: 'Светлая',
			themeDark: 'Тёмная',
			language: 'Язык',
			languageSelectAria: 'Выбор языка',
			city: 'Город',
			changeCityAria: 'Изменить город, текущий: {city}',
			geolocation: 'Геолокация',
			geoLocating: 'Определяем…',
			geoRetry: 'Повторить попытку',
			geoAuto: 'Определить город',
			geoDenied: 'Доступ к геолокации запрещён в браузере. Разрешите доступ в настройках и повторите попытку.',
			geoUnavailable: 'Геолокация недоступна на этом устройстве',
			geoTimeout: 'Не удалось определить местоположение (превышено время ожидания).',
			lastUpdated: 'Последнее обновление',
			updating: 'Обновляем…',
			update: 'Обновить',
			dataSource: 'Данные',
			appWebsite: 'Сайт приложения',
			weatherIcons: 'Иконки погоды',
			version: 'Версия',
			installApp: 'Установить приложение',
			installAppHint: 'Нажмите «Поделиться» и выберите «На экран „Домой“».',
			author: 'Автор: Zeklop',
			badgeLabel: 'Показывать температуру выше нуля на значке',
			analytics: 'Отправлять статистику открытий',
			privacy: 'При открытии приложения сервер сохраняет случайный ID, платформу, язык и время на срок до 90 дней. Для фоновых уведомлений отдельно нужны координаты выбранного места и данные подписки.',
			saveError: 'Не удалось сохранить выбор на этом устройстве.',
			alertsSection: 'Погодные оповещения',
			alertsEnabled: 'Пока приложение открыто',
			pushNotifications: 'Даже когда приложение закрыто',
			unitsTemperature: 'Температура',
			unitsPressure: 'Давление',
			unitsWind: 'Скорость ветра',
			unitsPrecipitation: 'Осадки',
			precipitationAlerts: 'Дождь и снег',
			severeAlerts: 'Штормовые предупреждения',
			freezeAlerts: 'Заморозки и похолодание',
			quietHours: 'Тихие часы (23:00 – 07:00)',
			quietHoursDesc: 'Ночью приходят только срочные оповещения',
			customizeSectionsTitle: 'Главный экран',
			customizeSectionsDesc: 'Выберите, что показывать на главной и в каком порядке.',
			moveUpAria: 'Переместить блок «{name}» выше',
			moveDownAria: 'Переместить блок «{name}» ниже',
			resetSections: 'Вернуть исходный вид главной',
			resetSectionsSuccess: 'Восстановлен исходный вид главной'
		},
		map: {
			title: 'Карта',
			description: 'Интерактивная карта погоды и осадков',
			toHome: 'На главную',
			radar: 'Радар осадков',
			standard: 'Схема',
			play: 'Воспроизвести',
			pause: 'Пауза',
			previous: 'Предыдущий кадр',
			next: 'Следующий кадр',
			timeline: 'Время осадков',
			unavailable: 'Не удалось загрузить карту.',
			basemapUnavailable: 'Не удалось загрузить подложку карты.',
			loadingFrame: 'Загружаем кадр…',
			loadingTarget: 'Загружаем {time}…',
			frameTimeout: 'Кадр не загрузился вовремя.',
			stop: 'Остановить',
			recenter: 'Мой город',
			zoomIn: 'Увеличить',
			zoomOut: 'Уменьшить',
			loadingMap: 'Загружаем карту…',
			precipForecast: 'Прогноз осадков',
			forecastUnavailable: 'Прогноз осадков недоступен',
			grid: 'GDPS · 15 км',
			perHour: 'мм/ч',
			radarUnavailable: 'Данные радара временно недоступны',
			recheckRadar: 'Проверить радар',
			checkingRadar: 'Проверяем радар…',
			past: 'Прошедшие',
			now: 'Сейчас',
			forecast: 'Прогноз',
			layers: 'Слои'
		},
		search: {
			placeholder: 'Город, регион или страна',
			ariaLabel: 'Название города',
			dialogAria: 'Поиск города',
			clear: 'Очистить поле',
			close: 'Закрыть поиск',
			minChars: 'Введите минимум 2 символа',
			loading: 'Ищем города...',
			searchingSr: 'Ищем города',
			error: 'Не удалось выполнить поиск. Проверьте соединение.',
			empty: 'Ничего не найдено',
			emptySub: 'Проверьте написание города или укажите регион/страну',
			results: 'Результаты поиска'
		},
		errorPage: {
			notFoundTitle: 'Страница не найдена',
			genericTitle: 'Произошла ошибка',
			notFoundText: 'Запрошенная страница не существует или была перемещена.',
			genericText: 'Что-то пошло не так. Попробуйте вернуться на главную.',
			toHome: 'На главную'
		},
		pwa: {
			installTitle: 'Установить приложение Градус',
			installBtn: 'Установить',
			bannerAndroidText: 'Установите Градус, чтобы смотреть прогноз без сети',
			bannerIosText: 'Добавьте Градус на экран «Домой»',
			bannerIosAction: 'Как установить',
			bannerDismiss: 'Закрыть',
			modalTitle: 'Инструкция по установке',
			modalStep1: 'Нажмите кнопку «Поделиться» в Safari',
			modalStep2: 'Прокрутите меню и выберите «На экран „Домой“»',
			modalStep3: 'Нажмите «Добавить» в правом верхнем углу',
			modalClose: 'Понятно'
		},
		units: {
			ms: 'м/с',
			mph: 'миль/ч',
			mmhg: 'мм рт. ст.',
			inhg: 'дюйм рт. ст.',
			hpa: 'гПа',
			mm: 'мм',
			in: 'дюйм',
			km: 'км',
			celsius: '°C'
		},
		alerts: {
			precipitationTitle: 'Приближение осадков',
			severeTitle: 'Штормовое предупреждение',
			freezeTitle: 'Предупреждение о заморозках',
			dismiss: 'Закрыть оповещение'
		},
		push: {
			onboardingTitle: 'Уведомления о погоде',
			onboardingText: 'Включите уведомления, чтобы вовремя узнавать о дожде, снеге и заморозках.',
			enableBtn: 'Включить',
			laterBtn: 'Позже',
			errorPrefix: 'Не удалось включить оповещения',
			disableError: 'Не удалось отключить оповещения'
		},
		stats: {
			title: 'Аналитика и подписки',
			subtitle: 'Активность в приложении и отправленные уведомления',
			totalSubscribers: 'Всего подписчиков',
			active7Days: 'Активные браузеры за 7 дней',
			alertsSent7Days: 'Уведомлений за 7 дней',
			platforms: 'Подписчики по платформам',
			languages: 'Языки',
			activityTitle: 'Активность за 30 дней',
			legendOpens: 'Браузеры',
			legendAlerts: 'Уведомления',
			days: '30 дней',
			funnelTitle: 'Аудитория и подписки',
			funnelInstalls: 'Браузеров за 90 дней',
			funnelOptIns: 'Подписок оформлено за 90 дней',
			alertTypesTitle: 'Виды уведомлений',
			healthTitle: 'Состояние подписок',
			healthDead: 'Без активности более 90 дней',
			healthAutoRemoved: 'Удалено автоматически за 7 дней',
			healthNeverAlerted: 'Без уведомлений',
			iosStandalone: 'Приложение на iOS',
			android: 'Chrome на Android',
			desktop: 'Браузер на компьютере',
			topCities: 'Топ-10 городов по подпискам',
			recentAlerts: 'Недавние уведомления',
			noAlerts: 'Уведомлений пока нет',
			noData: 'Пока нет данных',
			lock: 'Заблокировать',
			refresh: 'Обновить статистику',
			loadError: 'Не удалось загрузить статистику.',
			remember: 'Сохранить токен на этом устройстве',
			unavailable: 'В этой версии статистика недоступна.',
			tokenPlaceholder: 'Токен администратора',
			unlockBtn: 'Открыть статистику',
			unauthorized: 'Неверный токен администратора или доступ запрещен.',
			loading: 'Загружаем статистику…',
			subscribersCount: 'подписчиков',
			recipients: 'получателей',
			broadcast: {
				title: 'Отправить уведомление',
				description: 'Проверьте число получателей перед отправкой.',
				titleLabel: 'Заголовок (необязательно)',
				titlePlaceholder: 'Заголовок уведомления',
				bodyLabel: 'Сообщение',
				bodyPlaceholder: 'Текст уведомления (до 500 символов)',
				languageLabel: 'Язык',
				langAll: 'Все языки',
				langRu: 'Русский',
				langEn: 'Английский',
				cityLabel: 'Город',
				cityAll: 'Все города',
				sendBtn: 'Отправить уведомление',
				dryRunLabel: 'Пробный прогон (без отправки)',
				countBtn: 'Подсчитать получателей',
				confirmText: 'Отправить сообщение? Город — {target}. Язык — {language}. Получателей по оценке — {count}.',
				resultLine: 'Получателей: {targeted}, отправлено: {sent}, ошибок: {failed}, удалено: {removed}',
				dryRunResult: 'Получателей по выбранным условиям — {targeted}',
				sendError: 'Ошибка рассылки'
			}
		},
		sections: {
			hero: 'Текущая погода',
			alerts: 'Погодные оповещения',
			precipHeuristic: 'Осадки в ближайшие 2 часа',
			hourlyRail: 'Почасовой прогноз',
			precipChart: 'График осадков на 24 часа',
			pressure: 'Давление',
			airQuality: 'Качество воздуха и пыльца',
			astronomy: 'Солнце и Луна',
			marine: 'Температура воды',
			today: 'Сводка на сегодня',
			dailyForecast: 'Прогноз на 7 дней'
		},
		astronomy: {
			title: 'Солнце и Луна',
			sunAndMoon: 'Солнце и Луна',
			sunrise: 'Восход',
			sunset: 'Закат',
			daylight: 'Световой день',
			untilSunset: 'Закат через {time}',
			untilSunrise: 'Рассвет через {time}',
			polarDay: 'Полярный день (солнце не заходит)',
			polarNight: 'Полярная ночь (солнце не восходит)',
			moonPhase: 'Фаза Луны',
			illumination: 'Освещённость',
			new_moon: 'Новолуние',
			waxing_crescent: 'Молодая луна',
			first_quarter: 'Первая четверть',
			waxing_gibbous: 'Растущая луна',
			full_moon: 'Полнолуние',
			waning_gibbous: 'Убывающая луна',
			last_quarter: 'Последняя четверть',
			waning_crescent: 'Старая луна',
			daysToFullMoon: 'Полнолуние через ~{days} дн.',
			daysToNewMoon: 'Новолуние через ~{days} дн.',
			todayFullMoon: 'Полнолуние сегодня',
			todayNewMoon: 'Новолуние сегодня'
		},
		scrubber: {
			forecastFor: 'Сегодня, {time}',
			forecastForTomorrow: 'Завтра, {time}',
			resetNow: 'К текущей погоде',
			resetNowShort: 'Сейчас',
			srSelected: 'Выбран прогноз на {time}: {temp}, {condition}'
		},
		airQualityDetails: {
			title: 'Качество воздуха и пыльца',
			subtitle: 'Европейский индекс качества воздуха',
			loading: 'Загрузка…',
			detailsBtn: 'Подробный состав воздуха',
			hideDetailsBtn: 'Скрыть подробности',
			pollutants: 'Загрязняющие вещества',
			who24hNote: 'Это оценка на текущий час. Средние значения за сутки могут отличаться.',
			pollenTitle: 'Пыльца и аллергены',
			noAllergens: 'По доступным данным пыльцы нет.',
			noPollenCoverage: 'Для этого региона нет данных о пыльце',
			unavailable: 'Нет данных о качестве воздуха',
			dominantAllergen: 'Основной аллерген: {name} ({level})',
			good: 'Отличное',
			fair: 'Хорошее',
			moderate: 'Умеренное',
			poor: 'Плохое',
			very_poor: 'Очень плохое',
			hazardous: 'Опасное',
			low: 'Низкий',
			high: 'Высокий',
			very_high: 'Очень высокий',
			none: 'Отсутствует',
			pm2_5: 'Мелкодисперсная пыль (PM2.5)',
			pm10: 'Взвешенные частицы (PM10)',
			nitrogenDioxide: 'Диоксид азота (NO₂)',
			sulphurDioxide: 'Диоксид серы (SO₂)',
			ozone: 'Озон (O₃)',
			carbonMonoxide: 'Угарный газ (CO)',
			alder: 'Ольха',
			birch: 'Берёза',
			grass: 'Злаковые травы',
			mugwort: 'Полынь',
			olive: 'Олива',
			ragweed: 'Амброзия'
		},
		ptr: {
			pull: 'Потяните вниз для обновления',
			release: 'Отпустите для обновления',
			loading: 'Обновляем прогноз…',
			success: 'Прогноз обновлён',
			error: 'Не удалось обновить'
		},
		marineInfo: {
			title: 'Температура воды',
			waterTemp: 'Вода в море: {temp}',
			waves: 'Волны: {height}',
			coastal: 'У побережья'
		}
	}
};

export function getTranslations(lang: Language = DEFAULT_LANGUAGE): Translations {
	return translations[lang] ?? translations[DEFAULT_LANGUAGE];
}

export function t(
	path: string,
	lang: Language = DEFAULT_LANGUAGE,
	params?: Record<string, string | number>
): string {
	const dict = translations[lang] ?? translations[DEFAULT_LANGUAGE];
	const parts = path.split('.');
	let current: unknown = dict;

	for (const part of parts) {
		if (current && typeof current === 'object' && part in current) {
			current = (current as Record<string, unknown>)[part];
		} else {
			return path;
		}
	}

	if (typeof current !== 'string') {
		return path;
	}

	if (!params) {
		return current;
	}

	return current.replace(/\{(\w+)\}/g, (_, key) => {
		return key in params ? String(params[key]) : `{${key}}`;
	});
}
