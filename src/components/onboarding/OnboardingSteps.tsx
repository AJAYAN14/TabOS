import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Cloud,
  Contrast,
  Image as ImageIcon,
  Layers,
  MousePointerClick,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { IconStyle, ThemeMode } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import {
  AI_PET_NAME_MAX_LENGTH,
  AI_PET_PRESET_COLORS,
  normalizeAiPetColor,
} from '../../store/slices/persistence';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { LANGUAGE_OPTIONS, useT, type SupportedLang } from '../../i18n';
import { createGrokBot, type GrokBotInstance } from '../../engine/grokBotEngine';
import { prefersReducedMotion } from '../../utils/spring';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { MAC_ROUNDED_FONT, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { MacSegmentedControl } from '../ui/Modal';
import { MacSelect } from '../ui/MacPickers';
import { LiquidSlider, LiquidSwitch } from '../ui/LiquidControls';
import {
  BOT_VIEWBOX_SIZE,
  buildBotTheme,
} from '../desktop/aiPet/petTypesAndUtils';
import {
  EngineSvg,
  SEARCH_ENGINES,
  SEARCH_ENGINE_LABELS,
  resolveSearchEngine,
} from '../widgets/SearchWidget';
import { getDefaultSearchEngine } from '../../utils/desktopSearch';
import {
  HELLO_GREETINGS,
  type OnboardingFinishAction,
} from './onboardingMotion';
import { HELLO_STATIC_SVGS } from './helloStaticSvgs';
import { AppleHelloEnglishEffect } from './apple-hello-effect';

import { formatShortcutLabel, resolveShortcutMap } from '../../utils/shortcuts';

const HELLO_INTRO_SPEED = 0.5;
const HELLO_INTRO_FALLBACK_MS = 2800;

function getSelectionRingClass(isDark: boolean, active: boolean): string {
  if (active) {
    return isDark
      ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1e1f24]'
      : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-[#f6f6f8]';
  }
  return isDark
    ? 'ring-1 ring-inset ring-white/[0.12] group-hover:ring-white/[0.28]'
    : 'ring-1 ring-inset ring-black/[0.09] group-hover:ring-black/[0.22]';
}

interface CommonStepProps {
  isDark: boolean;
}

interface StepHeroHeaderProps {
  icon: React.ReactNode;
  iconGradient: string;
  title: string;
  subtitle: string;
  isDark: boolean;
}

const StepHeroHeader: React.FC<StepHeroHeaderProps> = ({
  icon,
  iconGradient,
  title,
  subtitle,
  isDark,
}) => {
  const iconClipRef = useRef<HTMLDivElement | null>(null);
  useSquircle(iconClipRef, {
    radius: 14,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
  });

  return (
    <div className="flex flex-col items-center text-center">
      <div
        style={{
          boxShadow: isDark
            ? '0 6px 16px rgba(0,0,0,0.28)'
            : '0 6px 14px rgba(0,0,0,0.10)',
        }}
        className="relative h-[50px] w-[50px] rounded-[14px]"
      >
        <div
          ref={iconClipRef}
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden rounded-[14px]"
        >
          <div
            style={{ background: iconGradient }}
            className="h-full w-full"
          />
        </div>
        <div
          aria-hidden="true"
          style={{
            boxShadow: isDark
              ? 'inset 0 1px 0 rgba(255,255,255,0.28)'
              : 'inset 0 1px 0 rgba(255,255,255,0.42)',
          }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[14px] text-white"
        >
          {icon}
        </div>
      </div>
      <h2
        style={{ fontFamily: MAC_SYSTEM_FONT }}
        className={`mt-4 text-[25px] font-semibold tracking-[-0.025em] leading-[1.2] sm:text-[26px] ${
          isDark ? 'text-white/95' : 'text-[#1c1c1e]'
        }`}
      >
        {title}
      </h2>
      <p
        className={`mx-auto mt-1.5 max-w-[440px] text-balance text-[13px] leading-[1.5] ${
          isDark ? 'text-white/58' : 'text-[#6c6c70]'
        }`}
      >
        {subtitle}
      </p>
    </div>
  );
};

interface GroupedCardProps {
  isDark: boolean;
  className?: string;
  children: React.ReactNode;
}

const GroupedCard: React.FC<GroupedCardProps> = ({
  isDark,
  className = '',
  children,
}) => {
  const bgRef = useRef<HTMLDivElement | null>(null);
  const borderRef = useRef<HTMLDivElement | null>(null);
  useSquircle(bgRef, {
    radius: 14,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    syncKey: isDark ? 'd' : 'l',
  });
  useSquircle(borderRef, {
    radius: 14,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
    border: {
      width: 1,
      color: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)',
    },
    syncKey: isDark ? 'd' : 'l',
  });

  return (
    <div
      style={{
        boxShadow: isDark ? undefined : '0 1px 2px rgba(15,23,42,0.03)',
      }}
      className={`relative w-full rounded-[14px] ${className}`}
    >
      <div
        ref={bgRef}
        aria-hidden="true"
        style={{
          backgroundColor: isDark
            ? 'rgba(255,255,255,0.055)'
            : 'rgba(255,255,255,0.90)',
        }}
        className="pointer-events-none absolute inset-0 rounded-[14px]"
      />
      <div
        ref={borderRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 rounded-[14px] bg-transparent"
      />
      <div className="relative z-[1] w-full overflow-hidden rounded-[14px]">
        {children}
      </div>
    </div>
  );
};

interface GroupedRowProps {
  label: React.ReactNode;
  isDark: boolean;
  divided?: boolean;
  stackOnMobile?: boolean;
  children: React.ReactNode;
}

const GroupedRow: React.FC<GroupedRowProps> = ({
  label,
  isDark,
  divided = false,
  stackOnMobile = false,
  children,
}) => (
  <div
    className={`relative flex min-h-[52px] gap-3 px-4 py-2.5 ${
      stackOnMobile
        ? 'flex-col items-stretch sm:flex-row sm:items-center sm:justify-between'
        : 'flex-wrap items-center justify-between'
    } ${
      divided
        ? `before:pointer-events-none before:absolute before:top-0 before:left-4 before:right-4 before:h-px ${
            isDark ? 'before:bg-white/[0.08]' : 'before:bg-black/[0.06]'
          }`
        : ''
    }`}
  >
    <div
      className={`text-[13px] font-medium ${
        isDark ? 'text-white/88' : 'text-[#1c1c1e]'
      }`}
    >
      {label}
    </div>
    <div className={stackOnMobile ? 'flex w-full items-center sm:w-auto' : 'flex max-w-full items-center'}>
      {children}
    </div>
  </div>
);

interface HelloIntroStageProps {
  fading: boolean;
  onDrawComplete: () => void;
  onSkip: () => void;
}

export const HelloIntroStage: React.FC<HelloIntroStageProps> = ({
  fading,
  onDrawComplete,
  onSkip,
}) => {
  const completedRef = useRef(false);
  const onDrawCompleteRef = useRef(onDrawComplete);
  onDrawCompleteRef.current = onDrawComplete;

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    onDrawCompleteRef.current();
  };

  useEffect(() => {
    completedRef.current = false;
    const fallbackTimer = window.setTimeout(finishOnce, HELLO_INTRO_FALLBACK_MS);
    return () => window.clearTimeout(fallbackTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <button
      type="button"
      onClick={onSkip}
      aria-label="hello"
      className={`absolute inset-0 z-30 flex items-center justify-center border-0 bg-transparent p-6 outline-none cursor-pointer select-none ${
        fading ? 'onboarding-hello-exit pointer-events-none' : ''
      }`}
    >
      <div className="pointer-events-none flex items-center justify-center">
        <AppleHelloEnglishEffect
          gradient
          speed={HELLO_INTRO_SPEED}
          onAnimationComplete={finishOnce}
          className="relative h-[86px] w-auto max-w-[82vw] overflow-visible sm:h-[108px]"
        />
      </div>
    </button>
  );
};

interface HelloStepProps extends CommonStepProps {
  animateReveal: boolean;
}

export const HelloStep: React.FC<HelloStepProps> = ({
  isDark,
  animateReveal,
}) => {
  const t = useT();
  const lang = useAppStore((s) => s.settings.lang);
  const reduced = prefersReducedMotion();
  const defaultIdx = lang === 'en' ? 1 : 0;
  const [greetingIndex, setGreetingIndex] = useState(defaultIdx);
  const [paused, setPaused] = useState(reduced);
  const gradientId = useId();

  useEffect(() => {
    setGreetingIndex(defaultIdx);
  }, [defaultIdx]);

  useEffect(() => {
    if (paused || reduced) return;
    const timer = window.setInterval(() => {
      setGreetingIndex((prev) => (prev + 1) % HELLO_GREETINGS.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [paused, reduced]);

  const currentGreeting = HELLO_GREETINGS[greetingIndex] ?? HELLO_GREETINGS[0];
  const greetingSvg =
    HELLO_STATIC_SVGS[currentGreeting.lang] ?? HELLO_STATIC_SVGS['zh-CN'];
  const viewBoxParts = greetingSvg.viewBox.trim().split(/\s+/).map(Number);
  const gradX1 = Number.isFinite(viewBoxParts[0]) ? viewBoxParts[0] : 0;
  const gradWidth =
    Number.isFinite(viewBoxParts[2]) && viewBoxParts[2] > 0
      ? viewBoxParts[2]
      : greetingSvg.width;
  const gradX2 = gradX1 + gradWidth;
  const revealClass = animateReveal ? 'onboarding-reveal-item' : '';

  return (
    <div className="flex min-h-full w-full flex-col items-center justify-center px-6 pt-12 pb-4 text-center select-none">
      <div className="my-auto flex flex-col items-center">
        <div
          style={animateReveal ? { animationDelay: '20ms' } : undefined}
          className={`relative flex min-h-[104px] items-center justify-center sm:min-h-[120px] ${revealClass}`}
        >
          <svg
            key={currentGreeting.lang}
            role="img"
            aria-label={currentGreeting.text}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={greetingSvg.viewBox}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={greetingSvg.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ width: `${Math.round(greetingSvg.width * 0.088)}px` }}
            className="onboarding-greeting-fade relative h-auto max-w-[78vw] overflow-visible"
          >
            <defs>
              <linearGradient
                id={gradientId}
                gradientUnits="userSpaceOnUse"
                x1={String(gradX1)}
                y1="0"
                x2={String(gradX2)}
                y2="0"
              >
                <stop offset="0%" stopColor={isDark ? '#4da3ff' : '#0a84ff'} />
                <stop offset="36%" stopColor={isDark ? '#9882ff' : '#7b61ff'} />
                <stop offset="72%" stopColor={isDark ? '#ff6482' : '#ff375f'} />
                <stop offset="100%" stopColor={isDark ? '#ffb340' : '#ff9f0a'} />
              </linearGradient>
            </defs>
            <g transform={greetingSvg.transform}>
              {greetingSvg.paths.map((d, idx) => (
                <path key={idx} d={d} />
              ))}
            </g>
          </svg>
        </div>

        <h1
          style={{
            fontFamily: MAC_ROUNDED_FONT,
            ...(animateReveal ? { animationDelay: '65ms' } : undefined),
          }}
          className={`mt-5 text-[24px] font-semibold tracking-[-0.02em] ${revealClass} ${
            isDark ? 'text-white/92' : 'text-[#1c1c1e]'
          }`}
        >
          TabOS
        </h1>

        <p
          style={animateReveal ? { animationDelay: '105ms' } : undefined}
          className={`mt-1.5 max-w-[360px] text-[13.5px] leading-[1.55] ${revealClass} ${
            isDark ? 'text-white/60' : 'text-[#6c6c70]'
          }`}
        >
          {t.onboardingHelloSubtitle}
        </p>

        {!reduced && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={
              paused ? t.onboardingPlayGreeting : t.onboardingPauseGreeting
            }
            style={animateReveal ? { animationDelay: '140ms' } : undefined}
            className={`mt-5 inline-flex h-7 w-7 items-center justify-center rounded-full transition-opacity duration-150 opacity-45 hover:opacity-100 cursor-pointer focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${revealClass} ${
              isDark
                ? 'bg-white/[0.10] text-white/80'
                : 'bg-black/[0.06] text-[#48484a]'
            }`}
          >
            {paused ? (
              <Play className="h-3 w-3 translate-x-[0.5px]" strokeWidth={2.2} />
            ) : (
              <Pause className="h-3 w-3" strokeWidth={2.2} />
            )}
          </button>
        )}
      </div>
    </div>
  );
};

const MiniDesktopPreview: React.FC<{ variant: 'light' | 'dark' }> = ({
  variant,
}) => {
  const light = variant === 'light';
  return (
    <div
      className={`relative h-full w-full p-2 ${
        light ? 'bg-[#dfe6f2]' : 'bg-[#12141a]'
      }`}
    >
      <div
        className={`flex h-full w-full flex-col overflow-hidden rounded-[6px] ${
          light
            ? 'bg-white/95 ring-1 ring-black/[0.07] shadow-[0_2px_6px_rgba(15,23,42,0.08)]'
            : 'bg-[#23252d] ring-1 ring-white/[0.10] shadow-[0_2px_6px_rgba(0,0,0,0.4)]'
        }`}
      >
        <div
          className={`flex h-[12px] items-center gap-1 border-b px-2 ${
            light
              ? 'border-black/[0.06] bg-[#f2f2f7]'
              : 'border-white/[0.08] bg-[#2c2e38]'
          }`}
        >
          <span className="h-[4px] w-[4px] rounded-full bg-[#ff5f57]" />
          <span className="h-[4px] w-[4px] rounded-full bg-[#febc2e]" />
          <span className="h-[4px] w-[4px] rounded-full bg-[#28c840]" />
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1.5 p-2">
          <div
            className={`col-span-2 rounded-[4px] ${
              light ? 'bg-[#007aff]/16' : 'bg-[#0a84ff]/26'
            }`}
          />
          <div
            className={`rounded-[4px] ${
              light ? 'bg-black/[0.06]' : 'bg-white/[0.09]'
            }`}
          />
          <div
            className={`rounded-[4px] ${
              light ? 'bg-black/[0.06]' : 'bg-white/[0.09]'
            }`}
          />
          <div
            className={`col-span-2 rounded-[4px] ${
              light ? 'bg-black/[0.05]' : 'bg-white/[0.07]'
            }`}
          />
        </div>
      </div>
    </div>
  );
};

const ThemeThumb: React.FC<{
  mode: ThemeMode;
  label: string;
  active: boolean;
  isDark: boolean;
  onSelect: () => void;
}> = ({ mode, label, active, isDark, onSelect }) => {
  const clipRef = useRef<HTMLDivElement | null>(null);
  useSquircle(clipRef, {
    radius: 12,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
  });

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex flex-col items-center gap-2 cursor-pointer focus-visible:outline-none"
    >
      <div
        className={`relative h-[78px] w-full rounded-[12px] transition-[box-shadow,transform] duration-150 group-active:scale-[0.98] sm:h-[86px] ${getSelectionRingClass(
          isDark,
          active
        )}`}
      >
        <div
          ref={clipRef}
          className="absolute inset-0 overflow-hidden rounded-[12px]"
        >
          {mode === 'light' && <MiniDesktopPreview variant="light" />}
          {mode === 'dark' && <MiniDesktopPreview variant="dark" />}
          {mode === 'auto' && (
            <div className="relative h-full w-full">
              <div
                className="absolute inset-0"
                style={{ clipPath: 'inset(0 50% 0 0)' }}
              >
                <MiniDesktopPreview variant="light" />
              </div>
              <div
                className="absolute inset-0"
                style={{ clipPath: 'inset(0 0 0 50%)' }}
              >
                <MiniDesktopPreview variant="dark" />
              </div>
            </div>
          )}
        </div>
        {active && (
          <span className="pointer-events-none absolute right-1.5 bottom-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#007aff] text-white shadow-[0_1px_4px_rgba(0,0,0,0.28)]">
            <Check className="h-2.5 w-2.5" strokeWidth={3} />
          </span>
        )}
      </div>
      <span
        className={`text-[12px] font-medium transition-colors ${
          active
            ? isDark
              ? 'text-[#0a84ff]'
              : 'text-[#007aff]'
            : isDark
            ? 'text-white/70 group-hover:text-white/92'
            : 'text-[#48484a] group-hover:text-[#1c1c1e]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};

export const AppearanceStep: React.FC<CommonStepProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const themeOptions: Array<{ id: ThemeMode; label: string }> = [
    { id: 'auto', label: t.themeModeAuto },
    { id: 'light', label: t.themeModeLight },
    { id: 'dark', label: t.themeModeDark },
  ];

  return (
    <div className="flex min-h-full w-full flex-col px-6 pt-7 pb-5 sm:px-10">
      <StepHeroHeader
        icon={<Contrast className="h-6 w-6" strokeWidth={2} />}
        iconGradient="linear-gradient(180deg, #4da3ff 0%, #0a68e6 100%)"
        title={t.onboardingAppearanceTitle}
        subtitle={t.onboardingAppearanceSubtitle}
        isDark={isDark}
      />

      <div className="mx-auto mt-6 w-full max-w-[520px] space-y-4">
        <div className="grid grid-cols-3 gap-4">
          {themeOptions.map((opt) => (
            <ThemeThumb
              key={opt.id}
              mode={opt.id}
              label={opt.label}
              active={(settings.theme ?? 'auto') === opt.id}
              isDark={isDark}
              onSelect={() => updateSettings({ theme: opt.id })}
            />
          ))}
        </div>

        <GroupedCard isDark={isDark}>
          <GroupedRow label={t.onboardingLanguageLabel} isDark={isDark}>
            <div className="w-[216px] flex justify-end">
              <MacSelect<SupportedLang>
                value={settings.lang}
                onChange={(lang) => updateSettings({ lang })}
                options={LANGUAGE_OPTIONS.map((opt) => ({
                  value: opt.code,
                  label: opt.nativeLabel,
                }))}
                ariaLabel={t.onboardingLanguageLabel}
                dark={isDark}
                size="sm"
                variant="bordered"
              />
            </div>
          </GroupedRow>
          <GroupedRow label={t.onboardingIconStyleLabel} isDark={isDark} divided>
            <div className="w-[216px]">
              <MacSegmentedControl<IconStyle>
                value={settings.iconStyle ?? 'default'}
                onChange={(iconStyle) => updateSettings({ iconStyle })}
                dark={isDark}
                shape="capsule"
                options={[
                  { id: 'default', label: t.iconStyleDefault },
                  { id: 'dark', label: t.iconStyleDark },
                ]}
              />
            </div>
          </GroupedRow>
          <GroupedRow label={t.iconLabelsLabel} isDark={isDark} divided>
            <div className="w-[216px]">
              <MacSegmentedControl<'show' | 'hide'>
                value={settings.showIconLabels !== false ? 'show' : 'hide'}
                onChange={(val) =>
                  updateSettings({ showIconLabels: val === 'show' })
                }
                dark={isDark}
                shape="capsule"
                options={[
                  { id: 'show', label: t.iconLabelsShow },
                  { id: 'hide', label: t.iconLabelsHide },
                ]}
              />
            </div>
          </GroupedRow>
        </GroupedCard>
      </div>
    </div>
  );
};

interface WallpaperThumbProps {
  src: string;
  label: string;
  active: boolean;
  isDark: boolean;
  onSelect: () => void;
}

const WallpaperThumb: React.FC<WallpaperThumbProps> = ({
  src,
  label,
  active,
  isDark,
  onSelect,
}) => {
  const thumbClipRef = useRef<HTMLDivElement | null>(null);
  useSquircle(thumbClipRef, {
    radius: 10,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
  });

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full min-w-0 flex-col items-center gap-1.5 text-center cursor-pointer focus-visible:outline-none"
    >
      <div
        className={`relative aspect-[16/10] w-full shrink-0 rounded-[10px] transition-[box-shadow,transform] duration-150 group-active:scale-[0.97] ${getSelectionRingClass(
          isDark,
          active
        )}`}
      >
        <div
          ref={thumbClipRef}
          className="absolute inset-0 overflow-hidden rounded-[10px] bg-black/10"
        >
          <img
            src={src}
            alt={label}
            loading="eager"
            decoding="sync"
            draggable={false}
            className="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </div>
        {active && (
          <span className="pointer-events-none absolute right-1.5 bottom-1.5 flex h-[17px] w-[17px] items-center justify-center rounded-full bg-[#007aff] text-white shadow-[0_1px_4px_rgba(0,0,0,0.3)]">
            <Check className="h-2.5 w-2.5" strokeWidth={3} />
          </span>
        )}
      </div>
      <span
        className={`w-full truncate text-[11px] font-medium transition-colors ${
          active
            ? isDark
              ? 'text-[#0a84ff]'
              : 'text-[#007aff]'
            : isDark
            ? 'text-white/60 group-hover:text-white/88'
            : 'text-[#6c6c70] group-hover:text-[#1c1c1e]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};

export const WallpaperStep: React.FC<CommonStepProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const isEn = settings.lang === 'en';

  const handleSelectPreset = (id: string) => {
    updateSettings({
      background: {
        ...settings.background,
        type: 'preset',
        src: id,
      },
    });
  };

  return (
    <div className="flex min-h-full w-full flex-col px-6 pt-7 pb-5 sm:px-9">
      <StepHeroHeader
        icon={<ImageIcon className="h-6 w-6" strokeWidth={2} />}
        iconGradient="linear-gradient(180deg, #5ad9f2 0%, #1592e6 100%)"
        title={t.onboardingWallpaperTitle}
        subtitle={t.onboardingWallpaperSubtitle}
        isDark={isDark}
      />

      <div className="mx-auto mt-5 w-full max-w-[580px] space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {WALLPAPER_PRESETS.map((preset) => {
            const active =
              settings.background.type === 'preset' &&
              settings.background.src === preset.id;
            return (
              <WallpaperThumb
                key={preset.id}
                src={preset.src}
                label={isEn ? preset.nameEn : preset.name}
                active={active}
                isDark={isDark}
                onSelect={() => handleSelectPreset(preset.id)}
              />
            );
          })}
        </div>

        <GroupedCard isDark={isDark} className="mx-auto max-w-[460px]">
          <div className="flex min-h-[48px] items-center gap-4 px-4 py-2">
            <div className="flex shrink-0 items-center gap-2">
              <Sun
                className={`h-4 w-4 ${isDark ? 'text-white/60' : 'text-[#8e8e93]'}`}
                strokeWidth={1.9}
              />
              <span
                className={`text-[13px] font-medium ${
                  isDark ? 'text-white/88' : 'text-[#1c1c1e]'
                }`}
              >
                {t.onboardingBlurLabel}
              </span>
            </div>
            <div className="flex-1">
              <LiquidSlider
                value={settings.backgroundBlur}
                min={0}
                max={50}
                step={1}
                dark={isDark}
                ariaLabel={t.onboardingBlurLabel}
                className="w-full"
                onChange={(backgroundBlur) => updateSettings({ backgroundBlur })}
              />
            </div>
            <span
              className={`w-[38px] shrink-0 text-right text-[12px] font-medium tabular-nums ${
                isDark ? 'text-white/68' : 'text-[#6c6c70]'
              }`}
            >
              {settings.backgroundBlur}px
            </span>
          </div>
        </GroupedCard>
      </div>
    </div>
  );
};

export const PreferencesStep: React.FC<CommonStepProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const screens = useAppStore((s) => s.screens);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const syncWidgetsByType = useAppStore((s) => s.syncWidgetsByType);

  const hasSearchWidget = screens.some((screen) =>
    screen.layout.some(
      (item) =>
        item.data.type === 'search' ||
        (item.data.type === 'stack' &&
          item.data.items.some((child) => child.type === 'search'))
    )
  );
  const activeEngine = hasSearchWidget
    ? getDefaultSearchEngine(screens)
    : resolveSearchEngine(undefined, settings.lang);

  return (
    <div className="flex min-h-full w-full flex-col px-6 pt-7 pb-5 sm:px-10">
      <StepHeroHeader
        icon={<SlidersHorizontal className="h-6 w-6" strokeWidth={2} />}
        iconGradient="linear-gradient(180deg, #b8bcc4 0%, #7d828c 100%)"
        title={t.onboardingPrefsHeading}
        subtitle={t.onboardingPrefsSubtitle}
        isDark={isDark}
      />

      <div className="mx-auto mt-7 w-full max-w-[520px]">
        <GroupedCard isDark={isDark}>
          <GroupedRow label={t.searchEngine} isDark={isDark} stackOnMobile>
            <div className={hasSearchWidget ? 'w-full sm:w-[264px]' : 'w-full sm:w-[264px] pointer-events-none opacity-50'}>
              <MacSegmentedControl
                value={activeEngine}
                onChange={(engine) => syncWidgetsByType('search', { searchEngine: engine })}
                dark={isDark}
                shape="capsule"
                options={SEARCH_ENGINES.map((engine) => ({
                  id: engine,
                  label: SEARCH_ENGINE_LABELS[engine],
                  icon: <EngineSvg engine={engine} className="h-[13.5px] w-[13.5px] shrink-0" />,
                }))}
              />
            </div>
          </GroupedRow>

          <GroupedRow label={t.timeFormat} isDark={isDark} divided stackOnMobile>
            <div className="w-full sm:w-[264px]">
              <MacSegmentedControl<'24' | '12'>
                value={settings.timeFormat === 12 ? '12' : '24'}
                onChange={(val) =>
                  updateSettings({ timeFormat: val === '12' ? 12 : 24 })
                }
                dark={isDark}
                shape="capsule"
                options={[
                  { id: '24', label: '24h' },
                  { id: '12', label: '12h' },
                ]}
              />
            </div>
          </GroupedRow>

          <GroupedRow label={t.openLinks} isDark={isDark} divided stackOnMobile>
            <div className="w-full sm:w-[264px]">
              <MacSegmentedControl<'current' | 'newTab'>
                value={settings.openCase}
                onChange={(openCase) => updateSettings({ openCase })}
                dark={isDark}
                shape="capsule"
                options={[
                  { id: 'current', label: t.currentTab },
                  { id: 'newTab', label: t.newTab },
                ]}
              />
            </div>
          </GroupedRow>
        </GroupedCard>
      </div>
    </div>
  );
};

export const CompanionStep: React.FC<CommonStepProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const botHostRef = useRef<HTMLDivElement | null>(null);
  const botRef = useRef<GrokBotInstance | null>(null);
  const petColor = normalizeAiPetColor(settings.aiPetColor);
  const petEnabled = settings.aiPetEnabled !== false;
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const host = botHostRef.current;
    if (!host) return;
    const bot = createGrokBot(host, {
      size: BOT_VIEWBOX_SIZE,
      zoomMul: 1.15,
      state: 'idle',
      seed: 18,
      follow: !reduced,
      gazeAlways: true,
      compact: true,
      staticMode: reduced,
      reducedMotion: reduced,
      theme: buildBotTheme(petColor),
      glow: null,
      recipesUrl: './static/grok-recipes.json',
    });
    botRef.current = bot;
    void bot.ready.then(() => {
      if (bot.el) {
        bot.el.style.width = '100%';
        bot.el.style.height = '100%';
      }
    });
    return () => {
      bot.destroy();
      if (botRef.current === bot) {
        botRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    botRef.current?.setTheme(buildBotTheme(petColor));
  }, [petColor]);

  const handlePoke = () => {
    if (!petEnabled) return;
    botRef.current?.setState('happy');
    window.setTimeout(() => {
      botRef.current?.setState('idle');
    }, 1100);
  };

  return (
    <div className="flex min-h-full w-full flex-col px-6 pt-7 pb-5 sm:px-10">
      <div className="flex flex-col items-center text-center">
        <button
          type="button"
          onClick={handlePoke}
          disabled={!petEnabled}
          title={t.onboardingCompanionPokeHint}
          aria-label={t.onboardingCompanionPokeHint}
          className={`relative flex h-[76px] w-[76px] items-center justify-center rounded-full transition-[transform,opacity,filter] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${
            petEnabled
              ? 'cursor-pointer active:scale-95'
              : 'cursor-not-allowed opacity-45 grayscale'
          }`}
          style={{
            backgroundColor: isDark
              ? 'rgba(255,255,255,0.06)'
              : 'rgba(255,255,255,0.92)',
            boxShadow: isDark
              ? 'inset 0 0 0 1px rgba(255,255,255,0.10), 0 6px 18px rgba(0,0,0,0.28)'
              : 'inset 0 0 0 1px rgba(0,0,0,0.07), 0 6px 16px rgba(15,23,42,0.08)',
          }}
        >
          <div ref={botHostRef} className="h-[64px] w-[64px]" />
        </button>

        <h2
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mt-3.5 text-[25px] font-semibold tracking-[-0.025em] leading-[1.2] sm:text-[26px] ${
            isDark ? 'text-white/95' : 'text-[#1c1c1e]'
          }`}
        >
          {t.onboardingCompanionTitle}
        </h2>
        <p
          className={`mx-auto mt-1.5 max-w-[440px] text-balance text-[13px] leading-[1.5] ${
            isDark ? 'text-white/58' : 'text-[#6c6c70]'
          }`}
        >
          {t.onboardingCompanionSubtitle}
        </p>
      </div>

      <div className="mx-auto mt-7 w-full max-w-[520px]">
        <GroupedCard isDark={isDark}>
          <GroupedRow label={t.onboardingCompanionEnable} isDark={isDark}>
            <LiquidSwitch
              checked={petEnabled}
              onChange={(aiPetEnabled) => updateSettings({ aiPetEnabled })}
              dark={isDark}
              ariaLabel={t.onboardingCompanionEnable}
            />
          </GroupedRow>

          <GroupedRow label={t.onboardingCompanionColor} isDark={isDark} divided>
            <div className="flex items-center gap-2">
              {AI_PET_PRESET_COLORS.map((hex) => {
                const active = petColor === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    aria-pressed={active}
                    onClick={() => updateSettings({ aiPetColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-[20px] w-[20px] rounded-full transition-transform duration-150 cursor-pointer active:scale-90 ${
                      active
                        ? isDark
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#26272c]'
                          : 'scale-110 ring-2 ring-[#1c1c1e]/70 ring-offset-2 ring-offset-white'
                        : 'ring-1 ring-inset ring-black/10 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </GroupedRow>

          <GroupedRow
            label={
              <label htmlFor="onboarding-user-call-name" className="cursor-pointer">
                {t.onboardingCompanionCallName}
              </label>
            }
            isDark={isDark}
            divided
          >
            <input
              id="onboarding-user-call-name"
              type="text"
              maxLength={AI_PET_NAME_MAX_LENGTH}
              value={settings.aiPetUserCallName ?? ''}
              onChange={(e) =>
                updateSettings({ aiPetUserCallName: e.target.value })
              }
              placeholder={t.onboardingCompanionCallNamePlaceholder}
              className={`w-[190px] rounded-full px-3.5 py-1.5 text-[12.5px] outline-none transition ${
                isDark
                  ? 'bg-white/[0.08] text-white placeholder:text-white/36 ring-1 ring-inset ring-white/[0.11] focus:bg-white/[0.12] focus:ring-2 focus:ring-[#0a84ff]/75'
                  : 'bg-black/[0.04] text-[#1c1c1e] placeholder:text-[#8e8e93] ring-1 ring-inset ring-black/[0.06] focus:bg-white focus:ring-2 focus:ring-[#007aff]/60'
              }`}
            />
          </GroupedRow>
        </GroupedCard>
      </div>
    </div>
  );
};

interface ReadyStepProps extends CommonStepProps {
  onQuickAction: (action: OnboardingFinishAction) => void;
}

export const ReadyStep: React.FC<ReadyStepProps> = ({
  isDark,
  onQuickAction,
}) => {
  const t = useT();
  const shortcutsOverrides = useAppStore((s) => s.settings.shortcuts);
  const resolvedShortcuts = useMemo(
    () => resolveShortcutMap(shortcutsOverrides),
    [shortcutsOverrides]
  );
  const aiShortcut = useMemo(
    () => formatShortcutLabel(resolvedShortcuts.toggleAi),
    [resolvedShortcuts.toggleAi]
  );
  const searchShortcut = useMemo(
    () => formatShortcutLabel(resolvedShortcuts.openDesktopSearch),
    [resolvedShortcuts.openDesktopSearch]
  );

  const tips: Array<{
    Icon: React.FC<{ className?: string; strokeWidth?: number }>;
    tint: string;
    title: string;
    desc: string;
    badge: string | null;
  }> = [
    {
      Icon: Search,
      tint: isDark ? '#4da3ff' : '#007aff',
      title: t.onboardingTipSearchTitle,
      desc: t.onboardingTipSearchDesc,
      badge: searchShortcut,
    },
    {
      Icon: Sparkles,
      tint: isDark ? '#a78bfa' : '#5e5ce6',
      title: t.onboardingTipAiTitle,
      desc: t.onboardingTipAiDesc.replace('{shortcut}', aiShortcut),
      badge: aiShortcut,
    },
    {
      Icon: Layers,
      tint: isDark ? '#30d158' : '#28a745',
      title: t.onboardingTipStackTitle,
      desc: t.onboardingTipStackDesc,
      badge: null,
    },
    {
      Icon: MousePointerClick,
      tint: isDark ? '#ff9f0a' : '#f5820a',
      title: t.onboardingTipDesktopTitle,
      desc: t.onboardingTipDesktopDesc,
      badge: null,
    },
  ];

  const quickLinks: Array<{
    action: OnboardingFinishAction;
    label: string;
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
  }> = [
    { action: 'settings-account', label: t.onboardingQuickCloud, icon: Cloud },
    { action: 'bookmarks', label: t.onboardingQuickBookmarks, icon: Bookmark },
    { action: 'settings-ai', label: t.onboardingQuickAi, icon: Sparkles },
  ];

  return (
    <div className="flex min-h-full w-full flex-col px-6 pt-7 pb-4 sm:px-10">
      <StepHeroHeader
        icon={<Check className="h-6 w-6" strokeWidth={2.6} />}
        iconGradient="linear-gradient(180deg, #42dc6c 0%, #24b049 100%)"
        title={t.onboardingReadyTitle}
        subtitle={t.onboardingReadySubtitle}
        isDark={isDark}
      />

      <div className="mx-auto mt-5 w-full max-w-[460px] space-y-3.5">
        {tips.map((tip) => {
          const TipIcon = tip.Icon;
          return (
            <div key={tip.title} className="flex items-start gap-3.5">
              <span
                style={{ color: tip.tint }}
                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center"
              >
                <TipIcon className="h-[22px] w-[22px]" strokeWidth={1.85} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[13.5px] font-semibold leading-snug ${
                      isDark ? 'text-white/92' : 'text-[#1c1c1e]'
                    }`}
                  >
                    {tip.title}
                  </span>
                  {tip.badge && (
                    <kbd
                      className={`shrink-0 rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-medium ${
                        isDark
                          ? 'bg-white/[0.10] text-white/70 ring-1 ring-inset ring-white/[0.08]'
                          : 'bg-black/[0.05] text-[#48484a] ring-1 ring-inset ring-black/[0.06]'
                      }`}
                    >
                      {tip.badge}
                    </kbd>
                  )}
                </div>
                <p
                  className={`mt-0.5 text-[12.5px] leading-[1.45] ${
                    isDark ? 'text-white/56' : 'text-[#6c6c70]'
                  }`}
                >
                  {tip.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-auto mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1">
        <span
          className={`text-[11.5px] ${
            isDark ? 'text-white/40' : 'text-[#8e8e93]'
          }`}
        >
          {t.onboardingQuickLinksLabel}
        </span>
        {quickLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.action}
              type="button"
              onClick={() => onQuickAction(item.action)}
              className={`inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 rounded ${
                isDark ? 'text-[#52a7ff]' : 'text-[#0066cc]'
              }`}
            >
              <Icon className="h-3 w-3" strokeWidth={2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
