import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, ExternalLink } from 'lucide-react';
import { isExtensionEnv } from '../../platform/browser';
import { getSupabaseConfig } from '../../services/supabase/client';
import { openExternalAuthWebPage } from '../../services/supabase/authService';
import { useT } from '../../i18n';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      size?: 'normal' | 'compact' | 'flexible';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_ID = 'tabos-cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptLoadPromise: Promise<TurnstileApi | null> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<TurnstileApi | null>((resolve) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile ?? null), { once: true });
      existing.addEventListener('error', () => {
        scriptLoadPromise = null;
        resolve(null);
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile ?? null);
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

interface TurnstileWidgetProps {
  isDark: boolean;
  resetKey: number;
  onTokenChange: (token: string | null) => void;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  isDark,
  resetKey,
  onTokenChange,
}) => {
  const t = useT();
  const config = getSupabaseConfig();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  const [loadFailed, setLoadFailed] = useState(false);

  const siteKey = config.turnstileSiteKey;
  const isExt = isExtensionEnv();

  useEffect(() => {
    if (!siteKey || isExt) return;
    let cancelled = false;
    setLoadFailed(false);

    void loadTurnstileScript().then((api) => {
      if (cancelled) return;
      if (!api || !containerRef.current) {
        setLoadFailed(true);
        onTokenChangeRef.current(null);
        return;
      }
      if (widgetIdRef.current) {
        try {
          api.remove(widgetIdRef.current);
        } catch {
          // ignore stale widget cleanup error
        }
        widgetIdRef.current = null;
      }
      widgetIdRef.current = api.render(containerRef.current, {
        sitekey: siteKey,
        theme: isDark ? 'dark' : 'light',
        size: 'flexible',
        callback: (token) => onTokenChangeRef.current(token),
        'expired-callback': () => onTokenChangeRef.current(null),
        'error-callback': () => {
          setLoadFailed(true);
          onTokenChangeRef.current(null);
        },
      });
    });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore unmount cleanup error
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isDark, isExt]);

  useEffect(() => {
    if (resetKey === 0) return;
    onTokenChangeRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset error
      }
    }
  }, [resetKey]);

  if (!siteKey) return null;

  if (isExt) {
    return (
      <div
        className={`flex w-full max-w-full min-w-0 items-start gap-2.5 overflow-hidden rounded-[9px] px-3 py-2.5 text-[12px] ${
          isDark
            ? 'bg-[#ff9f0a]/12 text-[#ffd60a] ring-1 ring-inset ring-[#ff9f0a]/24'
            : 'bg-[#ff9500]/[0.09] text-[#8f5300] ring-1 ring-inset ring-[#ff9500]/22'
        }`}
      >
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="leading-relaxed break-words">{t.accountExtCaptchaHint}</p>
          {config.authWebUrl && (
            <button
              type="button"
              onClick={() => openExternalAuthWebPage()}
              className="inline-flex items-center gap-1 font-medium underline underline-offset-2 cursor-pointer"
            >
              <span>{t.accountOpenWebAuthBtn}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden space-y-1.5">
      <div
        ref={containerRef}
        className="w-full max-w-full overflow-hidden rounded-[6px] min-h-[65px] [&_iframe]:max-w-full"
      />
      {loadFailed && (
        <p className={`text-[11.5px] break-words ${isDark ? 'text-[#ff6961]' : 'text-[#d70015]'}`}>
          {t.accountCaptchaLoadError}
        </p>
      )}
    </div>
  );
};
