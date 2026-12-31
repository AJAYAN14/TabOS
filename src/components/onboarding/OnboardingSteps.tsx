import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Cloud,
  ExternalLink,
  Pause,
  Play,
  Sun,
} from 'lucide-react';
import {
  JellyCheck,
  JellyGroup,
  JellySearch,
  JellySparkles,
  JellyWorkspace,
  type JellyHandle,
  type JellyIcon,
} from 'madeofjelly';
import type { IconStyle, ThemeMode } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import {
  AI_PET_NAME_MAX_LENGTH,
  AI_PET_PRESET_COLORS,
  normalizeAiPetColor,
} from '../../store/slices/persistence';
import { WALLPAPER_PRESETS } from '../../data/presets';
import { useT } from '../../i18n';
import { createGrokBot, type GrokBotInstance } from '../../engine/grokBotEngine';
import { prefersReducedMotion } from '../../utils/spring';
import { APPLE_SQUIRCLE_SMOOTHING, useSquircle } from '../../hooks/useSquircle';
import { MAC_ROUNDED_FONT, MAC_SYSTEM_FONT } from '../widgets/widgetTheme';
import { MacSegmentedControl } from '../ui/Modal';
import { LiquidSlider, LiquidSwitch } from '../ui/LiquidControls';
import {
  BOT_VIEWBOX_SIZE,
  buildBotTheme,
} from '../desktop/aiPet/petTypesAndUtils';
import { IconStyleCard } from '../modals/settings/settingsPrimitives';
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

const HELLO_INTRO_SPEED = 0.5;
const HELLO_INTRO_FALLBACK_MS = 2800;

function getAiAssistantShortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl+K';
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform =
    nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

interface CommonStepProps {
  isDark: boolean;
}

interface HelloIntroStageProps {
  isDark: boolean;
  fading: boolean;
  onDrawComplete: () => void;
  onSkip: () => void;
}

export const HelloIntroStage: React.FC<HelloIntroStageProps> = ({
  isDark,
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
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${
            isDark
              ? 'bg-[radial-gradient(ellipse_42%_34%_at_50%_50%,rgba(10,132,255,0.16)_0%,rgba(123,97,255,0.09)_38%,rgba(255,55,95,0.04)_58%,transparent_76%)]'
              : 'bg-[radial-gradient(ellipse_42%_34%_at_50%_50%,rgba(10,132,255,0.10)_0%,rgba(123,97,255,0.06)_38%,rgba(255,55,95,0.03)_58%,transparent_76%)]'
          }`}
        />
        <AppleHelloEnglishEffect
          gradient
          speed={HELLO_INTRO_SPEED}
          onAnimationComplete={finishOnce}
          className="relative h-[86px] w-auto max-w-[82vw] overflow-visible sm:h-[112px]"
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
  const revealClass = animateReveal ? 'onboarding-reveal-item' : '';

  return (
    <div className="flex min-h-full w-full flex-col items-center px-6 py-4 text-center select-none">
      <div className="my-auto flex flex-col items-center">
        <div
          style={animateReveal ? { animationDelay: '20ms' } : undefined}
          className={`relative flex min-h-[96px] items-center justify-center sm:min-h-[110px] ${revealClass}`}
        >
          <svg
            key={currentGreeting.lang}
            role="img"
            aria-label={currentGreeting.text}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={greetingSvg.viewBox}
            fill="none"
            stroke="currentColor"
            strokeWidth={greetingSvg.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ width: `${Math.round(greetingSvg.width * 0.082)}px` }}
            className={`onboarding-greeting-fade relative h-auto max-w-[78vw] overflow-visible ${
              isDark ? 'text-white/95' : 'text-[#1d1d1f]'
            }`}
          >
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
            ...(animateReveal ? { animationDelay: '60ms' } : undefined),
          }}
          className={`mt-4 text-[24px] font-semibold tracking-[-0.02em] sm:text-[26px] ${revealClass} ${
            isDark ? 'text-white/92' : 'text-[#1d1d1f]'
          }`}
        >
          TabOS
        </h1>

        <p
          style={animateReveal ? { animationDelay: '100ms' } : undefined}
          className={`mt-2 max-w-[380px] text-[14.5px] leading-[1.55] ${revealClass} ${
            isDark ? 'text-white/70' : 'text-[#48484a]'
          }`}
        >
          {t.onboardingHelloSubtitle}
        </p>

        <div
          style={animateReveal ? { animationDelay: '135ms' } : undefined}
          className={`mt-5 flex items-center gap-3 ${revealClass}`}
        >
          <span
            className={`text-[12.5px] ${
              isDark ? 'text-white/50' : 'text-[#6e6e73]'
            }`}
          >
            {t.onboardingHelloNote}
          </span>
          {!reduced && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={
                paused ? t.onboardingPlayGreeting : t.onboardingPauseGreeting
              }
              className={`inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                isDark
                  ? 'bg-white/10 text-white/72 hover:bg-white/18 hover:text-white'
                  : 'bg-black/[0.06] text-[#48484a] hover:bg-black/[0.11] hover:text-[#1d1d1f]'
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
              ? 'border-black/[0.06] bg-[#f4f5f7]'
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
              light ? 'bg-[#007aff]/14' : 'bg-[#0a84ff]/24'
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

export const AppearanceStep: React.FC<CommonStepProps> = ({ isDark }) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const themeOptions: Array<{ id: ThemeMode; label: string }> = [
    { id: 'auto', label: t.themeModeAuto },
    { id: 'light', label: t.themeModeLight },
    { id: 'dark', label: t.themeModeDark },
  ];

  const iconStyles: Array<{ id: IconStyle; label: string }> = [
    { id: 'default', label: t.iconStyleDefault },
    { id: 'dark', label: t.iconStyleDark },
  ];

  return (
    <div className="flex min-h-full w-full flex-col px-6 py-4 sm:px-10">
      <div className="my-auto w-full">
        <div className="text-center">
          <h2
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className={`text-[24px] font-semibold tracking-[-0.025em] sm:text-[27px] ${
              isDark ? 'text-white/95' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingAppearanceTitle}
          </h2>
          <p
            className={`mx-auto mt-1.5 max-w-[440px] text-balance text-[13.5px] leading-relaxed ${
              isDark ? 'text-white/62' : 'text-[#6e6e73]'
            }`}
          >
            {t.onboardingAppearanceSubtitle}
          </p>
        </div>

      <div className="mx-auto mt-6 w-full max-w-[540px] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className={`text-[13px] font-medium ${
              isDark ? 'text-white/82' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingLanguageLabel}
          </span>
          <div className="w-[210px]">
            <MacSegmentedControl<'zh-CN' | 'en'>
              value={settings.lang}
              onChange={(lang) => updateSettings({ lang })}
              dark={isDark}
              options={[
                { id: 'zh-CN', label: '简体中文' },
                { id: 'en', label: 'English' },
              ]}
            />
          </div>
        </div>

        <div
          className={`h-px w-full ${
            isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
          }`}
        />

        <div className="space-y-2.5">
          <div
            className={`text-[13px] font-medium ${
              isDark ? 'text-white/82' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingThemeLabel}
          </div>
          <div className="grid grid-cols-3 gap-3.5">
            {themeOptions.map((opt) => {
              const active = (settings.theme ?? 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.id })}
                  className="group flex flex-col items-center gap-2 cursor-pointer focus-visible:outline-none"
                >
                  <div
                    className={`relative h-[74px] w-full overflow-hidden rounded-[14px] transition-[box-shadow,transform] duration-150 group-active:scale-[0.98] sm:h-[82px] ${
                      active
                        ? isDark
                          ? 'ring-2 ring-[#0a84ff] ring-offset-2 ring-offset-[#1c1d22]'
                          : 'ring-2 ring-[#007aff] ring-offset-2 ring-offset-white'
                        : isDark
                        ? 'ring-1 ring-inset ring-white/[0.12] group-hover:ring-white/[0.26]'
                        : 'ring-1 ring-inset ring-black/[0.09] group-hover:ring-black/[0.18]'
                    }`}
                  >
                    {opt.id === 'light' && <MiniDesktopPreview variant="light" />}
                    {opt.id === 'dark' && <MiniDesktopPreview variant="dark" />}
                    {opt.id === 'auto' && (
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
                    {active && (
                      <span className="absolute right-1.5 bottom-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#007aff] text-white shadow-sm">
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[12.5px] font-medium transition-colors ${
                      active
                        ? isDark
                          ? 'text-[#0a84ff]'
                          : 'text-[#0064dc]'
                        : isDark
                        ? 'text-white/70 group-hover:text-white/90'
                        : 'text-[#48484a] group-hover:text-[#1d1d1f]'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span
            className={`text-[13px] font-medium ${
              isDark ? 'text-white/82' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingIconStyleLabel}
          </span>
          <div className="flex items-center gap-3">
            {iconStyles.map((item) => (
              <IconStyleCard
                key={item.id}
                id={item.id}
                label={item.label}
                active={(settings.iconStyle ?? 'default') === item.id}
                dark={isDark}
                onSelect={() => updateSettings({ iconStyle: item.id })}
              />
            ))}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

interface WallpaperThumbProps {
  id: string;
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
    radius: 12,
    smoothing: APPLE_SQUIRCLE_SMOOTHING,
  });

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full min-w-0 flex-col items-center gap-1.5 text-center cursor-pointer focus-visible:outline-none"
    >
      <div
        className={`relative aspect-[16/10] w-full shrink-0 rounded-[13px] transition-[box-shadow,transform] duration-150 group-active:scale-[0.97] ${
          active
            ? isDark
              ? 'ring-2 ring-[#0a84ff]'
              : 'ring-2 ring-[#007aff]'
            : isDark
            ? 'ring-1 ring-inset ring-white/[0.12] group-hover:ring-white/[0.28]'
            : 'ring-1 ring-inset ring-black/[0.08] group-hover:ring-black/[0.20]'
        }`}
      >
        <div
          ref={thumbClipRef}
          className="absolute inset-[2px] overflow-hidden rounded-[11px] bg-black/10"
        >
          <img
            src={src}
            alt={label}
            loading="eager"
            decoding="async"
            draggable={false}
            className="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </div>
        {active && (
          <span className="pointer-events-none absolute right-1.5 bottom-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#007aff] text-white shadow-[0_1px_4px_rgba(0,0,0,0.3)]">
            <Check className="h-2.5 w-2.5" strokeWidth={3} />
          </span>
        )}
      </div>
      <span
        className={`w-full truncate text-[11px] font-medium transition-colors ${
          active
            ? isDark
              ? 'text-[#0a84ff]'
              : 'text-[#0064dc]'
            : isDark
            ? 'text-white/62 group-hover:text-white/88'
            : 'text-[#48484a] group-hover:text-[#1d1d1f]'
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
    <div className="flex min-h-full w-full flex-col px-5 py-4 sm:px-9">
      <div className="my-auto w-full">
        <div className="text-center">
          <h2
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className={`text-[24px] font-semibold tracking-[-0.025em] sm:text-[27px] ${
              isDark ? 'text-white/95' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingWallpaperTitle}
          </h2>
          <p
            className={`mx-auto mt-1.5 max-w-[460px] text-balance text-[13.5px] leading-relaxed ${
              isDark ? 'text-white/62' : 'text-[#6e6e73]'
            }`}
          >
            {t.onboardingWallpaperSubtitle}
          </p>
        </div>

      <div className="mx-auto mt-5 grid w-full max-w-[640px] grid-cols-2 gap-3 sm:grid-cols-5">
        {WALLPAPER_PRESETS.map((preset) => {
          const active =
            settings.background.type === 'preset' &&
            settings.background.src === preset.id;
          return (
            <WallpaperThumb
              key={preset.id}
              id={preset.id}
              src={preset.src}
              label={isEn ? preset.nameEn : preset.name}
              active={active}
              isDark={isDark}
              onSelect={() => handleSelectPreset(preset.id)}
            />
          );
        })}
      </div>

      <div
        className={`mx-auto mt-5 flex w-full max-w-[460px] items-center gap-4 rounded-[14px] px-4 py-2.5 ${
          isDark
            ? 'bg-white/[0.06] ring-1 ring-inset ring-white/[0.09]'
            : 'bg-black/[0.035] ring-1 ring-inset ring-black/[0.05]'
        }`}
      >
        <div className="flex shrink-0 items-center gap-2">
          <Sun
            className={`h-4 w-4 ${isDark ? 'text-white/65' : 'text-[#6e6e73]'}`}
            strokeWidth={1.9}
          />
          <span
            className={`text-[12.5px] font-medium ${
              isDark ? 'text-white/86' : 'text-[#1d1d1f]'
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
            isDark ? 'text-white/70' : 'text-[#48484a]'
          }`}
        >
          {settings.backgroundBlur}px
        </span>
      </div>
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
    <div className="flex min-h-full w-full flex-col px-6 py-4 sm:px-10">
      <div className="my-auto w-full">
        <div className="text-center">
          <h2
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className={`text-[24px] font-semibold tracking-[-0.025em] sm:text-[27px] ${
              isDark ? 'text-white/95' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingPrefsHeading}
          </h2>
          <p
            className={`mx-auto mt-1.5 max-w-[460px] text-balance text-[13.5px] leading-relaxed ${
              isDark ? 'text-white/62' : 'text-[#6e6e73]'
            }`}
          >
            {t.onboardingPrefsSubtitle}
          </p>
        </div>

        <div className="mx-auto mt-8 w-full max-w-[500px] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={`text-[13.5px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.searchEngine}
            </span>
            <div
              role="radiogroup"
              aria-label={t.searchEngine}
              className={`inline-flex items-center gap-0.5 rounded-[10px] p-[3px] ${
                isDark
                  ? 'bg-white/[0.08] ring-1 ring-inset ring-white/[0.08]'
                  : 'bg-black/[0.06] ring-1 ring-inset ring-black/[0.04]'
              }`}
            >
              {SEARCH_ENGINES.map((engine) => {
                const active = activeEngine === engine;
                return (
                  <button
                    key={engine}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!hasSearchWidget}
                    onClick={() =>
                      syncWidgetsByType('search', { searchEngine: engine })
                    }
                    className={`inline-flex h-[28px] items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium transition-[background-color,box-shadow,color,transform] duration-150 ${
                      hasSearchWidget
                        ? 'cursor-pointer active:scale-[0.97]'
                        : 'cursor-not-allowed opacity-50'
                    } ${
                      active
                        ? isDark
                          ? 'bg-white/[0.18] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35),inset_0_0.5px_0_rgba(255,255,255,0.16)]'
                          : 'bg-white text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0.5px_1px_rgba(0,0,0,0.06)]'
                        : isDark
                        ? 'text-white/62 hover:text-white/88'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <EngineSvg engine={engine} className="h-[15px] w-[15px]" />
                    <span>{SEARCH_ENGINE_LABELS[engine]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`h-px w-full ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
            }`}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={`text-[13.5px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.timeFormat}
            </span>
            <div className="w-[216px]">
              <MacSegmentedControl<'24' | '12'>
                value={settings.timeFormat === 12 ? '12' : '24'}
                onChange={(val) =>
                  updateSettings({ timeFormat: val === '12' ? 12 : 24 })
                }
                dark={isDark}
                options={[
                  { id: '24', label: '24h' },
                  { id: '12', label: '12h' },
                ]}
              />
            </div>
          </div>

          <div
            className={`h-px w-full ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
            }`}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={`text-[13.5px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.openLinks}
            </span>
            <div className="w-[216px]">
              <MacSegmentedControl<'current' | 'newTab'>
                value={settings.openCase}
                onChange={(openCase) => updateSettings({ openCase })}
                dark={isDark}
                options={[
                  { id: 'current', label: t.currentTab },
                  { id: 'newTab', label: t.newTab },
                ]}
              />
            </div>
          </div>
        </div>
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
    <div className="flex min-h-full w-full flex-col px-6 py-4 sm:px-10">
      <div className="my-auto w-full">
        <div className="text-center">
          <h2
            style={{ fontFamily: MAC_SYSTEM_FONT }}
            className={`text-[24px] font-semibold tracking-[-0.025em] sm:text-[27px] ${
              isDark ? 'text-white/95' : 'text-[#1d1d1f]'
            }`}
          >
            {t.onboardingCompanionTitle}
          </h2>
          <p
            className={`mx-auto mt-1.5 max-w-[440px] text-balance text-[13.5px] leading-relaxed ${
              isDark ? 'text-white/62' : 'text-[#6e6e73]'
            }`}
          >
            {t.onboardingCompanionSubtitle}
          </p>
        </div>

      <div className="mx-auto mt-5 grid w-full max-w-[600px] grid-cols-1 items-center gap-5 sm:grid-cols-[190px_1fr]">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={handlePoke}
            disabled={!petEnabled}
            aria-label={t.onboardingCompanionPokeHint}
            className={`relative flex h-[118px] w-[118px] items-center justify-center rounded-full transition-[transform,opacity,filter] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/60 ${
              petEnabled
                ? 'cursor-pointer active:scale-95'
                : 'cursor-not-allowed opacity-45 grayscale'
            }`}
            style={{
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.06)'
                : 'rgba(0,0,0,0.035)',
              boxShadow: isDark
                ? `inset 0 0 0 1px rgba(255,255,255,0.1), 0 16px 36px ${petColor}22`
                : `inset 0 0 0 1px rgba(0,0,0,0.06), 0 14px 30px ${petColor}26`,
            }}
          >
            <div ref={botHostRef} className="h-[96px] w-[96px]" />
          </button>
          <span
            className={`text-[11.5px] ${
              isDark ? 'text-white/50' : 'text-[#86868b]'
            }`}
          >
            {t.onboardingCompanionPokeHint}
          </span>
        </div>

        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <span
              className={`text-[13px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.onboardingCompanionEnable}
            </span>
            <LiquidSwitch
              checked={petEnabled}
              onChange={(aiPetEnabled) => updateSettings({ aiPetEnabled })}
              dark={isDark}
              ariaLabel={t.onboardingCompanionEnable}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span
              className={`text-[13px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.onboardingCompanionColor}
            </span>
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
                    className={`h-[22px] w-[22px] rounded-full transition-transform duration-150 cursor-pointer active:scale-90 ${
                      active
                        ? isDark
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#1c1d22]'
                          : 'scale-110 ring-2 ring-[#1d1d1f]/75 ring-offset-2 ring-offset-white'
                        : 'hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="onboarding-user-call-name"
              className={`shrink-0 text-[13px] font-medium ${
                isDark ? 'text-white/86' : 'text-[#1d1d1f]'
              }`}
            >
              {t.onboardingCompanionCallName}
            </label>
            <input
              id="onboarding-user-call-name"
              type="text"
              maxLength={AI_PET_NAME_MAX_LENGTH}
              value={settings.aiPetUserCallName ?? ''}
              onChange={(e) =>
                updateSettings({ aiPetUserCallName: e.target.value })
              }
              placeholder={t.onboardingCompanionCallNamePlaceholder}
              className={`w-[176px] rounded-[10px] px-3 py-1.5 text-[12.5px] outline-none transition ${
                isDark
                  ? 'bg-white/[0.08] text-white placeholder:text-white/36 ring-1 ring-inset ring-white/[0.11] focus:bg-white/[0.12] focus:ring-2 focus:ring-[#0a84ff]/75'
                  : 'bg-black/[0.04] text-[#1d1d1f] placeholder:text-[#86868b] ring-1 ring-inset ring-black/[0.07] focus:bg-white focus:ring-2 focus:ring-[#007aff]/60'
              }`}
            />
          </div>
        </div>
      </div>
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
  const checkRef = useRef<JellyHandle | null>(null);
  const tipIconRefs = useRef<Array<JellyHandle | null>>([]);
  const aiShortcut = getAiAssistantShortcutLabel();

  const tips: Array<{
    Icon: JellyIcon;
    color: string;
    title: string;
    desc: string;
    badge: string | null;
  }> = [
    {
      Icon: JellySearch,
      color: '#339CFF',
      title: t.onboardingTipSearchTitle,
      desc: t.onboardingTipSearchDesc,
      badge: '/',
    },
    {
      Icon: JellySparkles,
      color: '#977AFF',
      title: t.onboardingTipAiTitle,
      desc: t.onboardingTipAiDesc.replace('{shortcut}', aiShortcut),
      badge: aiShortcut,
    },
    {
      Icon: JellyGroup,
      color: '#22CA91',
      title: t.onboardingTipStackTitle,
      desc: t.onboardingTipStackDesc,
      badge: null,
    },
    {
      Icon: JellyWorkspace,
      color: '#FF9500',
      title: t.onboardingTipDesktopTitle,
      desc: t.onboardingTipDesktopDesc,
      badge: null,
    },
  ];

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => checkRef.current?.play(), 160));
    tips.forEach((_, idx) => {
      timers.push(
        window.setTimeout(() => tipIconRefs.current[idx]?.play(), 300 + idx * 90)
      );
    });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const quickLinks: Array<{
    action: OnboardingFinishAction;
    label: string;
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
  }> = [
    { action: 'settings-account', label: t.onboardingQuickCloud, icon: Cloud },
    { action: 'bookmarks', label: t.onboardingQuickBookmarks, icon: Bookmark },
    { action: 'settings-ai', label: t.onboardingQuickAi, icon: ExternalLink },
  ];

  return (
    <div className="flex min-h-full w-full flex-col px-6 py-4 sm:px-10">
      <div className="my-auto w-full">
        <div className="flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => checkRef.current?.play()}
          onPointerEnter={() => checkRef.current?.play()}
          aria-label={t.onboardingReadyTitle}
          className="relative flex h-[54px] w-[54px] items-center justify-center rounded-full cursor-pointer outline-none transition-transform duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-[#22ca91]/60"
        >
          <JellyCheck
            ref={checkRef}
            size={50}
            color={isDark ? '#30d158' : '#22ca91'}
            speed={1}
            trigger="manual"
            sound="off"
          />
        </button>
        <h2
          style={{ fontFamily: MAC_SYSTEM_FONT }}
          className={`mt-3 text-[24px] font-semibold tracking-[-0.025em] sm:text-[27px] ${
            isDark ? 'text-white/95' : 'text-[#1d1d1f]'
          }`}
        >
          {t.onboardingReadyTitle}
        </h2>
        <p
          className={`mt-1 max-w-[420px] text-[13.5px] leading-relaxed ${
            isDark ? 'text-white/62' : 'text-[#6e6e73]'
          }`}
        >
          {t.onboardingReadySubtitle}
        </p>
      </div>

      <div className="mx-auto mt-5 grid w-full max-w-[600px] grid-cols-1 gap-2.5 sm:grid-cols-2">
        {tips.map((tip, idx) => {
          const JellyTipIcon = tip.Icon;
          return (
            <div
              key={tip.title}
              onPointerEnter={() => tipIconRefs.current[idx]?.play()}
              onClick={() => tipIconRefs.current[idx]?.play()}
              className={`flex items-start gap-3 rounded-[16px] p-3.5 transition-colors cursor-default ${
                isDark
                  ? 'bg-white/[0.06] ring-1 ring-inset ring-white/[0.09] hover:bg-white/[0.085]'
                  : 'bg-black/[0.03] ring-1 ring-inset ring-black/[0.05] hover:bg-black/[0.045]'
              }`}
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
                <JellyTipIcon
                  ref={(handle) => {
                    tipIconRefs.current[idx] = handle;
                  }}
                  size={26}
                  color={tip.color}
                  speed={1}
                  trigger="manual"
                  sound="off"
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`truncate text-[13px] font-semibold ${
                      isDark ? 'text-white/92' : 'text-[#1d1d1f]'
                    }`}
                  >
                    {tip.title}
                  </span>
                  {tip.badge && (
                    <kbd
                      className={`shrink-0 rounded-[6px] px-1.5 py-[1px] text-[10.5px] font-semibold ${
                        isDark
                          ? 'bg-white/[0.12] text-white/80'
                          : 'bg-black/[0.07] text-[#48484a]'
                      }`}
                    >
                      {tip.badge}
                    </kbd>
                  )}
                </div>
                <p
                  className={`mt-0.5 text-[12px] leading-snug ${
                    isDark ? 'text-white/58' : 'text-[#6e6e73]'
                  }`}
                >
                  {tip.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-auto mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <span
          className={`text-[11.5px] ${
            isDark ? 'text-white/44' : 'text-[#86868b]'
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
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                isDark
                  ? 'text-[#64a8ff] hover:bg-[#0a84ff]/14'
                  : 'text-[#0064dc] hover:bg-[#007aff]/[0.08]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      </div>
    </div>
  );
};
