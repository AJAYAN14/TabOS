import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';
import { GENIE_DISMISS_TRANSIENTS_EVENT } from '../../hooks/motion/useGenieWindowManager';
import { GlassSurface } from './GlassSurface';

export interface ContextMenuEntry {
  key: string;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  submenu?: ContextMenuEntry[];
  onClick?: () => void;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  isDark: boolean;
  entries: ContextMenuEntry[];
  onClose: () => void;
  width?: number;
  submenuWidth?: number;
  zIndex?: number;
}

/**
 * 统一右键菜单组件，固定通过 Portal 挂载到 document.body，
 * 避免父级 transform / will-change-transform / filter 劫持 position: fixed 坐标系。
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  isDark,
  entries,
  onClose,
  width = 196,
  submenuWidth = 164,
  zIndex = 10040,
}) => {
  const [openSubKey, setOpenSubKey] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onDismissTransients = () => onClose();
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onDismissTransients);
    window.addEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onDismissTransients);
      window.removeEventListener(GENIE_DISMISS_TRANSIENTS_EVENT, onDismissTransients);
    };
  }, [onClose]);

  const estHeight = Math.min(420, entries.length * 30 + 12);
  const left =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(x, window.innerWidth - width - 8))
      : x;
  const top =
    typeof window !== 'undefined'
      ? Math.max(8, Math.min(y, window.innerHeight - estHeight - 8))
      : y;
  const subOnLeft =
    typeof window !== 'undefined' &&
    left + width + submenuWidth + 6 > window.innerWidth - 8;

  const surfaceBg = isDark
    ? 'rgba(42, 42, 45, 0.94)'
    : 'rgba(255, 255, 255, 0.95)';
  const surfaceBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(0, 0, 0, 0.10)';
  const surfaceShadow = isDark
    ? '0 14px 38px rgba(0, 0, 0, 0.48)'
    : '0 12px 32px rgba(0, 0, 0, 0.18)';
  const panelTextClass = isDark ? 'text-white/92' : 'text-[#1c1c1e]';

  return createPortal(
    <div
      className="fixed inset-0"
      style={{ zIndex }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="fixed" style={{ left, top, width }}>
        <GlassSurface
          theme={isDark ? 'dark' : 'light'}
          radius={12}
          squircle
          blurPx={20}
          saturate={180}
          surfaceBackground={surfaceBg}
          borderColor={surfaceBorder}
          shadow={surfaceShadow}
          contentClassName={`p-1.5 text-[12.5px] ${panelTextClass}`}
        >
        <div role="menu">
        {entries.map((entry) => {
          if (entry.separator) {
            return (
              <div
                key={entry.key}
                role="separator"
                className={`my-1 h-px ${
                  isDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'
                }`}
              />
            );
          }

          const hasSub = Boolean(entry.submenu && entry.submenu.length > 0);
          const subOpen = hasSub && openSubKey === entry.key;

          return (
            <div
              key={entry.key}
              className="relative"
              onMouseEnter={() => {
                if (hasSub && !entry.disabled) setOpenSubKey(entry.key);
                else setOpenSubKey(null);
              }}
            >
              <button
                type="button"
                role={entry.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={entry.checked !== undefined ? entry.checked : undefined}
                aria-haspopup={hasSub ? 'menu' : undefined}
                aria-expanded={hasSub ? subOpen : undefined}
                disabled={entry.disabled}
                onClick={() => {
                  if (entry.disabled) return;
                  if (hasSub) {
                    setOpenSubKey((prev) =>
                      prev === entry.key ? null : entry.key
                    );
                    return;
                  }
                  entry.onClick?.();
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left transition ${
                  entry.disabled
                    ? isDark
                      ? 'text-white/30 cursor-default'
                      : 'text-black/30 cursor-default'
                    : entry.danger
                    ? isDark
                      ? 'text-[#ff453a] hover:bg-[#ff453a]/16 cursor-pointer'
                      : 'text-[#ff3b30] hover:bg-[#ff3b30]/10 cursor-pointer'
                    : subOpen
                    ? isDark
                      ? 'bg-white/[0.1] cursor-pointer'
                      : 'bg-black/[0.05] cursor-pointer'
                    : isDark
                    ? 'hover:bg-white/[0.1] cursor-pointer'
                    : 'hover:bg-black/[0.05] cursor-pointer'
                }`}
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="flex w-3.5 shrink-0 items-center justify-center">
                    {entry.checked && <Check className="h-3.5 w-3.5 stroke-[2.6]" />}
                  </span>
                  <span className="truncate">{entry.label}</span>
                </span>
                {hasSub && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-55" />}
              </button>

              {subOpen && entry.submenu && (
                <div
                  className={`absolute top-0 z-10 ${
                    subOnLeft ? 'right-full pr-1' : 'left-full pl-1'
                  }`}
                  style={{ width: submenuWidth }}
                >
                  <GlassSurface
                    theme={isDark ? 'dark' : 'light'}
                    radius={12}
                    squircle
                    blurPx={20}
                    saturate={180}
                    surfaceBackground={surfaceBg}
                    borderColor={surfaceBorder}
                    shadow={surfaceShadow}
                    contentClassName={`p-1.5 text-[12.5px] ${panelTextClass}`}
                  >
                  {entry.submenu.map((sub) =>
                    sub.separator ? (
                      <div
                        key={sub.key}
                        className={`my-1 h-px ${
                          isDark ? 'bg-white/[0.08]' : 'bg-black/[0.07]'
                        }`}
                      />
                    ) : (
                      <button
                        key={sub.key}
                        type="button"
                        disabled={sub.disabled}
                        onClick={() => {
                          if (sub.disabled) return;
                          sub.onClick?.();
                          onClose();
                        }}
                        className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left transition ${
                          sub.disabled
                            ? isDark
                              ? 'text-white/30 cursor-default'
                              : 'text-black/30 cursor-default'
                            : isDark
                            ? 'hover:bg-white/[0.1] cursor-pointer'
                            : 'hover:bg-black/[0.05] cursor-pointer'
                        }`}
                      >
                        <span className="flex w-3.5 shrink-0 items-center justify-center">
                          {sub.checked && <Check className="h-3.5 w-3.5 stroke-[2.6]" />}
                        </span>
                        <span className="truncate">{sub.label}</span>
                      </button>
                    )
                  )}
                  </GlassSurface>
                </div>
              )}
            </div>
          );
        })}
        </div>
        </GlassSurface>
      </div>
    </div>,
    document.body
  );
};
