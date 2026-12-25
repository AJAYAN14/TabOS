import React, { useEffect } from 'react';
import { BookmarkPlus, Check, Image, LayoutGrid, Monitor, Moon, Pencil, RefreshCw, Settings, Trash2 } from 'lucide-react';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { useSquircle } from '../../hooks/useSquircle';
import { useMacMenuMotion } from '../../hooks/useMacMenuMotion';
import { MAC_SYSTEM_FONT } from '../widgets/widgetTheme';

interface DesktopContextMenuProps {
  open: boolean;
  position: { x: number; y: number } | null;
  editMode: boolean;
  canDeleteScreen?: boolean;
  onClose: () => void;
  onAddWidget: () => void;
  onOpenBookmarks?: () => void;
  onNextWallpaper: () => void;
  onOpenWallpaper: () => void;
  onToggleEditMode: () => void;
  onAddScreen: () => void;
  onRenameScreen?: () => void;
  onDeleteScreen?: () => void;
  onStartScreensaver: () => void;
  onOpenSettings: () => void;
}

const VIEWPORT_PADDING = 8;

export const DesktopContextMenu: React.FC<DesktopContextMenuProps> = ({
  open,
  position,
  editMode,
  canDeleteScreen = false,
  onClose,
  onAddWidget,
  onOpenBookmarks,
  onNextWallpaper,
  onOpenWallpaper,
  onToggleEditMode,
  onAddScreen,
  onRenameScreen,
  onDeleteScreen,
  onStartScreensaver,
  onOpenSettings,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const { menuRef, coords, transformOrigin, isClosing, requestClose } = useMacMenuMotion({
    open,
    position,
    onClose,
    viewportPadding: VIEWPORT_PADDING,
    fallbackWidth: 196,
    fallbackHeight: 276,
  });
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

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      requestClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    };

    const handleWindowChange = () => requestClose();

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
  }, [open, menuRef, requestClose]);

  if (!open || !position) return null;

  const runAction = (action: () => void) => {
    requestClose();
    action();
  };

  const iconColorClass = systemDark ? 'text-white/75 group-hover/item:text-white' : 'text-[#5b6472] group-hover/item:text-white';

  const items: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    dividerAfter?: boolean;
    danger?: boolean;
  }> = [
    {
      key: 'add-widget',
      label: t.editWidgetsEllipsis,
      icon: <LayoutGrid className={`h-4 w-4 ${systemDark ? 'text-[#0a84ff]' : 'text-[#007aff]'} group-hover/item:text-white`} />,
      onClick: onAddWidget,
    },
    ...(onOpenBookmarks
      ? [
          {
            key: 'add-bookmark',
            label: t.addShortcutEllipsis,
            icon: <BookmarkPlus className={`h-4 w-4 ${iconColorClass}`} />,
            onClick: onOpenBookmarks,
          },
        ]
      : []),
    {
      key: 'next-wallpaper',
      label: t.nextWallpaper,
      icon: <RefreshCw className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onNextWallpaper,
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
        <LayoutGrid className={`h-4 w-4 ${iconColorClass}`} />
      ),
      onClick: onToggleEditMode,
    },
    {
      key: 'add-screen',
      label: t.addScreen,
      icon: <Monitor className={`h-4 w-4 ${iconColorClass}`} />,
      onClick: onAddScreen,
    },
    ...(onRenameScreen
      ? [
          {
            key: 'rename-screen',
            label: t.renameCurrentScreen,
            icon: <Pencil className={`h-4 w-4 ${iconColorClass}`} />,
            onClick: onRenameScreen,
          },
        ]
      : []),
    ...(canDeleteScreen && onDeleteScreen
      ? [
          {
            key: 'delete-screen',
            label: t.deleteScreen,
            icon: <Trash2 className="h-4 w-4" />,
            onClick: onDeleteScreen,
            danger: true,
          },
        ]
      : []),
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

  const menuSurfaceClass = systemDark ? 'text-white/92' : 'text-[#1d1d1f]';

  const menuSurfaceStyle: React.CSSProperties = {
    backgroundColor: systemDark ? 'rgba(32, 32, 36, 0.68)' : 'rgba(255, 255, 255, 0.72)',
    backdropFilter: 'blur(28px) saturate(190%)',
    WebkitBackdropFilter: 'blur(28px) saturate(190%)',
    boxShadow: systemDark
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.75)',
  };

  const menuShadowClass = systemDark
    ? 'shadow-[0_18px_36px_rgba(0,0,0,0.48)]'
    : 'shadow-[0_14px_30px_rgba(0,0,0,0.18)]';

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
        transformOrigin,
        fontFamily: MAC_SYSTEM_FONT,
      }}
      className={`fixed z-[11000] min-w-[192px] select-none will-change-transform ${
        isClosing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[14px] ${menuShadowClass}`}
      />
      <div
        ref={menuSurfaceRef}
        style={menuSurfaceStyle}
        className={`relative rounded-[14px] p-1.5 ${menuSurfaceClass}`}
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
                item.danger
                  ? systemDark
                    ? 'text-[#ff453a] hover:bg-[#ff453a] hover:text-white'
                    : 'text-[#ff3b30] hover:bg-[#ff3b30] hover:text-white'
                  : systemDark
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
