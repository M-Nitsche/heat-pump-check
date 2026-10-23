// Shared by the browser and the Pages Function; kept free of imports so the client bundle stays small.
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
/** Base64 payload limit per request. */
export const MAX_DATA_CHARS = 8 * 1024 * 1024;
/** Largest file the browser will read: base64 inflates by 4/3. */
export const MAX_UPLOAD_BYTES = Math.floor((MAX_DATA_CHARS * 3) / 4);
