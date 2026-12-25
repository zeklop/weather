import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handleScheduled } from '../routes/cron';
import { handlePing, handleStatsSummary } from '../routes/stats';
import { handleSubscribe } from '../routes/subscribe';
import type { Env } from '../types';

// Exercise real SQLite queries against the shipped schema, with D1-shaped results.
let db: DatabaseSync;
let env: Env;
beforeEach(() => {
	db = new DatabaseSync(':memory:');
	db.exec(readFileSync('serverless/schema.sql', 'utf8'));
	env = {
		ADMIN_TOKEN: 'fixture',
		DB: {
			prepare(sql: string) {
				const statement = db.prepare(sql);
				let args: SQLInputValue[] = [];
				return {
					bind(...values: SQLInputValue[]) { args = values; return this; },
					async run() { return { success: true, meta: statement.run(...args) }; },
					async first() { return statement.get(...args) ?? null; },
					async all() { return { results: statement.all(...args), success: true }; }
				};
			}
		}
	} as unknown as Env;
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	db.close();
});

function request(body: unknown, ip = 1) {
	return new Request('https://example.test', {
		method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.' + ip }, body: JSON.stringify(body)
	});
}

async function subscribe(i: number, flags?: Record<string, boolean>) {
	const res = await handleSubscribe(request({
		endpoint: 'https://fcm.googleapis.com/fcm/send/fixture-' + i,
		keys: { auth: 'A'.repeat(22), p256dh: 'B'.repeat(87) },
		latitude: i, longitude: 10, alert_types: flags
	}, i), env);
	expect(res.status).toBe(200);
}

it.each([7, 31])('fills each rotation and covers all %i cities', async count => {
	const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000);
	for (let i = 1; i <= count; i++) await subscribe(i);
	const requested = new Set<string>();
	vi.stubGlobal('fetch', async (url: string) => {
		requested.add(new URL(url).searchParams.get('latitude')!);
		return new Response(null, { status: 503 });
	});
	const scheduled = await handleScheduled(env);
	expect(scheduled.citiesEvaluated).toBe(Math.min(30, count));
	expect(requested.size).toBe(Math.min(30, count));
	now.mockReturnValue(3_600_000);
	await handleScheduled(env);
	expect(requested.size).toBe(count);
});

it('merges preferences without recording a new subscription for each sync', async () => {
	await subscribe(1, { rain: false });
	await subscribe(1, { quietHours: false });
	await subscribe(1);
	const row = db.prepare('SELECT alert_types FROM subscriptions').get()!;
	expect(JSON.parse(String(row.alert_types))).toEqual({ rain: false, quietHours: false, severe: true, freeze: true });
	expect(db.prepare('SELECT COUNT(*) AS n FROM analytics_events').get()?.n).toBe(1);
});

it('counts active browsers per UTC day separately from subscriptions', async () => {
	const now = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 25, 23, 55));
	await subscribe(2);
	const ping = async () => handlePing(request({ install_id: 'fixture', city_name: 'ignored' }), env);
	await ping();
	await ping();
	now.mockReturnValue(Date.UTC(2026, 11, 26, 0, 5));
	await ping();
	const res = await handleStatsSummary(new Request('https://example.test', {
		headers: { Authorization: 'Bearer fixture' }
	}), env);
	expect(res.status).toBe(200);
	const summary = await res.json();
	expect(summary).toMatchObject({ activeLast7Days: 1, funnel: { totalInstalls: 1, pushOptIns: 1 } });
	expect(summary.dailyActivity.slice(-2).map((d: { opens: number }) => d.opens)).toEqual([1, 1]);
	expect(db.prepare("SELECT city_name FROM analytics_events WHERE event_type = 'install_open'").all())
		.toEqual([{ city_name: '' }, { city_name: '' }]);
});

it('prunes old events even with no subscriptions', async () => {
	db.exec("INSERT INTO alert_history(city_key, alert_type, recipients_count, timestamp) VALUES ('A','test',1,1)");
	await handleScheduled(env);
	expect(db.prepare('SELECT COUNT(*) AS n FROM alert_history').get()?.n).toBe(0);
});
