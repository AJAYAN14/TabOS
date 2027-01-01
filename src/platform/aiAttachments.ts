export const MAX_AI_ATTACHMENTS = 4;
export const MAX_TEXT_ATTACHMENT_BYTES = 200 * 1024;
export const MAX_TEXT_ATTACHMENT_CHARS = 24_000;
export const MAX_IMAGE_SIDE_PX = 1280;
export const IMAGE_COMPRESS_QUALITY = 0.82;

export const TEXT_FILE_EXTENSIONS = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'log',
  'xml',
  'yaml',
  'yml',
]);

export const IMAGE_FILE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

export const AI_ATTACHMENT_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.log',
  '.xml',
  '.yaml',
  '.yml',
].join(',');

export interface AiPendingAttachment {
  id: string;
  kind: 'image' | 'text';
  name: string;
  size: number;
  mimeType: string;
  previewUrl?: string;
  dataBase64?: string;
  textContent?: string;
  truncated?: boolean;
}

export type AiAttachmentReadResult =
  | { ok: true; attachment: AiPendingAttachment }
  | { ok: false; reason: 'unsupported' | 'too_large' | 'read_failed' };

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) {
    return ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type);
  }
  return IMAGE_FILE_EXTENSIONS.has(getFileExtension(file.name));
}

export function isTextFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  if (TEXT_FILE_EXTENSIONS.has(ext)) return true;
  return file.type.startsWith('text/') || file.type === 'application/json';
}

function createAttachmentId(): string {
  return `aiatt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('invalid_data_url'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image_load_failed'));
    img.src = src;
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; dataBase64: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], dataBase64: match[2] };
}

async function compressImageFile(file: File): Promise<{
  mimeType: string;
  dataBase64: string;
  dataUrl: string;
}> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const needsResize = naturalW > MAX_IMAGE_SIDE_PX || naturalH > MAX_IMAGE_SIDE_PX;
  const scale = needsResize ? MAX_IMAGE_SIDE_PX / Math.max(naturalW, naturalH) : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const parsed = parseDataUrl(rawUrl);
    if (!parsed) throw new Error('invalid_data_url');
    return { ...parsed, dataUrl: rawUrl };
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);
  const outputMime = file.type === 'image/png' && !needsResize ? 'image/png' : 'image/jpeg';
  const compressedUrl =
    outputMime === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', IMAGE_COMPRESS_QUALITY);

  const parsed = parseDataUrl(compressedUrl);
  if (!parsed) throw new Error('invalid_data_url');
  return {
    mimeType: parsed.mimeType,
    dataBase64: parsed.dataBase64,
    dataUrl: compressedUrl,
  };
}

export async function readAiAttachment(file: File): Promise<AiAttachmentReadResult> {
  if (isImageFile(file)) {
    if (file.size > 20 * 1024 * 1024) {
      return { ok: false, reason: 'too_large' };
    }
    try {
      const compressed = await compressImageFile(file);
      return {
        ok: true,
        attachment: {
          id: createAttachmentId(),
          kind: 'image',
          name: file.name || 'image.png',
          size: file.size,
          mimeType: compressed.mimeType,
          previewUrl: compressed.dataUrl,
          dataBase64: compressed.dataBase64,
        },
      };
    } catch {
      return { ok: false, reason: 'read_failed' };
    }
  }

  if (isTextFile(file)) {
    if (file.size > MAX_TEXT_ATTACHMENT_BYTES) {
      return { ok: false, reason: 'too_large' };
    }
    try {
      const rawText = await file.text();
      const truncated = rawText.length > MAX_TEXT_ATTACHMENT_CHARS;
      const textContent = truncated
        ? rawText.slice(0, MAX_TEXT_ATTACHMENT_CHARS)
        : rawText;
      return {
        ok: true,
        attachment: {
          id: createAttachmentId(),
          kind: 'text',
          name: file.name,
          size: file.size,
          mimeType: file.type || 'text/plain',
          textContent,
          truncated,
        },
      };
    } catch {
      return { ok: false, reason: 'read_failed' };
    }
  }

  return { ok: false, reason: 'unsupported' };
}

export function buildAttachmentPlaceholderLine(
  attachments: AiPendingAttachment[]
): string {
  if (attachments.length === 0) return '';
  return attachments
    .map((a) => (a.kind === 'image' ? `[图片: ${a.name}]` : `[文件: ${a.name}]`))
    .join(' ');
}

export function buildTextAttachmentPromptBlock(
  attachments: AiPendingAttachment[]
): string {
  const textItems = attachments.filter((a) => a.kind === 'text' && a.textContent);
  if (textItems.length === 0) return '';
  return textItems
    .map((item) => {
      const suffix = item.truncated ? '\n...(内容过长已截断)' : '';
      return `--- 附件文件: ${item.name} ---\n${item.textContent}${suffix}\n--- 附件结束 ---`;
    })
    .join('\n\n');
}
