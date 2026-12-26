export interface FrameLoadCheck {
	styleReady: boolean;
	pendingTileUrl: string;
	appliedTileUrl: string;
	sourceTileUrl: string | undefined;
	contentSeen: boolean;
	isSourceLoaded: boolean;
	tilesLoaded: boolean;
}

/**
 * Confirms a pending precipitation frame only when the MapLibre style is ready,
 * the active source actually points to the requested URL, its content reload has run,
 * and both the source and all active tiles report loaded.
 */
export function shouldConfirmFrameLoad(check: FrameLoadCheck): boolean {
	if (!check.styleReady || !check.pendingTileUrl) return false;
	if (!check.contentSeen) return false;
	if (check.appliedTileUrl !== check.pendingTileUrl) return false;
	if (check.sourceTileUrl !== check.pendingTileUrl) return false;
	return check.isSourceLoaded && check.tilesLoaded;
}

export interface NextPlayFrameParams {
	frameCount: number;
	activeFrameIndex: number;
	frameTimedOut: boolean;
}

/**
 * Returns the next frame index when starting playback.
 * After a timeout on a frame, retries that frame instead of skipping it.
 */
export function nextPlayFrameIndex(params: NextPlayFrameParams): number {
	const { frameCount, activeFrameIndex, frameTimedOut } = params;
	if (frameCount <= 0) return 0;
	if (frameTimedOut) {
		return Math.max(0, Math.min(frameCount - 1, activeFrameIndex));
	}
	return activeFrameIndex === frameCount - 1 ? 0 : activeFrameIndex + 1;
}
