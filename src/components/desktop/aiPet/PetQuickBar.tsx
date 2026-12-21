import React from 'react';
import {
  EyeOff,
  Image,
  ListTodo,
  MessageSquareText,
  Palette,
  Pause,
  Play,
  Scaling,
  Sparkles,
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
import type { PetConfettiBurst, PetDanmakuItem } from './petTypesAndUtils';

interface PetDanmakuOverlayProps {
  items: readonly PetDanmakuItem[];
  isDark: boolean;
  danmakuPositionClass: string;
  danmakuAlignClass: string;
  onOpenAssistant: (prompt?: string) => void;
}

export const PetDanmakuOverlay: React.FC<PetDanmakuOverlayProps> = ({
  items,
  isDark,
  danmakuPositionClass,
  danmakuAlignClass,
  onOpenAssistant,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      className={`pointer-events-none absolute flex w-max max-w-[248px] flex-col gap-1.5 transition-[margin] duration-150 ${danmakuPositionClass} ${danmakuAlignClass}`}
    >
      {items.map((item) => (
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
          className={`ai-pet-danmaku pointer-events-auto max-w-[248px] rounded-2xl border px-3 py-1.5 text-left text-[12px] font-medium leading-[1.38] shadow-[0_10px_26px_rgba(0,0,0,0.18)] backdrop-blur-xl transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer ${
            isDark
              ? 'border-white/16 bg-[#1c1c1e]/82 text-white/92 hover:bg-[#2c2c2e]/90'
              : 'border-white/75 bg-white/86 text-[#1d1d1f] hover:bg-white/96'
          }`}
        >
          <span className="line-clamp-2">{item.text}</span>
        </button>
      ))}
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

interface PetQuickBarProps {
  isDark: boolean;
  t: LocaleMessages;
  petColor: string;
  petSize: number;
  dockSide: 'below' | 'above';
  horizontalAlign: 'center' | 'left' | 'right';
  sizeEditorOpen: boolean;
  colorEditorOpen: boolean;
  reducedMotion: boolean;
  roamPaused: boolean;
  onMenuHoverChange: (hover: boolean) => void;
  onToggleSizeEditor: () => void;
  onToggleColorEditor: () => void;
  onChangeColor: (color: string) => void;
  onChangeSize: (size: number) => void;
  onOpenAssistant: () => void;
  onQuickTodo: () => void;
  onQuickWallpaper: () => void;
  onPoke: () => void;
  onToggleRoam: () => void;
  onHidePet: () => void;
}

export const PetQuickBar: React.FC<PetQuickBarProps> = ({
  isDark,
  t,
  petColor,
  petSize,
  dockSide,
  horizontalAlign,
  sizeEditorOpen,
  colorEditorOpen,
  reducedMotion,
  roamPaused,
  onMenuHoverChange,
  onToggleSizeEditor,
  onToggleColorEditor,
  onChangeColor,
  onChangeSize,
  onOpenAssistant,
  onQuickTodo,
  onQuickWallpaper,
  onPoke,
  onToggleRoam,
  onHidePet,
}) => {
  const renderColorEditor = () => {
    const isCustomActive = !AI_PET_PRESET_COLORS.some(
      (c) => c.toLowerCase() === petColor.toLowerCase()
    );
    const ringClass = isDark
      ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1c1e]'
      : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white';

    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
          isDark
            ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
            : 'border-white/75 bg-white/92 text-[#1d1d1f]'
        }`}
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
              className={`h-[16px] w-[16px] rounded-full transition-transform active:scale-90 cursor-pointer ${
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
          className={`relative flex h-[18px] w-[18px] items-center justify-center overflow-hidden rounded-full cursor-pointer transition-transform active:scale-90 ${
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
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.2)] backdrop-blur-2xl ${
        isDark
          ? 'border-white/15 bg-[#1c1c1e]/88 text-white/90'
          : 'border-white/75 bg-white/92 text-[#1d1d1f]'
      }`}
    >
      <span className="text-[11px] font-medium whitespace-nowrap opacity-70">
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

  return (
    <div
      onPointerEnter={() => onMenuHoverChange(true)}
      onPointerLeave={() => onMenuHoverChange(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`ai-pet-quickbar pointer-events-auto absolute z-10 flex flex-col gap-1.5 ${
        horizontalAlign === 'left'
          ? 'left-0 items-start'
          : horizontalAlign === 'right'
          ? 'right-0 items-end'
          : 'left-1/2 -translate-x-1/2 items-center'
      } ${dockSide === 'above' ? 'bottom-full mb-2.5' : 'top-full mt-2'}`}
    >
      {sizeEditorOpen && dockSide === 'above' && renderSizeEditor()}
      {colorEditorOpen && dockSide === 'above' && renderColorEditor()}

      <div
        className={`flex items-center gap-1 rounded-full border p-1 shadow-[0_12px_30px_rgba(0,0,0,0.22)] backdrop-blur-2xl ${
          isDark
            ? 'border-white/15 bg-[#1c1c1e]/84 text-white/90'
            : 'border-white/75 bg-white/88 text-[#1d1d1f]'
        }`}
      >
        <button
          type="button"
          onClick={onOpenAssistant}
          title={t.aiPetActionChat}
          className="inline-flex items-center gap-1 rounded-full bg-[#007aff] px-2.5 py-1 text-[11.5px] font-semibold text-white whitespace-nowrap transition hover:brightness-110 active:scale-95 cursor-pointer"
        >
          <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
          <span>{t.aiPetActionChat}</span>
        </button>

        <button
          type="button"
          onClick={onQuickTodo}
          title={t.aiPetActionTodo}
          aria-label={t.aiPetActionTodo}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
          }`}
        >
          <ListTodo className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onQuickWallpaper}
          title={t.aiPetActionWallpaper}
          aria-label={t.aiPetActionWallpaper}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
          }`}
        >
          <Image className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onPoke}
          title={t.aiPetActionPoke}
          aria-label={t.aiPetActionPoke}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-[#ff9f0a]" />
        </button>

        <button
          type="button"
          onClick={onToggleColorEditor}
          title={t.aiPetActionColor}
          aria-label={t.aiPetActionColor}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            colorEditorOpen
              ? 'bg-[#007aff]/18 text-[#007aff]'
              : isDark
              ? 'hover:bg-white/12 text-white/82'
              : 'hover:bg-black/6 text-[#1d1d1f]/80'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleSizeEditor}
          title={t.aiPetActionResize}
          aria-label={t.aiPetActionResize}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            sizeEditorOpen
              ? 'bg-[#007aff]/18 text-[#007aff]'
              : isDark
              ? 'hover:bg-white/12 text-white/82'
              : 'hover:bg-black/6 text-[#1d1d1f]/80'
          }`}
        >
          <Scaling className="h-3.5 w-3.5" />
        </button>

        {!reducedMotion && (
          <button
            type="button"
            onClick={onToggleRoam}
            title={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
            aria-label={roamPaused ? t.aiPetActionResume : t.aiPetActionPause}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
              isDark ? 'hover:bg-white/12 text-white/82' : 'hover:bg-black/6 text-[#1d1d1f]/80'
            }`}
          >
            {roamPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        )}

        <button
          type="button"
          onClick={onHidePet}
          title={t.aiPetActionHide}
          aria-label={t.aiPetActionHide}
          className={`flex h-7 w-7 items-center justify-center rounded-full transition active:scale-95 cursor-pointer ${
            isDark
              ? 'hover:bg-white/12 text-white/55 hover:text-white/90'
              : 'hover:bg-black/6 text-[#1d1d1f]/50 hover:text-[#1d1d1f]/90'
          }`}
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      </div>

      {sizeEditorOpen && dockSide === 'below' && renderSizeEditor()}
      {colorEditorOpen && dockSide === 'below' && renderColorEditor()}
    </div>
  );
};
