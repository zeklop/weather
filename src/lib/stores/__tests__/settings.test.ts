import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY, createSettingsStore } from '../settings.svelte';
import { makeMemoryStorage } from './memoryStorage';

const NOW = 1_752_000_000_000;

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('createSettingsStore', () => {
	it('defaults theme/system, badgeEnabled true, no last update, and language from the browser (ru-RU → ru)', () => {
		vi.stubGlobal('navigator', { language: 'ru-RU' });
		const store = createSettingsStore(makeMemoryStorage());

		expect(store.theme).toBe('system');
		expect(store.language).toBe('ru');
		expect(store.badgeEnabled).toBe(true);
		expect(store.lastUpdated).toBeNull();
		expect(store.alertsEnabled).toBe(false);
		expect(store.precipitationAlerts).toBe(true);
		expect(store.severeAlerts).toBe(true);
		expect(store.freezeAlerts).toBe(true);
		expect(store.quietHoursEnabled).toBe(true);
	});

	it('falls back to en when the browser locale is unsupported', () => {
		vi.stubGlobal('navigator', { language: 'de-DE' });
		const store = createSettingsStore(makeMemoryStorage());

		expect(store.language).toBe('en');
	});

	it('defaults units from browser locale (en-US → fahrenheit/inhg)', () => {
		vi.stubGlobal('navigator', { language: 'en-US' });
		const store = createSettingsStore(makeMemoryStorage());

		expect(store.tempUnit).toBe('fahrenheit');
		expect(store.pressureUnit).toBe('inhg');
	});

	it('defaults units from ru locale (ru-RU → celsius/mmhg)', () => {
		vi.stubGlobal('navigator', { language: 'ru-RU' });
		const store = createSettingsStore(makeMemoryStorage());

		expect(store.tempUnit).toBe('celsius');
		expect(store.pressureUnit).toBe('mmhg');
	});

	it('setTempUnit/setPressureUnit update, persist, and reload', () => {
		vi.stubGlobal('navigator', { language: 'en-US' });
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		store.setTempUnit('celsius');
		store.setPressureUnit('hpa');
		expect(store.tempUnit).toBe('celsius');
		expect(store.pressureUnit).toBe('hpa');
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			tempUnit: 'celsius',
			pressureUnit: 'hpa'
		});

		const fresh = createSettingsStore(storage);
		expect(fresh.tempUnit).toBe('celsius');
		expect(fresh.pressureUnit).toBe('hpa');
	});

	it('falls back to locale-detected units when persisted settings lack unit keys', () => {
		vi.stubGlobal('navigator', { language: 'en-US' });
		const storage = makeMemoryStorage();
		storage.setItem(
			STORAGE_KEY,
			JSON.stringify({ schemaVersion: 1, theme: 'system', lastUpdated: null })
		);

		const store = createSettingsStore(storage);
		expect(store.tempUnit).toBe('fahrenheit');
		expect(store.pressureUnit).toBe('inhg');
	});

	it('setBadgeEnabled updates badgeEnabled and persists it', () => {
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		expect(store.badgeEnabled).toBe(true);
		store.setBadgeEnabled(false);
		expect(store.badgeEnabled).toBe(false);
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			badgeEnabled: false
		});

		const fresh = createSettingsStore(storage);
		expect(fresh.badgeEnabled).toBe(false);
	});

	it('setTheme updates the theme and persists it', () => {
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		store.setTheme('dark');
		expect(store.theme).toBe('dark');
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			theme: 'dark'
		});

		store.setTheme('light');
		expect(store.theme).toBe('light');
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			theme: 'light'
		});

		store.setTheme('system');
		expect(store.theme).toBe('system');
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			theme: 'system'
		});

		const fresh = createSettingsStore(storage);
		expect(fresh.theme).toBe('system');
	});

	it('persists and updates alert toggles', () => {
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		store.setAlertsEnabled(true);
		store.setPrecipitationAlerts(false);
		store.setSevereAlerts(true);
		store.setFreezeAlerts(false);
		store.setQuietHoursEnabled(false);

		expect(store.alertsEnabled).toBe(true);
		expect(store.precipitationAlerts).toBe(false);
		expect(store.severeAlerts).toBe(true);
		expect(store.freezeAlerts).toBe(false);
		expect(store.quietHoursEnabled).toBe(false);

		const fresh = createSettingsStore(storage);
		expect(fresh.alertsEnabled).toBe(true);
		expect(fresh.precipitationAlerts).toBe(false);
		expect(fresh.freezeAlerts).toBe(false);
		expect(fresh.quietHoursEnabled).toBe(false);
	});

	it('setLanguage updates the language and persists it', () => {
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		store.setLanguage('ru');

		expect(store.language).toBe('ru');
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			theme: 'system',
			language: 'ru',
			lastUpdated: null,
			alertsEnabled: false,
			precipitationAlerts: true,
			severeAlerts: true,
			freezeAlerts: true,
			quietHoursEnabled: true
		});

		const fresh = createSettingsStore(storage);
		expect(fresh.language).toBe('ru');
	});

	it('migrates legacy settings payload without language field gracefully to en', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'dark', lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('dark');
		expect(store.language).toBe('en');
		expect(store.badgeEnabled).toBe(true);
		expect(store.lastUpdated).toBe(NOW);
	});

	it('restores persisted badgeEnabled false', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'light', badgeEnabled: false, lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('light');
		expect(store.badgeEnabled).toBe(false);
	});

	it('restores persisted ru language', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'light', language: 'ru', lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('light');
		expect(store.language).toBe('ru');
		expect(store.lastUpdated).toBe(NOW);
	});

	it('falls back invalid language to en while preserving theme and lastUpdated', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'light', language: 'fr', lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('light');
		expect(store.language).toBe('en');
		expect(store.lastUpdated).toBe(NOW);
	});

	it('touchLastUpdated records and persists the timestamp', () => {
		const storage = makeMemoryStorage();
		const store = createSettingsStore(storage);

		store.touchLastUpdated(NOW);

		expect(store.lastUpdated).toBe(NOW);
		expect(JSON.parse(storage.getItem(STORAGE_KEY)!)).toMatchObject({
			theme: 'system',
			language: 'en',
			lastUpdated: NOW,
			alertsEnabled: false,
			precipitationAlerts: true,
			severeAlerts: true,
			freezeAlerts: true,
			quietHoursEnabled: true
		});

		const fresh = createSettingsStore(storage);
		expect(fresh.lastUpdated).toBe(NOW);
		expect(fresh.theme).toBe('system');
		expect(fresh.language).toBe('en');
	});

	it('touchLastUpdated defaults to Date.now()', () => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);

		const store = createSettingsStore(makeMemoryStorage());
		store.touchLastUpdated();

		expect(store.lastUpdated).toBe(NOW);
	});

	it('is ready for the Phase 2 dark theme', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'dark', lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('dark');
		expect(store.lastUpdated).toBe(NOW);
	});

	it('self-heals corrupt settings JSON to defaults', () => {
		const storage = makeMemoryStorage({ [STORAGE_KEY]: 'nope{' });

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('system');
		expect(store.lastUpdated).toBeNull();
		expect(storage.getItem(STORAGE_KEY)).toBeNull();
	});

	it('self-heals settings with an unknown theme to defaults', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'neon', lastUpdated: NOW })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('system');
		expect(storage.getItem(STORAGE_KEY)).toBeNull();
	});

	it('self-heals settings with a non-numeric lastUpdated to defaults', () => {
		const storage = makeMemoryStorage({
			[STORAGE_KEY]: JSON.stringify({ theme: 'light', lastUpdated: 'вчера' })
		});

		const store = createSettingsStore(storage);

		expect(store.theme).toBe('system');
		expect(store.lastUpdated).toBeNull();
		expect(storage.getItem(STORAGE_KEY)).toBeNull();
	});

	it('keeps working in memory when storage is unavailable', () => {
		const store = createSettingsStore(null);

		store.touchLastUpdated(NOW);

		expect(store.lastUpdated).toBe(NOW);
		expect(store.theme).toBe('system');
	});

	describe('sections customization & ordering', () => {
		it('initializes with default section order and all visible', () => {
			const store = createSettingsStore(makeMemoryStorage());
			expect(store.sectionOrder[0]).toBe('hero');
			expect(store.sectionOrder[1]).toBe('alerts');
			expect(store.visibleSections.hero).toBe(true);
			expect(store.visibleSections.astronomy).toBe(true);
		});

		it('moveSection shifts order up and down without moving hero and alerts', () => {
			const storage = makeMemoryStorage();
			const store = createSettingsStore(storage);

			// Trying to move hero or alerts does nothing
			store.moveSection('hero', 'down');
			expect(store.sectionOrder[0]).toBe('hero');
			store.moveSection('alerts', 'up');
			expect(store.sectionOrder[1]).toBe('alerts');

			// Move index 2 (precipHeuristic) down
			const initialThird = store.sectionOrder[2];
			const initialFourth = store.sectionOrder[3];
			store.moveSection(initialThird, 'down');

			expect(store.sectionOrder[2]).toBe(initialFourth);
			expect(store.sectionOrder[3]).toBe(initialThird);

			// Move it back up
			store.moveSection(initialThird, 'up');
			expect(store.sectionOrder[2]).toBe(initialThird);
		});

		it('setSectionVisible toggles visibility but keeps locked sections true', () => {
			const storage = makeMemoryStorage();
			const store = createSettingsStore(storage);

			store.setSectionVisible('hero', false); // locked
			expect(store.visibleSections.hero).toBe(true);

			store.setSectionVisible('astronomy', false);
			expect(store.visibleSections.astronomy).toBe(false);

			store.setSectionVisible('astronomy', true);
			expect(store.visibleSections.astronomy).toBe(true);
		});

		it('migrates legacy metrics order and hidden state to pressure without resetting other preferences', () => {
			const storage = makeMemoryStorage();
			storage.setItem(
				STORAGE_KEY,
				JSON.stringify({
					schemaVersion: 1,
					theme: 'dark',
					language: 'ru',
					tempUnit: 'fahrenheit',
					pressureUnit: 'hpa',
					windUnit: 'mph',
					precipUnit: 'in',
					lastUpdated: 123456,
					alertsEnabled: true,
					precipitationAlerts: false,
					severeAlerts: true,
					freezeAlerts: false,
					quietHoursEnabled: false,
					badgeEnabled: false,
					sectionOrder: ['hero', 'alerts', 'metrics', 'hourlyRail', 'astronomy'],
					visibleSections: {
						hero: true,
						alerts: true,
						metrics: false,
						airQuality: false,
						astronomy: true
					}
				})
			);

			const store = createSettingsStore(storage);
			expect(store.sectionOrder[2]).toBe('pressure');
			expect(store.sectionOrder).not.toContain('metrics');
			expect(store.visibleSections.pressure).toBe(false);
			expect(store.visibleSections.airQuality).toBe(false);
			expect(store.theme).toBe('dark');
			expect(store.language).toBe('ru');
			expect(store.tempUnit).toBe('fahrenheit');
			expect(store.pressureUnit).toBe('hpa');
			expect(store.windUnit).toBe('mph');
			expect(store.precipUnit).toBe('in');
			expect(store.alertsEnabled).toBe(true);
			expect(store.quietHoursEnabled).toBe(false);

			// Saving any unrelated preference persists migrated schema and survives reload.
			store.setSectionVisible('astronomy', false);
			const reloaded = createSettingsStore(storage);
			expect(reloaded.sectionOrder[2]).toBe('pressure');
			expect(reloaded.visibleSections.pressure).toBe(false);
			expect(reloaded.visibleSections.airQuality).toBe(false);
			expect(reloaded.visibleSections.astronomy).toBe(false);
			expect(reloaded.theme).toBe('dark');
		});

		it('resetSections restores defaults', () => {
			const storage = makeMemoryStorage();
			const store = createSettingsStore(storage);

			store.setSectionVisible('astronomy', false);
			store.moveSection('pressure', 'up');

			store.resetSections();
			expect(store.visibleSections.astronomy).toBe(true);
			expect(store.sectionOrder[0]).toBe('hero');
			expect(store.sectionOrder[1]).toBe('alerts');
		});
	});
});