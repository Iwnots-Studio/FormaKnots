/**
 * Fixed update source (ADR-006). Deliberately not configurable by the user or by remote data:
 * the only host the update check may talk to or open is the project's own GitHub repository.
 */
export const RELEASES_REPO = "Iwnots-Studio/FormaKnots";
export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${RELEASES_REPO}/releases`;
export const RELEASE_DOWNLOAD_PREFIX = `${RELEASES_PAGE_URL}/download/`;

export const CHECK_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_CHARS = 1_000_000;
export const MAX_NOTES_CHARS = 4_000;
export const MAX_ASSETS = 50;
