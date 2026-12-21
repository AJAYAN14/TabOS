import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultState, useAppStore } from '../useAppStore';
import { useToastStore } from '../useToastStore';
import {
  removeScreenItemWithUndo,
  removeScreenWithUndo,
  resetDesktopLayoutWithUndo,
} from '../../utils/undoableDesktop';

describe('high-priority UX enhancements', () => {
  beforeEach(() => {
    useToastStore.getState().clearAllToasts();
    useAppStore.setState({
      ...createDefaultState(),
      hydrated: true,
    });
  });

  it('supports renaming, reordering, and neighbor-aware removal of screens', () => {
    const store = useAppStore.getState();
    const initialIds = store.screens.map((sc) => sc.id);
    const sWork = store.addScreen('Work');
    const sMedia = store.addScreen('Media');

    store.renameScreen(sWork, '  Focus Space  ');
    expect(useAppStore.getState().screens.find((sc) => sc.id === sWork)?.name).toBe('Focus Space');

    const beforeOrder = [...initialIds, sWork, sMedia];
    expect(useAppStore.getState().screens.map((sc) => sc.id)).toEqual(beforeOrder);

    // Move last screen (sMedia) to index 0
    const lastIdx = beforeOrder.length - 1;
    store.reorderScreens(lastIdx, 0);
    expect(useAppStore.getState().screens.map((sc) => sc.id)).toEqual([
      sMedia,
      ...initialIds,
      sWork,
    ]);

    // Active is sMedia (index 0); removing sMedia should select neighbor initialIds[0]
    useAppStore.getState().setActiveScreen(sMedia);
    useAppStore.getState().removeScreen(sMedia);
    expect(useAppStore.getState().screens.map((sc) => sc.id)).toEqual([...initialIds, sWork]);
    expect(useAppStore.getState().activeScreenId).toBe(initialIds[0]);
  });

  it('undoes widget removal and screen removal via global toast queue', () => {
    const initialScreen = useAppStore.getState().screens[0];
    const targetItem = initialScreen.layout[0];
    expect(targetItem).toBeDefined();

    removeScreenItemWithUndo(initialScreen.id, targetItem.id);
    expect(
      useAppStore
        .getState()
        .screens[0].layout.some((it) => it.id === targetItem.id)
    ).toBe(false);
    expect(useToastStore.getState().toasts.length).toBe(1);

    // Undo should restore the removed item
    expect(useToastStore.getState().triggerLatestUndo()).toBe(true);
    expect(
      useAppStore
        .getState()
        .screens[0].layout.some((it) => it.id === targetItem.id)
    ).toBe(true);

    // Screen removal with undo
    const extraId = useAppStore.getState().addScreen('Extra');
    expect(removeScreenWithUndo(extraId)).toBe(true);
    expect(useAppStore.getState().screens.some((sc) => sc.id === extraId)).toBe(false);
    expect(useToastStore.getState().triggerLatestUndo()).toBe(true);
    expect(useAppStore.getState().screens.some((sc) => sc.id === extraId)).toBe(true);
  });

  it('resets desktop layout while preserving personal data and supports undo', () => {
    const store = useAppStore.getState();
    store.addNote('My personal note');
    store.updateAiSettings({ apiKey: 'sk-test-secret' });
    const extraId = store.addScreen('Custom Screen');
    expect(useAppStore.getState().screens.some((sc) => sc.id === extraId)).toBe(true);

    resetDesktopLayoutWithUndo();

    const afterReset = useAppStore.getState();
    expect(afterReset.screens.some((sc) => sc.id === extraId)).toBe(false);
    expect(afterReset.notes.some((n) => n.text === 'My personal note')).toBe(true);
    expect(afterReset.settings.ai?.apiKey).toBe('sk-test-secret');

    // Undo layout reset
    expect(useToastStore.getState().triggerLatestUndo()).toBe(true);
    expect(useAppStore.getState().screens.some((sc) => sc.id === extraId)).toBe(true);
  });

  it('omits AI API key by default in backup export, includes it when opted in, and preserves calendar data', async () => {
    const store = useAppStore.getState();
    store.updateAiSettings({ apiKey: 'sk-live-123' });

    const defaultJson = await useAppStore.getState().exportBackupJSON({ includeImages: false });
    const defaultParsed = JSON.parse(defaultJson);
    expect(defaultParsed.state.settings.ai.apiKey).toBe('');
    expect(Array.isArray(defaultParsed.state.calendars)).toBe(true);
    expect(Array.isArray(defaultParsed.state.calendarEvents)).toBe(true);
    expect(defaultParsed.state.calendarPrefs).toBeDefined();

    const withKeyJson = await useAppStore
      .getState()
      .exportBackupJSON({ includeImages: false, includeApiKey: true });
    const withKeyParsed = JSON.parse(withKeyJson);
    expect(withKeyParsed.state.settings.ai.apiKey).toBe('sk-live-123');
  });
});
