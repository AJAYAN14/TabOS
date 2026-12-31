import { describe, expect, it } from 'vitest';
import {
  CUSTOMIZABLE_SHORTCUT_IDS,
  DEFAULT_SHORTCUTS,
  findShortcutConflict,
  formatShortcutLabel,
  formatShortcutParts,
  hasCustomShortcuts,
  matchesShortcut,
  normalizeShortcutFromEvent,
  normalizeShortcutsSettings,
  parseShortcutBinding,
  resolveShortcutMap,
} from '../shortcuts';

function makeKeyEvent(init: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: '',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    ...init,
  } as KeyboardEvent;
}

describe('shortcuts utility', () => {
  it('parses and normalizes shortcut bindings consistently', () => {
    expect(parseShortcutBinding('Mod+k')).toEqual({
      mod: true,
      alt: false,
      shift: false,
      key: 'K',
    });
    expect(parseShortcutBinding('Cmd+Shift+p')).toEqual({
      mod: true,
      alt: false,
      shift: true,
      key: 'P',
    });
    expect(parseShortcutBinding('/')).toEqual({
      mod: false,
      alt: false,
      shift: false,
      key: '/',
    });
    expect(parseShortcutBinding('Escape')).toBeNull();
    expect(parseShortcutBinding('Shift')).toBeNull();
    expect(parseShortcutBinding('')).toBeNull();
  });

  it('normalizes keyboard events into canonical bindings', () => {
    expect(normalizeShortcutFromEvent(makeKeyEvent({ metaKey: true, key: 'k' }))).toBe('Mod+K');
    expect(normalizeShortcutFromEvent(makeKeyEvent({ ctrlKey: true, altKey: true, key: 's' }))).toBe('Mod+Alt+S');
    expect(normalizeShortcutFromEvent(makeKeyEvent({ key: '/' }))).toBe('/');
    expect(normalizeShortcutFromEvent(makeKeyEvent({ shiftKey: true, key: '?' }))).toBe('?');
    expect(normalizeShortcutFromEvent(makeKeyEvent({ key: 'Control' }))).toBeNull();
    expect(normalizeShortcutFromEvent(makeKeyEvent({ key: 'Escape' }))).toBeNull();
    expect(normalizeShortcutFromEvent(makeKeyEvent({ key: 'a', isComposing: true }))).toBeNull();
  });

  it('matches cross-platform Mod bindings and guards composing', () => {
    expect(matchesShortcut(makeKeyEvent({ metaKey: true, key: 'k' }), 'Mod+K')).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ ctrlKey: true, key: 'K' }), 'Mod+K')).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ metaKey: true, shiftKey: true, key: 'k' }), 'Mod+K')).toBe(false);
    expect(matchesShortcut(makeKeyEvent({ key: '/' }), '/')).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ key: '/', isComposing: true }), '/')).toBe(false);
    expect(matchesShortcut(makeKeyEvent({ key: 'ArrowLeft' }), 'ArrowLeft')).toBe(true);
  });

  it('formats shortcut keycaps for macOS and Windows/Linux', () => {
    expect(formatShortcutParts('Mod+K', true)).toEqual(['⌘', 'K']);
    expect(formatShortcutLabel('Mod+K', true)).toBe('⌘K');
    expect(formatShortcutParts('Mod+Shift+K', false)).toEqual(['Ctrl', 'Shift', 'K']);
    expect(formatShortcutLabel('Mod+Shift+K', false)).toBe('Ctrl+Shift+K');
    expect(formatShortcutParts('ArrowLeft', true)).toEqual(['←']);
  });

  it('filters invalid or duplicate overrides and detects conflicts', () => {
    const cleaned = normalizeShortcutsSettings({
      toggleAi: 'mod+j',
      openDesktopSearch: 'Mod+J', // 重复，应被丢弃
      undo: 'Mod+Z', // 等于默认值，无需冗余保存
      prevScreen: 'Escape', // 非法保留键
      nextScreen: 'Mod+ArrowRight',
    });
    expect(cleaned).toEqual({
      toggleAi: 'Mod+J',
      nextScreen: 'Mod+ArrowRight',
    });

    const resolved = resolveShortcutMap(cleaned);
    expect(resolved.toggleAi).toBe('Mod+J');
    expect(resolved.openDesktopSearch).toBe(DEFAULT_SHORTCUTS.openDesktopSearch);
    expect(hasCustomShortcuts(cleaned)).toBe(true);
    expect(hasCustomShortcuts({})).toBe(false);

    expect(findShortcutConflict('openDesktopSearch', 'Mod+J', resolved)).toBe('toggleAi');
    expect(findShortcutConflict('toggleAi', 'Mod+J', resolved)).toBeNull();
    expect(findShortcutConflict('openDesktopSearch', 'Alt+Space', resolved)).toBeNull();
  });

  it('has unique, valid default bindings for all customizable shortcuts', () => {
    const seen = new Set<string>();
    for (const id of CUSTOMIZABLE_SHORTCUT_IDS) {
      const binding = DEFAULT_SHORTCUTS[id];
      expect(binding).toBeTruthy();
      expect(parseShortcutBinding(binding)).not.toBeNull();
      expect(seen.has(binding)).toBe(false);
      seen.add(binding);
    }

    expect(matchesShortcut(makeKeyEvent({ metaKey: true, key: ',' }), DEFAULT_SHORTCUTS.openSettings)).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ ctrlKey: true, key: ',' }), DEFAULT_SHORTCUTS.openSettings)).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ shiftKey: true, key: '?' }), DEFAULT_SHORTCUTS.openShortcutHelp)).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ metaKey: true, key: 'e' }), DEFAULT_SHORTCUTS.toggleEditMode)).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ ctrlKey: true, shiftKey: true, key: 'A' }), DEFAULT_SHORTCUTS.openAddLibrary)).toBe(true);
    expect(matchesShortcut(makeKeyEvent({ altKey: true, key: 'w' }), DEFAULT_SHORTCUTS.nextWallpaper)).toBe(true);
  });
});
