import { describe, expect, it } from 'vitest';
import {
  prepareWindowEnterStyles,
  type WindowEnterStyleTarget,
} from '../useMacWindowMotion';
import {
  resolveGenieFinishResetState,
  withElementVisibleForSnapshot,
  type StyleVisibilityTarget,
} from '../../../components/ui/MacGenieEffect';

describe('prepareWindowEnterStyles', () => {
  it('skipEnterAnimation 为 true 时保留隐藏样式并仅清空 transform', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'translate3d(10px, 20px, 0) scale(0.9)',
    };
    const backdropStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    prepareWindowEnterStyles(dialogStyle, backdropStyle, true);

    expect(dialogStyle.opacity).toBe('0');
    expect(dialogStyle.visibility).toBe('hidden');
    expect(dialogStyle.transform).toBe('');
    expect(backdropStyle.opacity).toBe('0');
  });

  it('skipEnterAnimation 为 false 时清空窗口与遮罩的隐藏样式', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'scale(0.95)',
    };
    const backdropStyle: WindowEnterStyleTarget = {
      opacity: '0',
    };

    prepareWindowEnterStyles(dialogStyle, backdropStyle, false);

    expect(dialogStyle.opacity).toBe('');
    expect(dialogStyle.visibility).toBe('');
    expect(backdropStyle.opacity).toBe('');
  });

  it('skipEnterAnimation 为 undefined 且 backdropStyle 为空时不报错并清空窗口样式', () => {
    const dialogStyleNullBackdrop: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
    };
    const dialogStyleUndefinedBackdrop: WindowEnterStyleTarget = {
      opacity: '0.2',
      visibility: 'hidden',
    };

    expect(() =>
      prepareWindowEnterStyles(dialogStyleNullBackdrop, null)
    ).not.toThrow();
    expect(dialogStyleNullBackdrop.opacity).toBe('');
    expect(dialogStyleNullBackdrop.visibility).toBe('');

    expect(() =>
      prepareWindowEnterStyles(dialogStyleUndefinedBackdrop, undefined, undefined)
    ).not.toThrow();
    expect(dialogStyleUndefinedBackdrop.opacity).toBe('');
    expect(dialogStyleUndefinedBackdrop.visibility).toBe('');
  });

  it('skipEnterAnimation 为 true 且 backdropStyle 为空时不报错', () => {
    const dialogStyle: WindowEnterStyleTarget = {
      opacity: '0',
      visibility: 'hidden',
      transform: 'scale(0.8)',
    };

    expect(() => prepareWindowEnterStyles(dialogStyle, null, true)).not.toThrow();
    expect(dialogStyle.opacity).toBe('0');
    expect(dialogStyle.visibility).toBe('hidden');
    expect(dialogStyle.transform).toBe('');
  });
});

describe('resolveGenieFinishResetState', () => {
  it('minimize 完成后复位神灯标记并关闭窗口，保留最小化态', () => {
    expect(resolveGenieFinishResetState('minimize')).toEqual({
      aiDockThumbHidden: false,
      aiGenieHiding: false,
      aiSkipEnterAnim: false,
      closeWindow: true,
      clearMinimized: false,
    });
  });

  it('restore 完成后复位神灯标记与跳过入场标记，并清除最小化态', () => {
    expect(resolveGenieFinishResetState('restore')).toEqual({
      aiDockThumbHidden: false,
      aiGenieHiding: false,
      aiSkipEnterAnim: false,
      closeWindow: false,
      clearMinimized: true,
    });
  });
});

function createMockStyle(initial?: { value: string; priority?: string }) {
  let value = initial?.value ?? '';
  let priority = initial?.priority ?? '';
  const calls: string[] = [];
  const style: StyleVisibilityTarget = {
    getPropertyValue: () => value,
    getPropertyPriority: () => priority,
    setProperty: (_prop, nextValue, nextPriority = '') => {
      value = nextValue;
      priority = nextPriority;
      calls.push(`set:${nextValue}:${nextPriority}`);
    },
    removeProperty: () => {
      const prev = value;
      value = '';
      priority = '';
      calls.push('remove');
      return prev;
    },
  };
  return { style, calls, read: () => ({ value, priority }) };
}

describe('withElementVisibleForSnapshot', () => {
  it('元素因类名处于 visibility: hidden 时临时置为 visible !important 并在结束后移除内联属性', () => {
    const mock = createMockStyle();
    let seenDuringCallback = { value: '', priority: '' };

    const result = withElementVisibleForSnapshot(mock.style, 'hidden', () => {
      seenDuringCallback = mock.read();
      return 'captured';
    });

    expect(result).toBe('captured');
    expect(seenDuringCallback).toEqual({ value: 'visible', priority: 'important' });
    expect(mock.read()).toEqual({ value: '', priority: '' });
    expect(mock.calls).toEqual(['set:visible:important', 'remove']);
  });

  it('元素原本存在内联 visibility 时在回调结束或抛错后均按原值与优先级恢复', () => {
    const mock = createMockStyle({ value: 'hidden', priority: 'important' });

    expect(() =>
      withElementVisibleForSnapshot(mock.style, 'hidden', () => {
        expect(mock.read()).toEqual({ value: 'visible', priority: 'important' });
        throw new Error('boom');
      })
    ).toThrow('boom');

    expect(mock.read()).toEqual({ value: 'hidden', priority: 'important' });
    expect(mock.calls).toEqual(['set:visible:important', 'set:hidden:important']);
  });

  it('元素本身可见时不触碰内联 style', () => {
    const mock = createMockStyle();

    const result = withElementVisibleForSnapshot(mock.style, 'visible', () => 42);

    expect(result).toBe(42);
    expect(mock.calls).toEqual([]);
  });
});
