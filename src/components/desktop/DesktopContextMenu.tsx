import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, Monitor, Moon, Pencil, Plus, Settings, Check } from 'lucide-react';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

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
  const systemDark = useSystemDark();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuSurfaceRef = useSquircle<HTMLDivElement>(null, {
    radius: 14,
    enabled: open && Boolean(position),
  });
  const menuBorderRef = useSquircle<HTMLDivElement>(null, {
    radius: 14,
    enabled: open && Boolean(position),
    border: {
      width: 1,
      color: systemDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)',
    },
  });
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

  const iconColorClass = systemDark ? 'text-white/75 group-hover/item:text-white' : 'text-[#5b6472] group-hover/item:text-white';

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
      icon: <Plus className={`h-4 w-4 ${systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'} group-hover/item:text-white`} />,
      onClick: onAddWidget,
    },
    {
      key: 'wallpaper',
      label: t.wallpaperSettings,
      icon: <Image className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onOpenWallpaper,
      dividerAfter: true,
    },
    {
      key: 'edit-mode',
      label: editMode ? t.exitEditMode : t.enterEditMode,
      icon: editMode ? (
        <Check className={`h-4 w-4 ${systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'} group-hover/item:text-white`} />
      ) : (
        <Pencil className={`h-4 w-4 ${iconColorClass}`} />
      ),
      onClick: onToggleEditMode,
    },
    {
      key: 'add-screen',
      label: t.addScreen,
      icon: <Monitor className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onAddScreen,
    },
    {
      key: 'screensaver',
      label: t.startScreensaver,
      icon: <Moon className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onStartScreensaver,
      dividerAfter: true,
    },
    {
      key: 'settings',
      label: t.settings,
      icon: <Settings className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onOpenSettings,
    },
  ];

  const menuSurfaceClass = systemDark
    ? 'bg-[#242426]/86 text-white/92'
    : 'bg-white/88 text-[#1d1d1f]';

  const menuShadowClass = systemDark
    ? 'drop-shadow-[0_18px_36px_rgba(0,0,0,0.48)]'
    : 'drop-shadow-[0_14px_30px_rgba(0,0,0,0.18)]';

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
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11000] min-w-[192px] select-none animate-fade ${menuShadowClass}`}
    >
      <div
        ref={menuSurfaceRef}
        className={`relative rounded-[14px] p-1.5 backdrop-blur-2xl ${menuSurfaceClass}`}
      >
        <div
          ref={menuBorderRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
        />
        {items.map((item) => (
          <React.Fragment key={item.key}>
            <button
              type="button"
              role="menuitem"
              onClick={() => runAction(item.onClick)}
              className={`group/item flex w-full items-center gap-2.5 rounded-[9px] px-3 py-1.5 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                systemDark
                  ? 'hover:bg-[#0a84ff] hover:text-white'
                  : 'hover:bg-[#007aff] hover:text-white'
              }`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
            {item.dividerAfter && (
              <div className={`my-1 h-px ${systemDark ? 'bg-white/12' : 'bg-black/8'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
