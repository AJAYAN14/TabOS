import React from 'react';
import {
  Apple,
  CloudRain,
  Coffee,
  Cookie,
  EyeOff,
  Heart,
  Image,
  ListTodo,
  Moon,
  Music,
  Palette,
  Pause,
  Play,
  Scaling,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import {
  AI_PET_MAX_SIZE,
  AI_PET_MIN_SIZE,
  AI_PET_PRESET_COLORS,
  clampAiPetSize,
  normalizeAiPetColor,
} from '../../../store/slices/persistence';
import type { LocaleMessages } from '../../../i18n';
import { LiquidSlider } from '../../ui/LiquidControls';
import { GlassSurface } from '../../ui/GlassSurface';
import type { PetContextualCareKind, PetFoodKind } from './petLife';
import type {
  PetAmbientBurst,
  PetConfettiBurst,
  PetDanmakuItem,
  PetFoodFlight,
  PetInlineActionKind,
  PetQuickMenuLayout,
} from './petTypesAndUtils';

interface PetDanmakuOverlayProps {
  items: readonly PetDanmakuItem[];
  isDark: boolean;
  danmakuPositionClass: string;
  danmakuAlignClass: string;
  danmakuStyle?: React.CSSProperties;
  onOpenAssistant: (prompt?: string) => void;
  onInlineAction?: (itemId: number, kind: PetInlineActionKind) => void;
}

export const PetDanmakuOverlay: React.FC<PetDanmakuOverlayProps> = ({
  items,
  isDark,
  danmakuPositionClass,
  danmakuAlignClass,
  danmakuStyle,
  onOpenAssistant,
  onInlineAction,
}) => {
  if (items.length === 0) return null;

  const glassBg = isDark
    ? 'rgba(28, 28, 30, 0.80)'
    : 'rgba(255, 255, 255, 0.84)';
  const glassBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.75)';
  const glassShadow = '0 10px 26px rgba(0, 0, 0, 0.18)';
  const textCls = isDark ? 'text-white/92' : 'text-[#1c1c1e]';

  const chipCls = isDark
    ? 'bg-[#0a84ff]/24 text-[#64d2ff] ring-1 ring-inset ring-[#64d2ff]/28 hover:bg-[#0a84ff]/36'
    : 'bg-[#007aff]/11 text-[#007aff] ring-1 ring-inset ring-[#007aff]/20 hover:bg-[#007aff]/18';

  return (
    <div
      style={danmakuStyle}
      className={`pointer-events-none absolute flex w-max max-w-[276px] flex-col gap-1.5 transition-[margin] duration-150 ${danmakuPositionClass} ${danmakuAlignClass}`}
    >
      {items.map((item) => {
        if (item.inlineAction && onInlineAction) {
          const action = item.inlineAction;
          return (
            <div
              key={item.id}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="ai-pet-danmaku pointer-events-auto max-w-[276px]"
            >
              <GlassSurface
                theme={isDark ? 'dark' : 'light'}
                radius={16}
                squircle
                blurPx={20}
                saturate={180}
                surfaceBackground={glassBg}
                borderColor={glassBorder}
                shadow={glassShadow}
                contentClassName={`flex items-center gap-2 py-1.5 pr-2 pl-3 text-[12px] font-medium leading-[1.38] ${textCls}`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAssistant(item.prompt);
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none"
                >
                  <span className="line-clamp-2">{item.text}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInlineAction(item.id, action.kind);
                  }}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-[transform,background-color] duration-150 hover:scale-105 active:scale-95 cursor-pointer ${chipCls}`}
                >
                  {action.label}
                </button>
              </GlassSurface>
            </div>
          );
        }

        return (
          <button
            key={item.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAssistant(item.prompt);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="ai-pet-danmaku pointer-events-auto max-w-[248px] text-left transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
          >
            <GlassSurface
              theme={isDark ? 'dark' : 'light'}
              radius={16}
              squircle
              blurPx={20}
              saturate={180}
              surfaceBackground={glassBg}
              borderColor={glassBorder}
              shadow={glassShadow}
              contentClassName={`px-3 py-1.5 text-[12px] font-medium leading-[1.38] ${textCls}`}
            >
              <span className="line-clamp-2">{item.text}</span>
            </GlassSurface>
          </button>
        );
      })}
    </div>
  );
};

interface PetConfettiOverlayProps {
  bursts: readonly PetConfettiBurst[];
}

export const PetConfettiOverlay: React.FC<PetConfettiOverlayProps> = ({ bursts }) => {
  if (bursts.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      {bursts.map((burst) =>
        burst.pieces.map((piece) => (
          <span
            key={`${burst.id}-${piece.id}`}
            className="ai-pet-confetti-piece absolute top-1/2 left-1/2"
            style={
              {
                width: `${piece.width}px`,
                height: `${piece.height}px`,
                backgroundColor: piece.color,
                borderRadius: piece.round ? '9999px' : '2px',
                animationDelay: `${piece.delayMs}ms`,
                '--cx': `${piece.dx}px`,
                '--cy': `${piece.dy}px`,
                '--cr': `${piece.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))
      )}
    </div>
  );
};

const renderFoodGlyph = (kind: PetFoodKind, isDark: boolean) => {
  const cls = 'h-4 w-4';
  if (kind === 'apple') {
    return <Apple className={`${cls} text-[#ff5e57]`} />;
  }
  if (kind === 'cookie') {
    return <Cookie className={`${cls} text-[#d48c46]`} />;
  }
  if (kind === 'tea') {
    return <Coffee className={`${cls} ${isDark ? 'text-[#e5d5c5]' : 'text-[#7c5c3e]'}`} />;
  }
  return (
    <svg viewBox="0 0 20 20" className={cls} aria-hidden="true">
      <path
        d="M10 3.2 L16.4 14.2 Q16.8 15.6 15.2 15.6 L4.8 15.6 Q3.2 15.6 3.6 14.2 Z"
        fill="#f7f7f5"
        stroke="rgba(30,30,34,0.45)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect x="7.6" y="11.4" width="4.8" height="4.2" rx="1" fill="#23252b" />
    </svg>
  );
};

interface PetAmbientOverlayProps {
  isDark: boolean;
  isSleeping: boolean;
  showDownCloud: boolean;
  juggling: boolean;
  foodFlight: PetFoodFlight | null;
  bursts: readonly PetAmbientBurst[];
}

export const PetAmbientOverlay: React.FC<PetAmbientOverlayProps> = ({
  isDark,
  isSleeping,
  showDownCloud,
  juggling,
  foodFlight,
  bursts,
}) => {
  if (!isSleeping && !showDownCloud && !juggling && !foodFlight && bursts.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      {isSleeping && (
        <div className="pointer-events-none absolute -top-2 right-0 flex flex-col items-end">
          <span
            className={`ai-pet-zzz text-[11px] font-bold tracking-tight ${
              isDark ? 'text-white/80' : 'text-[#1c1c1e]/65'
            }`}
          >
            Z
          </span>
          <span
            className={`ai-pet-zzz -mt-2 mr-2 text-[9px] font-semibold tracking-tight ${
              isDark ? 'text-white/62' : 'text-[#1c1c1e]/48'
            }`}
            style={{ animationDelay: '0.8s' }}
          >
            z
          </span>
        </div>
      )}

      {showDownCloud && !isSleeping && (
        <div className="ai-pet-rain-cloud pointer-events-none absolute -top-6 left-1/2 flex flex-col items-center">
          <CloudRain
            className={`h-5 w-5 ${
              isDark ? 'text-[#9cb2cf]/85' : 'text-[#5b718c]/85'
            }`}
          />
          <div className="flex gap-1.5 -mt-1">
            <span
              className={`ai-pet-rain-drop h-1.5 w-0.5 rounded-full ${
                isDark ? 'bg-[#9cb2cf]/80' : 'bg-[#5b718c]/70'
              }`}
            />
            <span
              className={`ai-pet-rain-drop h-1.5 w-0.5 rounded-full ${
                isDark ? 'bg-[#9cb2cf]/80' : 'bg-[#5b718c]/70'
              }`}
              style={{ animationDelay: '0.45s' }}
            />
          </div>
        </div>
      )}

      {juggling && (
        <span
          className={`ai-pet-juggle-ball pointer-events-none absolute top-1/2 left-1/2 -ml-1.5 -mt-1.5 h-3 w-3 rounded-full shadow-sm ${
            isDark
              ? 'bg-white/90 ring-1 ring-black/20'
              : 'bg-[#1c1c1e]/82 ring-1 ring-white/80'
          }`}
        />
      )}

      {foodFlight && (
        <span
          key={foodFlight.id}
          className={`pointer-events-none absolute top-1/2 left-1/2 -ml-3 -mt-3 flex h-6 w-6 items-center justify-center rounded-full shadow-sm backdrop-blur-sm ${
            isDark ? 'bg-[#1c1c1e]/78 ring-1 ring-white/18' : 'bg-white/86 ring-1 ring-black/10'
          } ${foodFlight.fromLeft ? 'ai-pet-food-left' : 'ai-pet-food-right'}`}
        >
          {renderFoodGlyph(foodFlight.kind, isDark)}
        </span>
      )}

      {bursts.map((b, idx) => {
        const offsetX = idx % 2 === 0 ? -12 : 12;
        return (
          <span
            key={b.id}
            style={{ '--sx': `${offsetX}px` } as React.CSSProperties}
            className="ai-pet-mood-spark pointer-events-none absolute -top-1 left-1/2"
          >
            {b.kind === 'heart' ? (
              <Heart className="h-3.5 w-3.5 fill-[#ff4d6d] text-[#ff4d6d]" />
            ) : b.kind === 'note' ? (
              <Music
                className={`h-3.5 w-3.5 ${
                  isDark ? 'text-white/82' : 'text-[#1c1c1e]/75'
                }`}
              />
            ) : (
              <Star className="h-3.5 w-3.5 fill-[#ffbe0b] text-[#ffbe0b]" />
            )}
          </span>
        );
      })}
    </div>
  );
};

interface PetQuickBarProps {
  isDark: boolean;
  t: LocaleMessages;
  petColor: string;
  petSize: number;
  menuLayout: PetQuickMenuLayout;
  sizeEditorOpen: boolean;
  colorEditorOpen: boolean;
  reducedMotion: boolean;
  roamPaused: boolean;
  careKind: PetContextualCareKind;
  careUrgent: boolean;
  onMenuHoverChange: (hover: boolean) => void;
  onToggleSizeEditor: () => void;
  onToggleColorEditor: () => void;
  onChangeColor: (color: string) => void;
  onChangeSize: (size: number) => void;
  onQuickTodo: () => void;
  onQuickWallpaper: () => void;
  onContextualCare: () => void;
  onToggleRoam: () => void;
  onHidePet: () => void;
}

export const PetQuickBar: React.FC<PetQuickBarProps> = ({
  isDark,
  t,
  petColor,
  petSize,
  menuLayout,
  sizeEditorOpen,
  colorEditorOpen,
  reducedMotion,
  roamPaused,
  careKind,
  careUrgent,
  onMenuHoverChange,
  onToggleSizeEditor,
  onToggleColorEditor,
  onChangeColor,
  onChangeSize,
  onQuickTodo,
  onQuickWallpaper,
  onContextualCare,
  onToggleRoam,
  onHidePet,
}) => {
  const { dockSide, horizontalAlign, orbitRadius, arcAngles, anchorOffsetFromCenter } =
    menuLayout;
  const haloSize = Math.round(Math.max(petSize * 1.18, 92));
  const isCentered = horizontalAlign === 'center';

  type ArcActionItem = {
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    active?: boolean;
    accentClass?: string;
    showColorDot?: boolean;
    statusDotColor?: string;
    delayMs: number;
    angleDeg: number;
    tooltipSide: 'left' | 'right';
  };

  const careMeta = (() => {
    switch (careKind) {
      case 'wake':
        return {
          label: t.aiPetActionWake,
          icon: <Sun className="h-4 w-4" />,
          accentClass: 'text-[#ff9f0a]',
          statusDotColor: undefined,
        };
      case 'feed':
        return {
          label: t.aiPetActionFeed,
          icon: <Cookie className="h-4 w-4" />,
          accentClass: 'text-[#ff9f0a]',
          statusDotColor: careUrgent ? '#ff9f0a' : undefined,
        };
      case 'comfort':
        return {
          label: t.aiPetActionComfort,
          icon: <Heart className="h-4 w-4" />,
          accentClass: 'text-[#ff4d6d]',
          statusDotColor: '#ff4d6d',
        };
      case 'nap':
        return {
          label: t.aiPetActionNap,
          icon: <Moon className="h-4 w-4" />,
          accentClass: isDark ? 'text-[#64d2ff]' : 'text-[#5856d6]',
          statusDotColor: careUrgent ? (isDark ? '#64d2ff' : '#5856d6') : undefined,
        };
      case 'play':
      default:
        return {
          label: t.aiPetActionPlay,
          icon: <Sparkles className="h-4 w-4" />,
          accentClass: 'text-[#ff9f0a]',
          statusDotColor: undefined,
        };
    }
  })();

  const rawLeftActions = [
    {
      id: 'todo',
      label: t.aiPetActionTodo,
      icon: <ListTodo className="h-4 w-4" />,
      onClick: onQuickTodo,
      delayMs: 0,
    },
    {
      id: 'wallpaper',
      label: t.aiPetActionWallpaper,
      icon: <Image className="h-4 w-4" />,
      onClick: onQuickWallpaper,
      delayMs: 32,
    },
    ...(!reducedMotion
      ? [
          {
            id: 'roam',
            label: roamPaused ? t.aiPetActionResume : t.aiPetActionPause,
            icon: roamPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />,
            onClick: onToggleRoam,
            delayMs: 64,
          },
        ]
      : []),
  ];

  const rawRightActions = [
    {
      id: 'care',
      label: careMeta.label,
      icon: careMeta.icon,
      onClick: onContextualCare,
      accentClass: careMeta.accentClass,
      statusDotColor: careMeta.statusDotColor,
      delayMs: 0,
    },
    {
      id: 'color',
      label: t.aiPetActionColor,
      icon: <Palette className="h-4 w-4" />,
      onClick: onToggleColorEditor,
      active: colorEditorOpen,
      showColorDot: true,
      delayMs: 32,
    },
    {
      id: 'resize',
      label: t.aiPetActionResize,
      icon: <Scaling className="h-4 w-4" />,
      onClick: onToggleSizeEditor,
      active: sizeEditorOpen,
      delayMs: 64,
    },
  ];

  const hideAction = {
    id: 'hide',
    label: t.aiPetActionHide,
    icon: <EyeOff className="h-4 w-4" />,
    onClick: onHidePet,
    accentClass: 'opacity-85 hover:opacity-100',
    delayMs: 88,
  };

  let arcItems: ArcActionItem[];
  if (isCentered) {
    const leftCount = rawLeftActions.length;
    const hideIdx = leftCount + rawRightActions.length;
    arcItems = [
      ...rawLeftActions.map((item, idx) => ({
        ...item,
        angleDeg: arcAngles[idx] ?? 180,
        tooltipSide: 'left' as const,
      })),
      ...rawRightActions.map((item, idx) => ({
        ...item,
        angleDeg: arcAngles[leftCount + idx] ?? 0,
        tooltipSide: 'right' as const,
      })),
      {
        ...hideAction,
        angleDeg: arcAngles[hideIdx] ?? (dockSide === 'below' ? 90 : -90),
        tooltipSide: 'right' as const,
      },
    ];
  } else {
    const combined = [
      rawRightActions[0],
      rawLeftActions[0],
      rawLeftActions[1],
      rawRightActions[1],
      rawRightActions[2],
      ...(rawLeftActions[2] ? [rawLeftActions[2]] : []),
      hideAction,
    ];
    arcItems = combined.map((item, idx) => ({
      ...item,
      angleDeg: arcAngles[idx] ?? (horizontalAlign === 'left' ? 0 : 180),
      delayMs: idx * 24,
      tooltipSide: horizontalAlign === 'left' ? 'right' : 'left',
    }));
  }

  const glassSurfaceClass = isDark
    ? 'border-white/18 bg-[#1c1c1e]/88 text-white/92 shadow-[0_12px_28px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.1)]'
    : 'border-white/85 bg-white/90 text-[#1c1c1e] shadow-[0_10px_24px_rgba(15,23,42,0.2),inset_0_1px_0_rgba(255,255,255,0.88)]';

  const tooltipClass = isDark
    ? 'border-white/15 bg-[#1c1c1e]/92 text-white/95 shadow-[0_6px_18px_rgba(0,0,0,0.36)]'
    : 'border-white/80 bg-[#1c1c1e]/88 text-white shadow-[0_6px_18px_rgba(15,23,42,0.24)]';

  const renderColorEditor = () => {
    const isCustomActive = !AI_PET_PRESET_COLORS.some(
      (c) => c.toLowerCase() === petColor.toLowerCase()
    );
    const ringClass = isDark
      ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
      : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';

    return (
      <div
        data-theme={isDark ? 'dark' : 'light'}
        onPointerEnter={() => onMenuHoverChange(true)}
        onPointerLeave={() => onMenuHoverChange(false)}
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`ai-pet-arc-glass ai-pet-subpanel pointer-events-auto flex items-center gap-2 rounded-full border px-3 py-1.5 backdrop-blur-xl ${glassSurfaceClass}`}
      >
        {AI_PET_PRESET_COLORS.map((color) => {
          const active = petColor.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => onChangeColor(color)}
              aria-label={color}
              style={{ backgroundColor: color }}
              className={`h-[16px] w-[16px] rounded-full transition-transform hover:scale-110 active:scale-90 cursor-pointer ${
                active
                  ? ringClass
                  : isDark
                  ? 'ring-1 ring-inset ring-white/25'
                  : 'ring-1 ring-inset ring-black/15'
              }`}
            />
          );
        })}
        <label
          aria-label={t.aiPetColorLabel}
          title={petColor}
          className={`relative flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform hover:scale-110 active:scale-90 ${
            isCustomActive
              ? ringClass
              : isDark
              ? 'ring-1 ring-white/20'
              : 'ring-1 ring-black/15'
          }`}
          style={{
            background:
              'conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
          }}
        >
          {isCustomActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none h-[9px] w-[9px] rounded-full ring-1 ring-white/85 shadow-sm"
              style={{ backgroundColor: petColor }}
            />
          )}
          <input
            type="color"
            value={petColor}
            onChange={(e) => onChangeColor(normalizeAiPetColor(e.target.value))}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    );
  };

  const renderSizeEditor = () => (
    <div
      data-theme={isDark ? 'dark' : 'light'}
      onPointerEnter={() => onMenuHoverChange(true)}
      onPointerLeave={() => onMenuHoverChange(false)}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`ai-pet-arc-glass ai-pet-subpanel pointer-events-auto flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 backdrop-blur-xl ${glassSurfaceClass}`}
    >
      <span className="text-[11px] font-medium whitespace-nowrap opacity-75">
        {t.aiPetSizeLabel}
      </span>
      <div className="w-24">
        <LiquidSlider
          min={AI_PET_MIN_SIZE}
          max={AI_PET_MAX_SIZE}
          step={2}
          value={petSize}
          onChange={(next) => onChangeSize(clampAiPetSize(next))}
          ariaLabel={t.aiPetSizeLabel}
          dark={isDark}
        />
      </div>
      <span className="w-9 text-right text-[11px] font-semibold tabular-nums">
        {petSize}px
      </span>
    </div>
  );

  const anchorAlignClass =
    horizontalAlign === 'left'
      ? 'left-0 items-start'
      : horizontalAlign === 'right'
      ? 'right-0 items-end'
      : 'left-1/2 -translate-x-1/2 items-center';

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="pointer-events-none absolute inset-0 z-10 overflow-visible"
    >
      <span
        aria-hidden="true"
        className={`ai-pet-arc-halo pointer-events-none absolute left-1/2 top-1/2 rounded-full border ${
          isDark
            ? 'border-white/32 bg-white/8'
            : 'border-white/75 bg-white/24'
        }`}
        style={{
          width: `${haloSize}px`,
          height: `${haloSize}px`,
        }}
      />

      {arcItems.map((item) => {
        const rad = (item.angleDeg * Math.PI) / 180;
        const tx = Math.round(Math.cos(rad) * orbitRadius);
        const ty = Math.round(Math.sin(rad) * orbitRadius);

        return (
          <div
            key={item.id}
            style={
              {
                left: `calc(50% + ${tx}px)`,
                top: `calc(50% + ${ty}px)`,
                animationDelay: `${item.delayMs}ms`,
                '--arc-from-x': `${-tx}px`,
                '--arc-from-y': `${-ty}px`,
              } as React.CSSProperties
            }
            onPointerEnter={() => onMenuHoverChange(true)}
            onPointerLeave={() => onMenuHoverChange(false)}
            className="ai-pet-arc-item group/arc-btn pointer-events-auto absolute"
          >
            <button
              type="button"
              data-theme={isDark ? 'dark' : 'light'}
              onClick={item.onClick}
              aria-label={item.label}
              className={`ai-pet-arc-glass relative flex h-[34px] w-[34px] items-center justify-center rounded-full border backdrop-blur-xl transition-[transform,background-color,box-shadow,border-color] duration-150 ease-out hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff] cursor-pointer ${glassSurfaceClass} ${
                item.active
                  ? isDark
                    ? 'border-[#0a84ff]/70 text-[#0a84ff] ring-2 ring-[#0a84ff]/45'
                    : 'border-[#007aff]/65 text-[#007aff] ring-2 ring-[#007aff]/35'
                  : item.accentClass ?? ''
              }`}
            >
              {item.icon}
              {item.showColorDot && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-0.5 -right-0.5 h-[10px] w-[10px] rounded-full ring-[1.5px] ${
                    isDark ? 'ring-[#1c1c1e]' : 'ring-white'
                  }`}
                  style={{ backgroundColor: petColor }}
                />
              )}
              {item.statusDotColor && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-0.5 -right-0.5 h-[8px] w-[8px] rounded-full ring-[1.5px] ${
                    isDark ? 'ring-[#1c1c1e]' : 'ring-white'
                  }`}
                  style={{ backgroundColor: item.statusDotColor }}
                />
              )}
            </button>

            <span
              role="tooltip"
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-medium leading-tight opacity-0 transition-opacity duration-150 group-hover/arc-btn:opacity-100 group-focus-within/arc-btn:opacity-100 ${tooltipClass} ${
                item.tooltipSide === 'left' ? 'right-full mr-2' : 'left-full ml-2'
              }`}
            >
              {item.label}
            </span>
          </div>
        );
      })}

      {(sizeEditorOpen || colorEditorOpen) && (
        <div
          className={`pointer-events-none absolute flex flex-col gap-2 ${anchorAlignClass}`}
          style={
            dockSide === 'above'
              ? { bottom: `calc(50% + ${anchorOffsetFromCenter}px)` }
              : { top: `calc(50% + ${anchorOffsetFromCenter}px)` }
          }
        >
          {sizeEditorOpen && renderSizeEditor()}
          {colorEditorOpen && renderColorEditor()}
        </div>
      )}
    </div>
  );
};
