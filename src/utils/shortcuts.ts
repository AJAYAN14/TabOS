import type { ShortcutActionId, ShortcutsSettings } from '../types';

export const CUSTOMIZABLE_SHORTCUT_IDS: ReadonlyArray<ShortcutActionId> = [
  'toggleAi',
  'openDesktopSearch',
  'undo',
  'prevScreen',
  'nextScreen',
  'openSettings',
  'openShortcutHelp',
  'toggleEditMode',
  'openAddLibrary',
  'nextWallpaper',
];

export const DEFAULT_SHORTCUTS: Readonly<Record<ShortcutActionId, string>> = {
  toggleAi: 'Mod+K',
  openDesktopSearch: '/',
  undo: 'Mod+Z',
  prevScreen: 'ArrowLeft',
  nextScreen: 'ArrowRight',
  openSettings: 'Mod+,',
  openShortcutHelp: '?',
  toggleEditMode: 'Mod+E',
  openAddLibrary: 'Mod+Shift+A',
  nextWallpaper: 'Alt+W',
};

const MODIFIER_KEYS = new Set(['Control', 'Meta', 'Alt', 'Shift', 'OS']);
const RESERVED_KEYS = new Set(['Escape', 'Tab', 'Dead', 'Process', 'Unidentified']);

const SPECIAL_KEY_CANONICAL: Record<string, string> = {
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  enter: 'Enter',
  backspace: 'Backspace',
  delete: 'Delete',
  space: 'Space',
  ' ': 'Space',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
};

const KEY_DISPLAY_MAP: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Enter: '↵',
  Backspace: '⌫',
  Delete: 'Del',
  Space: 'Space',
  Escape: 'Esc',
};

export interface ParsedShortcut {
  mod: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform =
    nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function canonicalizeKey(rawKey: string): string | null {
  const trimmed = rawKey === ' ' ? ' ' : rawKey.trim();
  if (!trimmed) return null;
  if (MODIFIER_KEYS.has(trimmed) || RESERVED_KEYS.has(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (SPECIAL_KEY_CANONICAL[lower]) {
    return SPECIAL_KEY_CANONICAL[lower];
  }
  if (/^f([1-9]|1[0-2])$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (trimmed.length === 1) {
    return /^[a-z]$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
  }
  return null;
}

export function parseShortcutBinding(binding: string): ParsedShortcut | null {
  if (typeof binding !== 'string' || !binding.trim()) return null;
  const tokens = binding.split('+');
  let mod = false;
  let alt = false;
  let shift = false;
  let keyPart = '';

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '' && i === tokens.length - 1 && tokens.length >= 2 && tokens[i - 1] === '') {
      keyPart = '+';
      continue;
    }
    const lower = token.trim().toLowerCase();
    if (lower === 'mod' || lower === 'meta' || lower === 'cmd' || lower === 'ctrl' || lower === 'control') {
      mod = true;
    } else if (lower === 'alt' || lower === 'option' || lower === 'opt') {
      alt = true;
    } else if (lower === 'shift') {
      shift = true;
    } else {
      if (keyPart) return null;
      keyPart = token;
    }
  }

  const key = canonicalizeKey(keyPart);
  if (!key) return null;
  return { mod, alt, shift, key };
}

export function serializeShortcut(parsed: ParsedShortcut): string {
  const parts: string[] = [];
  if (parsed.mod) parts.push('Mod');
  if (parsed.alt) parts.push('Alt');
  if (parsed.shift) parts.push('Shift');
  parts.push(parsed.key);
  return parts.join('+');
}

export function isValidShortcutBinding(raw: unknown): raw is string {
  return typeof raw === 'string' && parseShortcutBinding(raw) !== null;
}

export function normalizeShortcutsSettings(raw: unknown): ShortcutsSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const normalized: ShortcutsSettings = {};
  const used = new Set<string>();

  for (const id of CUSTOMIZABLE_SHORTCUT_IDS) {
    const candidate = input[id];
    if (!isValidShortcutBinding(candidate)) continue;
    const parsed = parseShortcutBinding(candidate);
    if (!parsed) continue;
    const canonical = serializeShortcut(parsed);
    if (canonical === DEFAULT_SHORTCUTS[id]) continue;
    if (used.has(canonical)) continue;
    used.add(canonical);
    normalized[id] = canonical;
  }

  return normalized;
}

export function resolveShortcutMap(
  overrides?: ShortcutsSettings
): Record<ShortcutActionId, string> {
  const clean = normalizeShortcutsSettings(overrides);
  const resolved: Record<ShortcutActionId, string> = { ...DEFAULT_SHORTCUTS };
  for (const id of CUSTOMIZABLE_SHORTCUT_IDS) {
    const custom = clean[id];
    if (custom) {
      resolved[id] = custom;
    }
  }
  return resolved;
}

export function hasCustomShortcuts(overrides?: ShortcutsSettings): boolean {
  const resolved = resolveShortcutMap(overrides);
  return CUSTOMIZABLE_SHORTCUT_IDS.some((id) => resolved[id] !== DEFAULT_SHORTCUTS[id]);
}

export function normalizeShortcutFromEvent(e: KeyboardEvent): string | null {
  if (e.isComposing) return null;
  const key = canonicalizeKey(e.key);
  if (!key) return null;

  const mod = Boolean(e.metaKey || e.ctrlKey);
  const alt = Boolean(e.altKey);
  const shift = Boolean(e.shiftKey);

  // 对于单字符标点符号（如 Shift+/ 得到 ?），当仅按 Shift 形成符号时保留符号本身而避免重复 Shift 修饰
  const isPrintableSymbol =
    key.length === 1 && !/^[A-Z0-9]$/.test(key) && shift && !mod && !alt;

  return serializeShortcut({
    mod,
    alt,
    shift: isPrintableSymbol ? false : shift,
    key,
  });
}

export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (e.isComposing) return false;
  const parsed = parseShortcutBinding(binding);
  if (!parsed) return false;

  const hasMod = Boolean(e.metaKey || e.ctrlKey);
  if (hasMod !== parsed.mod) return false;
  if (Boolean(e.altKey) !== parsed.alt) return false;

  const eventKey = canonicalizeKey(e.key);
  if (!eventKey || eventKey !== parsed.key) return false;

  const isPrintableSymbol =
    parsed.key.length === 1 &&
    !/^[A-Z0-9]$/.test(parsed.key) &&
    !parsed.mod &&
    !parsed.alt &&
    !parsed.shift;
  if (!isPrintableSymbol && Boolean(e.shiftKey) !== parsed.shift) {
    return false;
  }

  return true;
}

export function formatShortcutParts(binding: string, mac = isMacPlatform()): string[] {
  const parsed = parseShortcutBinding(binding);
  if (!parsed) return [binding];

  const parts: string[] = [];
  if (parsed.mod) parts.push(mac ? '⌘' : 'Ctrl');
  if (parsed.alt) parts.push(mac ? '⌥' : 'Alt');
  if (parsed.shift) parts.push(mac ? '⇧' : 'Shift');
  parts.push(KEY_DISPLAY_MAP[parsed.key] ?? parsed.key);
  return parts;
}

export function formatShortcutLabel(binding: string, mac = isMacPlatform()): string {
  const parts = formatShortcutParts(binding, mac);
  return mac ? parts.join('') : parts.join('+');
}

export function findShortcutConflict(
  actionId: ShortcutActionId,
  candidate: string,
  currentMap: Record<ShortcutActionId, string>
): ShortcutActionId | null {
  const parsed = parseShortcutBinding(candidate);
  if (!parsed) return null;
  const canonical = serializeShortcut(parsed);

  for (const id of CUSTOMIZABLE_SHORTCUT_IDS) {
    if (id === actionId) continue;
    const existingParsed = parseShortcutBinding(currentMap[id]);
    if (existingParsed && serializeShortcut(existingParsed) === canonical) {
      return id;
    }
  }
  return null;
}
