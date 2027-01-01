import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bike,
  Bus,
  Calculator,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Grid3X3,
  Home,
  KeyRound,
  Plane,
  RefreshCw,
  ShieldCheck,
  Ship,
  Umbrella,
} from 'lucide-react';
import { useT } from '../../i18n';
import {
  CAPTCHA_TOKEN_TTL_MS,
  createCaptchaChallenge,
  createSeededRandom,
  issueLocalCaptchaToken,
  verifyIconGridSelection,
  verifyMathAnswer,
  type CaptchaIconCategory,
  type CaptchaMode,
  type IconGridChallenge,
  type MathChallenge,
} from './captchaChallenge';

interface ImageCaptchaWidgetProps {
  isDark: boolean;
  resetKey: number;
  onTokenChange: (token: string | null) => void;
}

const ICON_COMPONENTS: Record<
  CaptchaIconCategory,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  bus: Bus,
  car: Car,
  bike: Bike,
  plane: Plane,
  ship: Ship,
  home: Home,
  clock: Clock,
  key: KeyRound,
  umbrella: Umbrella,
  coffee: Coffee,
};

function drawMathCaptchaCanvas(
  canvas: HTMLCanvasElement,
  challenge: MathChallenge,
  isDark: boolean
): void {
  const width = 168;
  const height = 46;
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rng = createSeededRandom(challenge.noiseSeed);

  ctx.fillStyle = isDark ? '#1c1c1e' : '#f4f5f7';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
  ctx.lineWidth = 1;
  for (let x = 14; x < width; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 12; y < height; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(rng() * width * 0.25, rng() * height);
    ctx.bezierCurveTo(
      width * 0.3 + rng() * width * 0.2,
      rng() * height,
      width * 0.55 + rng() * width * 0.2,
      rng() * height,
      width * (0.78 + rng() * 0.22),
      rng() * height
    );
    ctx.strokeStyle = isDark
      ? `rgba(10, 132, 255, ${(0.22 + rng() * 0.24).toFixed(2)})`
      : `rgba(0, 122, 255, ${(0.18 + rng() * 0.2).toFixed(2)})`;
    ctx.lineWidth = 1 + rng() * 0.8;
    ctx.stroke();
  }

  for (let i = 0; i < 36; i += 1) {
    ctx.fillStyle = isDark
      ? `rgba(255, 255, 255, ${(0.1 + rng() * 0.22).toFixed(2)})`
      : `rgba(0, 0, 0, ${(0.08 + rng() * 0.16).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(rng() * width, rng() * height, 0.7 + rng() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  const tokens = challenge.expression.replace('= ?', '=').split(' ').filter(Boolean);
  const startX = 24;
  const stepX = (width - 42) / Math.max(1, tokens.length);
  const paletteDark = ['#f5f5f7', '#9ad0ff', '#c7e9ff', '#e5e5ea'];
  const paletteLight = ['#1c1c1e', '#0055b3', '#2c2c2e', '#0a4a8f'];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  tokens.forEach((token, index) => {
    ctx.save();
    const x = startX + index * stepX + stepX * 0.4 + (rng() - 0.5) * 4;
    const y = height / 2 + (rng() - 0.5) * 6;
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.28);
    const fontSize = 19 + Math.floor(rng() * 3);
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const palette = isDark ? paletteDark : paletteLight;
    ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
    ctx.fillText(token, 0, 0);
    ctx.restore();
  });
}

export const ImageCaptchaWidget: React.FC<ImageCaptchaWidgetProps> = ({
  isDark,
  resetKey,
  onTokenChange,
}) => {
  const t = useT();
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mathInputRef = useRef<HTMLInputElement | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [verified, setVerified] = useState(false);
  const [mode, setMode] = useState<CaptchaMode>('icon_grid');
  const [challenge, setChallenge] = useState(() => createCaptchaChallenge('icon_grid'));
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [mathInput, setMathInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [verifiedAtMs, setVerifiedAtMs] = useState<number | null>(null);

  const getCategoryLabel = useCallback(
    (category: CaptchaIconCategory): string => {
      const map: Record<CaptchaIconCategory, string> = {
        bus: t.accountCaptchaObjBus,
        car: t.accountCaptchaObjCar,
        bike: t.accountCaptchaObjBike,
        plane: t.accountCaptchaObjPlane,
        ship: t.accountCaptchaObjShip,
        home: t.accountCaptchaObjHome,
        clock: t.accountCaptchaObjClock,
        key: t.accountCaptchaObjKey,
        umbrella: t.accountCaptchaObjUmbrella,
        coffee: t.accountCaptchaObjCoffee,
      };
      return map[category];
    },
    [t]
  );

  const regenerateChallenge = useCallback(
    (nextMode: CaptchaMode, excludeCategory?: CaptchaIconCategory) => {
      setChallenge(createCaptchaChallenge(nextMode, Math.random, Date.now(), excludeCategory));
      setSelectedIndices([]);
      setMathInput('');
      setErrorText(null);
    },
    []
  );

  useEffect(() => {
    if (resetKey === 0) return;
    setVerified(false);
    setVerifiedAtMs(null);
    setExpanded(false);
    setSelectedIndices([]);
    setMathInput('');
    setErrorText(null);
    setChallenge(createCaptchaChallenge(mode));
    onTokenChangeRef.current(null);
  }, [resetKey, mode]);

  useEffect(() => {
    if (!verified || verifiedAtMs == null) return;
    const remainMs = Math.max(0, CAPTCHA_TOKEN_TTL_MS - (Date.now() - verifiedAtMs));
    const timer = window.setTimeout(() => {
      setVerified(false);
      setVerifiedAtMs(null);
      setErrorText(null);
      setChallenge(createCaptchaChallenge(mode));
      onTokenChangeRef.current(null);
    }, remainMs);
    return () => window.clearTimeout(timer);
  }, [verified, verifiedAtMs, mode]);

  useEffect(() => {
    if (!expanded || verified || challenge.kind !== 'math' || !canvasRef.current) return;
    drawMathCaptchaCanvas(canvasRef.current, challenge, isDark);
  }, [expanded, verified, challenge, isDark]);

  const handleOpenPanel = () => {
    setErrorText(null);
    setExpanded(true);
    if (mode === 'math') {
      window.setTimeout(() => mathInputRef.current?.focus(), 40);
    }
  };

  const handleResetVerified = () => {
    setVerified(false);
    setVerifiedAtMs(null);
    setExpanded(true);
    regenerateChallenge(
      mode,
      challenge.kind === 'icon_grid' ? challenge.targetCategory : undefined
    );
    onTokenChangeRef.current(null);
  };

  const handleRefresh = () => {
    regenerateChallenge(
      mode,
      challenge.kind === 'icon_grid' ? challenge.targetCategory : undefined
    );
  };

  const handleSwitchMode = () => {
    const nextMode: CaptchaMode = mode === 'icon_grid' ? 'math' : 'icon_grid';
    setMode(nextMode);
    regenerateChallenge(nextMode);
    if (nextMode === 'math') {
      window.setTimeout(() => mathInputRef.current?.focus(), 40);
    }
  };

  const toggleGridCell = (index: number) => {
    setErrorText(null);
    setSelectedIndices((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index]
    );
  };

  const completeVerification = () => {
    const now = Date.now();
    const token = issueLocalCaptchaToken(challenge.id, now);
    setVerified(true);
    setVerifiedAtMs(now);
    setExpanded(false);
    setErrorText(null);
    onTokenChangeRef.current(token);
  };

  const handleVerify = () => {
    if (challenge.kind === 'icon_grid') {
      if (selectedIndices.length === 0) {
        setErrorText(t.accountCaptchaSelectHint);
        return;
      }
      if (verifyIconGridSelection(challenge, selectedIndices)) {
        completeVerification();
      } else {
        setErrorText(t.accountCaptchaTryAgain);
        setChallenge(createCaptchaChallenge('icon_grid', Math.random, Date.now(), challenge.targetCategory));
        setSelectedIndices([]);
      }
      return;
    }

    if (verifyMathAnswer(challenge, mathInput)) {
      completeVerification();
    } else {
      setErrorText(t.accountCaptchaMathWrong);
      setChallenge(createCaptchaChallenge('math'));
      setMathInput('');
      mathInputRef.current?.focus();
    }
  };

  if (verified) {
    return (
      <div
        className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-[12.5px] ${
          isDark
            ? 'bg-[#30d158]/12 text-[#30db5b] ring-1 ring-inset ring-[#30d158]/24'
            : 'bg-[#34c759]/10 text-[#248a3d] ring-1 ring-inset ring-[#34c759]/22'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="truncate font-medium">{t.accountCaptchaVerified}</span>
        </div>
        <button
          type="button"
          onClick={handleResetVerified}
          className={`shrink-0 text-[11.5px] font-medium underline-offset-2 hover:underline cursor-pointer ${
            isDark ? 'text-white/62 hover:text-white/88' : 'text-[#525257] hover:text-[#1c1c1e]'
          }`}
        >
          {t.accountCaptchaReverify}
        </button>
      </div>
    );
  }

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={handleOpenPanel}
        className={`flex w-full items-center justify-between gap-2.5 rounded-[9px] px-3 py-2.5 text-left transition-colors cursor-pointer ${
          isDark
            ? 'bg-white/[0.04] hover:bg-white/[0.07] ring-1 ring-inset ring-white/[0.1]'
            : 'bg-black/[0.025] hover:bg-black/[0.045] ring-1 ring-inset ring-black/[0.08]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] ring-1 ring-inset ${
              isDark
                ? 'bg-black/25 ring-white/24'
                : 'bg-white ring-black/18 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
            }`}
          />
          <span
            className={`truncate text-[12.5px] font-medium ${
              isDark ? 'text-white/86' : 'text-[#1c1c1e]'
            }`}
          >
            {t.accountCaptchaTrigger}
          </span>
        </span>
        <span
          className={`flex shrink-0 items-center gap-1 text-[11px] ${
            isDark ? 'text-white/44' : 'text-[#6c6c70]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t.accountCaptchaBadge}</span>
        </span>
      </button>
    );
  }

  const iconGridChallenge = challenge.kind === 'icon_grid' ? (challenge as IconGridChallenge) : null;

  return (
    <div
      className={`w-full overflow-hidden rounded-[11px] ${
        isDark
          ? 'bg-white/[0.045] ring-1 ring-inset ring-white/[0.11]'
          : 'bg-white ring-1 ring-inset ring-black/[0.09] shadow-[0_2px_10px_rgba(0,0,0,0.05)]'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 text-[12px] ${
          isDark
            ? 'bg-white/[0.04] border-b border-white/[0.08]'
            : 'bg-[#007aff]/[0.055] border-b border-black/[0.06]'
        }`}
      >
        <div className="min-w-0">
          {iconGridChallenge ? (
            <span className={isDark ? 'text-white/84' : 'text-[#1c1c1e]'}>
              {t.accountCaptchaSelectAllPrefix}
              <strong
                className={`mx-1 font-semibold ${
                  isDark ? 'text-[#409cff]' : 'text-[#0066cc]'
                }`}
              >
                {getCategoryLabel(iconGridChallenge.targetCategory)}
              </strong>
              {t.accountCaptchaSelectAllSuffix}
            </span>
          ) : (
            <span className={isDark ? 'text-white/84' : 'text-[#1c1c1e]'}>
              {t.accountCaptchaMathPrompt}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className={`shrink-0 text-[11px] cursor-pointer ${
            isDark ? 'text-white/46 hover:text-white/80' : 'text-[#6c6c70] hover:text-[#1c1c1e]'
          }`}
        >
          {t.accountCaptchaCollapse}
        </button>
      </div>

      <div className="space-y-2.5 p-3">
        {iconGridChallenge ? (
          <div className="grid grid-cols-3 gap-1.5">
            {iconGridChallenge.cells.map((cell) => {
              const Icon = ICON_COMPONENTS[cell.category];
              const isSelected = selectedIndices.includes(cell.index);
              const stripeAngle = (cell.noiseSeed % 50) + 20;
              return (
                <button
                  key={`${iconGridChallenge.id}-${cell.index}`}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={getCategoryLabel(cell.category)}
                  onClick={() => toggleGridCell(cell.index)}
                  className={`relative flex h-[60px] items-center justify-center overflow-hidden rounded-[8px] transition-all cursor-pointer ${
                    isSelected
                      ? isDark
                        ? 'bg-[#0a84ff]/20 ring-2 ring-[#0a84ff]'
                        : 'bg-[#007aff]/12 ring-2 ring-[#007aff]'
                      : isDark
                      ? 'bg-white/[0.04] hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.08]'
                      : 'bg-[#f5f6f8] hover:bg-[#ebedf2] ring-1 ring-inset ring-black/[0.06]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-[0.14]"
                    style={{
                      backgroundImage: isDark
                        ? `repeating-linear-gradient(${stripeAngle}deg, transparent 0px, transparent 8px, rgba(255,255,255,0.4) 8px, rgba(255,255,255,0.4) 9px)`
                        : `repeating-linear-gradient(${stripeAngle}deg, transparent 0px, transparent 8px, rgba(0,0,0,0.22) 8px, rgba(0,0,0,0.22) 9px)`,
                    }}
                  />
                  <span
                    className="relative z-[1] flex items-center justify-center"
                    style={{
                      transform: `translate(${cell.offsetX}px, ${cell.offsetY}px) rotate(${cell.rotationDeg}deg) scale(${cell.scale})`,
                    }}
                  >
                    <Icon
                      className={`h-6 w-6 ${
                        isSelected
                          ? isDark
                            ? 'text-[#64b5ff]'
                            : 'text-[#0066cc]'
                          : isDark
                          ? 'text-white/82'
                          : 'text-[#2c2c2e]'
                      }`}
                      strokeWidth={1.85}
                    />
                  </span>
                  {isSelected && (
                    <span className="absolute right-1 top-1 z-[2] flex h-4 w-4 items-center justify-center rounded-full bg-[#007aff] text-white shadow-sm">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <canvas
              ref={canvasRef}
              width={168}
              height={46}
              onClick={handleRefresh}
              title={t.accountCaptchaRefresh}
              className={`h-[46px] w-[168px] shrink-0 rounded-[8px] cursor-pointer ${
                isDark ? 'ring-1 ring-white/[0.12]' : 'ring-1 ring-black/[0.08]'
              }`}
            />
            <input
              ref={mathInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={mathInput}
              onChange={(e) => {
                setErrorText(null);
                setMathInput(e.target.value.replace(/[^\d]/g, ''));
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleVerify();
                }
              }}
              placeholder={t.accountCaptchaMathPlaceholder}
              className={`h-[46px] min-w-[96px] flex-1 rounded-[8px] px-3 text-[14px] font-medium outline-none ${
                isDark
                  ? 'bg-white/[0.06] text-white/92 placeholder:text-white/35 ring-1 ring-inset ring-white/[0.12] focus:ring-[#0a84ff]'
                  : 'bg-[#f5f6f8] text-[#1c1c1e] placeholder:text-[#8e8e93] ring-1 ring-inset ring-black/[0.08] focus:ring-[#007aff]'
              }`}
            />
          </div>
        )}

        {errorText && (
          <p
            role="alert"
            className={`text-[11.5px] leading-snug ${
              isDark ? 'text-[#ff6961]' : 'text-[#d70015]'
            }`}
          >
            {errorText}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefresh}
              className={`inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[11.5px] transition-colors cursor-pointer ${
                isDark
                  ? 'text-white/64 hover:bg-white/[0.08] hover:text-white/90'
                  : 'text-[#525257] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
              }`}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t.accountCaptchaRefresh}</span>
            </button>
            <button
              type="button"
              onClick={handleSwitchMode}
              className={`inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[11.5px] transition-colors cursor-pointer ${
                isDark
                  ? 'text-white/64 hover:bg-white/[0.08] hover:text-white/90'
                  : 'text-[#525257] hover:bg-black/[0.05] hover:text-[#1c1c1e]'
              }`}
            >
              {mode === 'icon_grid' ? (
                <>
                  <Calculator className="h-3.5 w-3.5" />
                  <span>{t.accountCaptchaSwitchMath}</span>
                </>
              ) : (
                <>
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>{t.accountCaptchaSwitchGrid}</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleVerify}
            className="inline-flex h-7 items-center justify-center rounded-[6px] bg-[#007aff] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#0066dd] cursor-pointer"
          >
            {t.accountCaptchaVerifyBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
