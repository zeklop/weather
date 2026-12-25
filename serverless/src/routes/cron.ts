import type { Env, SubscriptionRecord, PushPayload, WeatherAlertMessage } from '../types';
import { evaluateWeatherConditions, type OpenMeteoForecastResponse } from '../alerts/evaluator';
import { shouldSendAlertToSubscriber } from '../alerts/dedup';
import { encryptWebPushPayload } from '../crypto/webpush';
import { createVapidAuthHeader, importVapidPrivateKey } from '../crypto/vapid';

interface CityCoord {
	latitude: number;
	longitude: number;
	city_name: string;
}

const CITY_BATCH_SIZE = 30;
// ponytail: sequential fan-out below hits the Workers subrequest ceiling
// (~50/invocation on free plan: 30 cities × (1 forecast + N pushes + D1 writes)).
// Trigger to revisit: totalCities > ~20 with active subscribers, or skipped-city
// errors in logs. Upgrade path: batch sends via ctx.waitUntil / queued invocations.

/**
 * Resolves the hourly array index matching the current wall-clock hour in the
 * forecast's local timezone. Open-Meteo with timezone=auto returns local
 * wall-clock timestamps ("YYYY-MM-DDTHH:00"), so index 0 is always midnight.
 */
export function currentHourIndex(hourlyTime: string[], timezone: string, now: number): number {
	try {
		if (!timezone) return -1;
		const parts = new Intl.DateTimeFormat('en-US', {
			timeZone: timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			hourCycle: 'h23'
		}).formatToParts(new Date(now));
		const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
		const key = `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:00`;
		const index = hourlyTime.findIndex((t) => t.startsWith(key));
		return index;
	} catch {
		return -1;
	}
}

/**
 * Builds the Open-Meteo forecast request for one city. All units are pinned
 * explicitly: evaluator thresholds and alert texts assume m/s, °C and mm.
 * Open-Meteo defaults already bit us once (km/h gusts evaluated as m/s made
 * the severe_wind threshold fire at ~5 m/s) — never rely on them here.
 */
export function buildForecastUrl(city: CityCoord): string {
	return `https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms&temperature_unit=celsius&precipitation_unit=mm&forecast_days=2&timezone=auto`;
}

/**
 * Re-renders the wind gust message in the subscriber's preferred unit. The
 * evaluator emits raw gustMs (m/s); other alert types carry no numbers and
 * pass through unchanged. Unknown stored units degrade to the m/s default.
 */
export function alertForSubscriber(
	alert: WeatherAlertMessage,
	lang: 'en' | 'ru',
	windUnit: string
): WeatherAlertMessage {
	if (alert.gustMs === undefined || windUnit !== 'mph') return alert;
	const mph = Math.round(alert.gustMs * 2.2369);
	const at = alert.hourLabel ? ` ${lang === 'ru' ? 'до' : 'by'} ${alert.hourLabel}` : '';
	return {
		...alert,
		message: (lang === 'ru' ? `Порывы ветра до ${mph} миль/ч` : `Wind gusts up to ${mph} mph`) + at
	};
}

/**
 * Main Cron Entry point. Called every 30 minutes by Cloudflare Triggers.
 */
export async function handleScheduled(env: Env): Promise<{ citiesEvaluated: number; pushesSent: number }> {
	const now = Date.now();
	let pushesSent = 0;
	let forecastsLoaded = 0;
	let failedPushes = 0;
	let skipped = 0;

	// Retention cleanup: prune analytics older than 90 days and alert
	// history older than 30 days (alert_history is scanned by /api/stats/summary).
	const ninetyDaysAgo = now - 90 * 24 * 3600 * 1000;
	const thirtyDaysAgo = now - 30 * 24 * 3600 * 1000;
	try {
		await env.DB.prepare('DELETE FROM analytics_events WHERE timestamp < ?').bind(ninetyDaysAgo).run();
		await env.DB.prepare('DELETE FROM alert_history WHERE timestamp < ?').bind(thirtyDaysAgo).run();
	} catch {
		console.error('Retention cleanup failed');
	}

	// Prepare VAPID keys if configured. A configured-but-invalid private key
	// throws so the cron run fails visibly instead of silently disabling push.
	let vapidPrivateKey: CryptoKey | null = null;
	const publicVapidKey = env.PUBLIC_VAPID_KEY && !env.PUBLIC_VAPID_KEY.includes('PLACEHOLDER') ? env.PUBLIC_VAPID_KEY : '';
	if (env.VAPID_PRIVATE_KEY) {
		vapidPrivateKey = await importVapidPrivateKey(env.VAPID_PRIVATE_KEY);
	}

	// 1. Fetch distinct city coordinates with rotation so every city group is
	// eventually evaluated even when there are more than CITY_BATCH_SIZE groups.
	const totalRow = await env.DB.prepare(
		'SELECT COUNT(*) as count FROM (SELECT 1 FROM subscriptions GROUP BY latitude, longitude)'
	).first<{ count: number }>();
	const totalCities = totalRow?.count || 0;
	if (totalCities === 0) {
		return { citiesEvaluated: 0, pushesSent: 0 };
	}

	const rotation = Math.floor(now / (30 * 60 * 1000));
	const limit = Math.min(totalCities, CITY_BATCH_SIZE);
	const offset = totalCities <= CITY_BATCH_SIZE ? 0 : (rotation * CITY_BATCH_SIZE) % totalCities;
	const page = (size: number, start: number) => env.DB.prepare(`
		SELECT latitude, longitude, MIN(city_name) as city_name
		FROM subscriptions
		GROUP BY latitude, longitude
		ORDER BY latitude, longitude
		LIMIT ? OFFSET ?
	`).bind(size, start).all<CityCoord>();

	const cities = (await page(limit, offset)).results ?? [];
	if (cities.length < limit && offset > 0) {
		cities.push(...((await page(limit - cities.length, 0)).results ?? []));
	}

	for (const city of cities) {
		try {
			// 2. Fetch Open-Meteo for this city (1 request per unique city)
			const res = await fetch(buildForecastUrl(city), { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'WeatherPWA-CloudflareWorker/1.0' } });
			if (!res.ok) continue;

			const forecast = (await res.json()) as OpenMeteoForecastResponse;

			// 3. Evaluate alerts for the current local hour, not midnight
			const nowIndex = currentHourIndex(forecast.hourly?.time || [], forecast.timezone, now);
			if (nowIndex < 0) continue;
			forecastsLoaded++;
			const enAlerts = evaluateWeatherConditions(forecast, 'en', nowIndex);
			const ruAlerts = evaluateWeatherConditions(forecast, 'ru', nowIndex);

			if (enAlerts.length === 0 && ruAlerts.length === 0) {
				continue;
			}

			// 4. Fetch subscribers for this city
			const subsResult = await env.DB.prepare(`
				SELECT * FROM subscriptions
				WHERE latitude = ? AND longitude = ?
			`).bind(city.latitude, city.longitude).all<SubscriptionRecord>();

			const subscribers = subsResult.results || [];
			const delivered = new Map<string, number>();

			for (const sub of subscribers) {
				const alertList = sub.language === 'ru' ? ruAlerts : enAlerts;
				const chosen = alertList.find(alert => shouldSendAlertToSubscriber(sub, alert, now).send);
				if (!chosen) {
					skipped++;
					continue;
				}
				const targetAlert = alertForSubscriber(chosen, sub.language === 'ru' ? 'ru' : 'en', sub.wind_unit);

				// 5. Send push if VAPID is configured
				if (vapidPrivateKey && publicVapidKey) {
					// Per-subscription base path (set at subscribe time). Legacy rows are
					// backfilled to APP_BASE_PATH by the one-off migration, so no fallback
					// here: '' is a legitimate root-domain path and must be preserved.
					const pushResult = await sendWebPush(sub, targetAlert, publicVapidKey, vapidPrivateKey, sub.base_path ?? '', sub.city_name);
					try {
						if (pushResult.success) {
							delivered.set(chosen.type, (delivered.get(chosen.type) ?? 0) + 1);
							pushesSent++;
							// Update last_alert_sent_at
							await env.DB.prepare('UPDATE subscriptions SET last_alert_sent_at = ? WHERE endpoint_hash = ?')
								.bind(now, sub.endpoint_hash)
								.run();
						} else if (pushResult.statusCode === 410 || pushResult.statusCode === 404) {
							// Subscriber unsubscribed or app deleted -> Self clean + log event
							await env.DB.prepare('DELETE FROM subscriptions WHERE endpoint_hash = ?')
								.bind(sub.endpoint_hash)
								.run();
							await env.DB.prepare(`
								INSERT INTO analytics_events (install_id, event_type, platform, city_name, lang, timestamp)
								VALUES (?, 'push_unsubscribed', ?, ?, ?, ?)
							`).bind('sub_' + sub.endpoint_hash.slice(0, 16), sub.platform, sub.city_name, sub.language, now).run();
						} else {
							failedPushes++;
						}
					} catch {
						console.error('Subscription update failed');
					}
				}
			}

			for (const [alertType, cityAlertsSent] of delivered) {
				await env.DB.prepare(`
					INSERT INTO alert_history (city_key, alert_type, recipients_count, timestamp)
					VALUES (?, ?, ?, ?)
				`).bind(city.city_name, alertType, cityAlertsSent, now).run();
			}
		} catch {
			console.error('City processing failed');
		}
	}

	console.info('Weather run', {
		selected: cities.length, forecastsLoaded, skipped, pushesSent, failedPushes,
		durationMs: Date.now() - now
	});
	return { citiesEvaluated: cities.length, pushesSent };
}

/**
 * Dispatches an encrypted RFC 8291 Web Push message to the push gateway.
 */
export async function sendWebPush(
	sub: SubscriptionRecord,
	alert: PushPayload,
	publicVapidKey: string,
	privateKey: CryptoKey,
	basePath = '',
	cityName = ''
): Promise<{ success: boolean; statusCode?: number; error?: string }> {
	try {
		// City name comes from the subscriber row — stored in that subscriber's
		// language at subscribe/sync time, so no extra localization needed.
		const title = cityName ? `${cityName}: ${alert.title}` : alert.title || 'Gradus';
		const payloadJSON = JSON.stringify({
			title,
			body: alert.message,
			icon: `${basePath}/icons/app/icon-192.png`,
			badge: `${basePath}/icons/app/icon-192.png`,
			tag: alert.type,
			data: {
				url: `${basePath}/`,
				alertId: alert.id,
				timestamp: Date.now()
			}
		});

		const encrypted = await encryptWebPushPayload(payloadJSON, sub.p256dh, sub.auth);
		const vapidHeader = await createVapidAuthHeader(sub.endpoint, publicVapidKey, privateKey);

		const headers: Record<string, string> = {
			'Content-Type': 'application/octet-stream',
			'Content-Encoding': encrypted.contentEncoding,
			Authorization: vapidHeader.authorization,
			TTL: '7200', // 2 hours
			Urgency: alert.severity === 'severe' ? 'high' : 'normal'
		};

		// Apple APNs specific headers
		if (sub.endpoint.includes('push.apple.com')) {
			headers['apns-push-type'] = 'alert';
			headers['apns-priority'] = alert.severity === 'severe' ? '10' : '5';
			headers['apns-expiration'] = String(Math.floor(Date.now() / 1000) + 7200);
		}

		const response = await fetch(sub.endpoint, {
			method: 'POST',
			headers,
			signal: AbortSignal.timeout(10000),
			body: new Uint8Array(encrypted.body)
		});

		if (response.status === 201 || response.status === 200 || response.status === 202) {
			return { success: true, statusCode: response.status };
		}

		return { success: false, statusCode: response.status, error: await response.text() };
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err);
		return { success: false, error: message };
	}
}
