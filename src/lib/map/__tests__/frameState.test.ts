import { describe, expect, it } from 'vitest';
import { nextPlayFrameIndex, shouldConfirmFrameLoad } from '../frameState';

describe('map frame state invariants', () => {
	describe('shouldConfirmFrameLoad', () => {
		const url = 'https://tilecache.rainviewer.com/v2/radar/f1/512/{z}/{x}/{y}/2/1_1.png';

		it('confirms only when style is ready, URL matches applied & live source, content seen, and tiles loaded', () => {
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(true);
		});

		it('rejects early confirmation before style.load or before content reload / tile completion', () => {
			expect(
				shouldConfirmFrameLoad({
					styleReady: false,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: false,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: false
				})
			).toBe(false);
		});

		it('rejects confirmation when no frame is pending or source is still loading', () => {
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: '',
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: false,
					tilesLoaded: true
				})
			).toBe(false);
		});

		it('rejects stale confirmation when applied or live source URL differs from pending', () => {
			const oldUrl = 'https://tilecache.rainviewer.com/v2/radar/f0/512/{z}/{x}/{y}/2/1_1.png';
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: oldUrl,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: oldUrl,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: undefined,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
		});
		it('requires a fresh content reload after retry before confirming the recovered frame', () => {
			// Before resetOverlaySource() fires a new `content` event, a retry must stay unconfirmed.
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: false,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(false);
			// Once the recreated source emits `content` and finishes fetching all tiles, it confirms.
			expect(
				shouldConfirmFrameLoad({
					styleReady: true,
					pendingTileUrl: url,
					appliedTileUrl: url,
					sourceTileUrl: url,
					contentSeen: true,
					isSourceLoaded: true,
					tilesLoaded: true
				})
			).toBe(true);
		});
	});

	describe('nextPlayFrameIndex', () => {
		it('advances normally and wraps from last frame to first', () => {
			expect(nextPlayFrameIndex({ frameCount: 4, activeFrameIndex: 0, frameTimedOut: false })).toBe(1);
			expect(nextPlayFrameIndex({ frameCount: 4, activeFrameIndex: 3, frameTimedOut: false })).toBe(0);
		});

		it('retries the timed-out frame instead of skipping it', () => {
			expect(nextPlayFrameIndex({ frameCount: 4, activeFrameIndex: 1, frameTimedOut: true })).toBe(1);
		});
	});
});
