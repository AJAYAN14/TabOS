import type { AuthErrorCode } from './types';

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export type AllowedAvatarMimeType = (typeof ALLOWED_AVATAR_MIME_TYPES)[number];

export const AVATAR_BUCKET = 'tabos_avatars';
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_OUTPUT_SIZE = 256;
export const AVATAR_STATIC_TARGET_BYTES = 200 * 1024;
export const GOOGLE_AVATAR_TARGET_SIZE = 512;

const GOOGLE_AVATAR_HOST_RE = /^lh\d+\.googleusercontent\.com$/i;
const GOOGLE_AVATAR_EQ_SIZE_RE = /(=s)(\d+)(-[a-z0-9-]+)?$/i;
const GOOGLE_AVATAR_PATH_SIZE_RE = /(\/s)(\d+)(-[a-z0-9-]+)?(?=\/[^/]*$)/i;

export const MIME_TO_EXT: Record<AllowedAvatarMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export interface ProcessedAvatarResult {
  ok: true;
  blob: Blob;
  contentType: AllowedAvatarMimeType;
  ext: string;
}

export function validateAvatarFileMeta(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: true; mimeType: AllowedAvatarMimeType } | { ok: false; code: AuthErrorCode } {
  const mime = (file.type || '').toLowerCase().trim();
  const isAllowed = (ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(mime);
  if (!isAllowed) {
    return { ok: false, code: 'invalid_avatar_file' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, code: 'invalid_avatar_file' };
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return { ok: false, code: 'avatar_too_large' };
  }
  return { ok: true, mimeType: mime as AllowedAvatarMimeType };
}

export function detectImageMimeFromMagicBytes(bytes: Uint8Array): AllowedAvatarMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function extractAvatarStoragePath(avatarUrl: string): string | null {
  if (!avatarUrl) return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  try {
    const parsed = new URL(avatarUrl);
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = parsed.pathname.slice(idx + marker.length);
    const decoded = decodeURIComponent(rawPath);
    if (!decoded || decoded.includes('..') || decoded.startsWith('/')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function isCustomAvatarStorageUrl(avatarUrl: string): boolean {
  return extractAvatarStoragePath(avatarUrl) !== null;
}

export function upgradeGoogleAvatarUrl(
  avatarUrl: string,
  targetSize: number = GOOGLE_AVATAR_TARGET_SIZE
): string {
  if (!avatarUrl || !Number.isFinite(targetSize) || targetSize <= 0) {
    return avatarUrl;
  }

  let parsed: URL;
  try {
    parsed = new URL(avatarUrl);
  } catch {
    return avatarUrl;
  }

  if (parsed.protocol !== 'https:' || !GOOGLE_AVATAR_HOST_RE.test(parsed.hostname)) {
    return avatarUrl;
  }

  const normalizedTarget = Math.max(1, Math.round(targetSize));
  const eqMatch = GOOGLE_AVATAR_EQ_SIZE_RE.exec(parsed.pathname);
  if (eqMatch) {
    const currentSize = Number(eqMatch[2]);
    // 0 表示 Google 原图，避免反向降级
    if (currentSize === 0 || currentSize >= normalizedTarget) {
      return avatarUrl;
    }
    parsed.pathname =
      parsed.pathname.slice(0, eqMatch.index) +
      `${eqMatch[1]}${normalizedTarget}${eqMatch[3] ?? ''}`;
    return parsed.toString();
  }

  const pathMatch = GOOGLE_AVATAR_PATH_SIZE_RE.exec(parsed.pathname);
  if (pathMatch) {
    const currentSize = Number(pathMatch[2]);
    if (currentSize === 0 || currentSize >= normalizedTarget) {
      return avatarUrl;
    }
    parsed.pathname =
      parsed.pathname.slice(0, pathMatch.index) +
      `${pathMatch[1]}${normalizedTarget}${pathMatch[3] ?? ''}` +
      parsed.pathname.slice(pathMatch.index + pathMatch[0].length);
    return parsed.toString();
  }

  return avatarUrl;
}

export function resolveEffectiveAvatarUrl(params: {
  profileAvatarUrl?: string | null;
  metaPictureUrl?: string | null;
  metaAvatarUrl?: string | null;
}): { avatarUrl: string; isCustomAvatar: boolean } {
  const isSafe = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const profileRaw = typeof params.profileAvatarUrl === 'string' ? params.profileAvatarUrl.trim() : '';
  const metaPictureRaw = typeof params.metaPictureUrl === 'string' ? params.metaPictureUrl.trim() : '';
  const metaAvatarRaw = typeof params.metaAvatarUrl === 'string' ? params.metaAvatarUrl.trim() : '';

  const safeProfile = isSafe(profileRaw) ? profileRaw : '';
  if (safeProfile && isCustomAvatarStorageUrl(safeProfile)) {
    return { avatarUrl: safeProfile, isCustomAvatar: true };
  }

  const safeMetaPicture =
    isSafe(metaPictureRaw) && !isCustomAvatarStorageUrl(metaPictureRaw) ? metaPictureRaw : '';
  const safeMetaAvatar =
    isSafe(metaAvatarRaw) && !isCustomAvatarStorageUrl(metaAvatarRaw) ? metaAvatarRaw : '';

  const resolved = safeMetaPicture || safeMetaAvatar || safeProfile;
  return {
    avatarUrl: upgradeGoogleAvatarUrl(resolved),
    isCustomAvatar: false,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodeImageElement(blob: Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image_decode_failed'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function drawCenteredSquareToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_OUTPUT_SIZE;
  canvas.height = AVATAR_OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('canvas_2d_unavailable');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try {
      const side = Math.min(bitmap.width, bitmap.height);
      const sx = Math.max(0, Math.floor((bitmap.width - side) / 2));
      const sy = Math.max(0, Math.floor((bitmap.height - side) / 2));
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);
      return canvas;
    } finally {
      bitmap.close();
    }
  }

  const img = await decodeImageElement(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const side = Math.min(w, h);
  const sx = Math.max(0, Math.floor((w - side) / 2));
  const sy = Math.max(0, Math.floor((h - side) / 2));
  ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);
  return canvas;
}

export async function processAvatarFile(
  file: File
): Promise<ProcessedAvatarResult | { ok: false; code: AuthErrorCode }> {
  const metaCheck = validateAvatarFileMeta(file);
  if (!metaCheck.ok) {
    return metaCheck;
  }

  let detectedMime: AllowedAvatarMimeType | null = null;
  try {
    const headerBuffer = await file.slice(0, 16).arrayBuffer();
    detectedMime = detectImageMimeFromMagicBytes(new Uint8Array(headerBuffer));
  } catch {
    return { ok: false, code: 'invalid_avatar_file' };
  }

  if (!detectedMime) {
    return { ok: false, code: 'invalid_avatar_file' };
  }

  // GIF 动图原样保留帧动画，不经 Canvas 压扁
  if (detectedMime === 'image/gif') {
    if (file.size > AVATAR_MAX_BYTES) {
      return { ok: false, code: 'avatar_too_large' };
    }
    return {
      ok: true,
      blob: file,
      contentType: 'image/gif',
      ext: MIME_TO_EXT['image/gif'],
    };
  }

  if (typeof document === 'undefined') {
    return {
      ok: true,
      blob: file,
      contentType: detectedMime,
      ext: MIME_TO_EXT[detectedMime],
    };
  }

  try {
    const canvas = await drawCenteredSquareToCanvas(file);
    const qualities = [0.88, 0.76, 0.64, 0.52];
    let bestBlob: Blob | null = null;
    let bestType: AllowedAvatarMimeType = 'image/webp';

    for (const q of qualities) {
      const candidate = await canvasToBlob(canvas, 'image/webp', q);
      if (candidate && candidate.type === 'image/webp') {
        bestBlob = candidate;
        bestType = 'image/webp';
        if (candidate.size <= AVATAR_STATIC_TARGET_BYTES) {
          break;
        }
      } else {
        break;
      }
    }

    if (!bestBlob) {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
      if (jpegBlob && jpegBlob.type === 'image/jpeg') {
        bestBlob = jpegBlob;
        bestType = 'image/jpeg';
      }
    }

    if (!bestBlob) {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      if (pngBlob && pngBlob.type === 'image/png') {
        bestBlob = pngBlob;
        bestType = 'image/png';
      }
    }

    if (!bestBlob) {
      return { ok: false, code: 'invalid_avatar_file' };
    }
    if (bestBlob.size > AVATAR_MAX_BYTES) {
      return { ok: false, code: 'avatar_too_large' };
    }

    return {
      ok: true,
      blob: bestBlob,
      contentType: bestType,
      ext: MIME_TO_EXT[bestType],
    };
  } catch {
    return { ok: false, code: 'invalid_avatar_file' };
  }
}
