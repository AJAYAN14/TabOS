import { create } from 'zustand';

export type ToastVariant = 'default' | 'success' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  durationMs: number;
  undoLabel?: string;
  onUndo?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  createdAt: number;
}

export interface ShowToastOptions {
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
  undoLabel?: string;
  onUndo?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastStore {
  toasts: ToastItem[];
  showToast: (options: ShowToastOptions) => string;
  dismissToast: (id: string) => void;
  triggerLatestUndo: () => boolean;
  clearAllToasts: () => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const MAX_VISIBLE_TOASTS = 3;

function clearToastTimer(id: string): void {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

export const useToastStore = create<ToastStore>((set, get) => ({
  toasts: [],

  showToast: ({
    message,
    variant = 'default',
    durationMs,
    undoLabel,
    onUndo,
    actionLabel,
    onAction,
  }) => {
    const id = `toast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const resolvedDuration = durationMs ?? (onUndo || onAction ? 5500 : 2800);
    const item: ToastItem = {
      id,
      message,
      variant,
      durationMs: resolvedDuration,
      undoLabel,
      onUndo,
      actionLabel,
      onAction,
      createdAt: Date.now(),
    };

    set((state) => {
      const next = [...state.toasts, item];
      while (next.length > MAX_VISIBLE_TOASTS) {
        const evicted = next.shift();
        if (evicted) clearToastTimer(evicted.id);
      }
      return { toasts: next };
    });

    if (resolvedDuration > 0 && typeof window !== 'undefined') {
      const timer = setTimeout(() => {
        get().dismissToast(id);
      }, resolvedDuration);
      timers.set(id, timer);
    }

    return id;
  },

  dismissToast: (id) => {
    clearToastTimer(id);
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  triggerLatestUndo: () => {
    const { toasts, dismissToast } = get();
    for (let i = toasts.length - 1; i >= 0; i -= 1) {
      const candidate = toasts[i];
      if (candidate.onUndo) {
        const fn = candidate.onUndo;
        dismissToast(candidate.id);
        fn();
        return true;
      }
    }
    return false;
  },

  clearAllToasts: () => {
    for (const id of timers.keys()) {
      clearToastTimer(id);
    }
    set({ toasts: [] });
  },
}));
