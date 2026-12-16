import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, Monitor, Moon, Pencil, Plus, Settings, Check } from 'lucide-react';
import { useT } from '../../i18n';

interface DesktopContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  editMode: boolean;
  onClose: () => void;
  onAddWidget: () => void;
  onOpenWallpaper: () => void;
  onToggleEditMode: () => void;
  onAddScreen: () => void;
  onStartScreensaver: () => void;
  onOpenSettings: () => void;
}

const VIEWPORT_PADDING = 8;

export const DesktopContextMenu: React.FC<DesktopContextMenuProps> = ({
  open,
  position,
  editMode,
  onClose,
  onAddWidget,
  onOpenWallpaper,
  onToggleEditMode,
  onAddScreen,
  onStartScreensaver,
  onOpenSettings,
}) => {
  const t = useT();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!open || !position) return;
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 196;
    const height = el?.offsetHeight ?? 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = position.x;
    let top = position.y;
    if (left + width + VIEWPORT_PADDING > vw) {
      left = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
    }
    if (top + height + VIEWPORT_PADDING > vh) {
      top = Math.max(VIEWPORT_PADDING, vh - height - VIEWPORT_PADDING);
    }
    setCoords({ left, top });
  }, [open, position]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handleWindowChange = () => onClose();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('blur', handleWindowChange);

    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('blur', handleWindowChange);
    };
  }, [open, onClose]);

  if (!open || !position) return null;

  const runAction = (action: () => void) => {
    onClose();
    action();
  };

  const items: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    dividerAfter?: boolean;
  }> = [
    {
      key: 'add-widget',
      label: t.addWidget,
      icon: <Plus className="h-4 w-4 text-[#6946ff]" />,
      onClick: onAddWidget,
    },
    {
      key: 'wallpaper',
      label: t.wallpaperSettings,
      icon: <Image className="h-4 w-4 text-[#5b6472]" />,
      onClick: onOpenWallpaper,
      dividerAfter: true,
    },
    {
      key: 'edit-mode',
      label: editMode ? t.exitEditMode : t.enterEditMode,
      icon: editMode ? (
        <Check className="h-4 w-4 text-[#6946ff]" />
      ) : (
        <Pencil className="h-4 w-4 text-[#5b6472]" />
      ),
      onClick: onToggleEditMode,
    },
    {
      key: 'add-screen',
      label: t.addScreen,
      icon: <Monitor className="h-4 w-4 text-[#5b6472]" />,
      onClick: onAddScreen,
    },
    {
      key: 'screensaver',
      label: t.startScreensaver,
      icon: <Moon className="h-4 w-4 text-[#5b6472]" />,
      onClick: onStartScreensaver,
      dividerAfter: true,
    },
    {
      key: 'settings',
      label: t.settings,
      icon: <Settings className="h-4 w-4 text-[#5b6472]" />,
      onClick: onOpenSettings,
    },
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      data-desktop-context-menu="true"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
      }}
      className="fixed z-[11000] min-w-[192px] rounded-2xl border border-white/60 bg-white/88 p-1.5 text-[#2c313a] shadow-[0_14px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl select-none animate-fade"
    >
      {items.map((item) => (
        <React.Fragment key={item.key}>
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(item.onClick)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#2c313a] transition-colors hover:bg-[#6946ff]/10 hover:text-[#6946ff] cursor-pointer"
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {item.icon}
            </span>
            <span className="truncate">{item.label}</span>
          </button>
          {item.dividerAfter && (
            <div className="my-1 h-px bg-black/8" />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
