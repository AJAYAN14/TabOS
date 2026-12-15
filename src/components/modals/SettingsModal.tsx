import React, { useEffect, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { useAppStore, uid } from '../../store/useAppStore';
import { FONT_COLOR_SWATCHES, WALLPAPER_PRESETS } from '../../data/presets';
import { compressImageFile, saveImageToDB } from '../../platform/storage';
import { useStoredImage } from '../../hooks/useStoredImage';
import { useT } from '../../i18n';
import { FlipClockDisplay } from '../widgets/FlipClockDisplay';

export type SettingsTab = 'general' | 'background' | 'screensaver';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

const DELAY_OPTIONS = [
  { value: 10, labelZh: '10 秒', labelEn: '10 sec' },
  { value: 20, labelZh: '20 秒', labelEn: '20 sec' },
  { value: 30, labelZh: '30 秒', labelEn: '30 sec' },
  { value: 60, labelZh: '1 分钟', labelEn: '1 min' },
  { value: 120, labelZh: '2 分钟', labelEn: '2 min' },
  { value: 300, labelZh: '5 分钟', labelEn: '5 min' },
  { value: 600, labelZh: '10 分钟', labelEn: '10 min' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
}) => {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateScreenSaverSettings = useAppStore((s) => s.updateScreenSaverSettings);
  const exportBackupJSON = useAppStore((s) => s.exportBackupJSON);
  const importBackupJSON = useAppStore((s) => s.importBackupJSON);
  const registerModal = useAppStore((s) => s.registerModal);
  const unregisterModal = useAppStore((s) => s.unregisterModal);

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [now, setNow] = useState(() => new Date());
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const customBgSrc = useStoredImage(
    settings.background.type === 'custom' ? settings.background.src : null
  );
  const currentPreset =
    WALLPAPER_PRESETS.find((p) => p.id === settings.background.src) ?? WALLPAPER_PRESETS[0];
  const activeBgPreviewUrl =
    settings.background.type === 'custom' && customBgSrc ? customBgSrc : currentPreset.src;

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setStatusMsg(null);
    registerModal();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterModal();
    };
  }, [open, initialTab, onClose, registerModal, unregisterModal]);

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      const dataUrl = await compressImageFile(file, 1920, 0.85);
      const id = uid('bg');
      await saveImageToDB(id, dataUrl);
      updateSettings({ background: { type: 'custom', src: id } });
      setStatusMsg({
        type: 'ok',
        text: settings.lang === 'zh-CN' ? '自定义壁纸已应用' : 'Custom wallpaper applied',
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: settings.lang === 'zh-CN' ? '壁纸图片读取失败' : 'Failed to load wallpaper image',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = async () => {
    const json = await exportBackupJSON(true);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const a = document.createElement('a');
    a.href = url;
    a.download = `MYTAB_settings_${dd}-${mm}-${yyyy}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ type: 'ok', text: t.backupSuccess });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    try {
      const text = await file.text();
      const ok = await importBackupJSON(text);
      setStatusMsg(ok ? { type: 'ok', text: t.importSuccess } : { type: 'err', text: t.importError });
    } catch {
      setStatusMsg({ type: 'err', text: t.importError });
    } finally {
      e.target.value = '';
    }
  };

  const live24h = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const raw12 = now.getHours() % 12 || 12;
  const live12h = `${String(raw12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`;
  const liveDigitalPreview = settings.timeFormat === 12 ? live12h : live24h;

  const navItems: { id: SettingsTab; label: string; icon: string }[] = [
    { id: 'general', label: t.general, icon: './static/svg/general.svg' },
    { id: 'background', label: t.background, icon: './static/svg/bg.svg' },
    { id: 'screensaver', label: t.screenSaver, icon: './static/svg/screen-saver.svg' },
  ];

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#303030]/42 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-fade relative flex w-[min(90vmin,94vw)] min-w-[min(680px,94vw)] h-[min(66vmin,86vh)] min-h-[min(460px,86vh)] max-w-[94vw] max-h-[86vh] rounded-[3vmin] bg-[#f9faff] text-[#363636] shadow-[0_24px_64px_rgba(0,0,0,0.3)] overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-xl bg-white/90 text-[#555b70] hover:bg-slate-100 shadow-sm transition cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
        {/* Left Sidebar */}
        <aside className="flex w-[24vmin] min-w-[180px] shrink-0 flex-col justify-between bg-white border-r border-slate-200/70 py-6 px-4">
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#f2f4ff] text-[#6946ff]'
                      : 'text-[#555b70] hover:bg-slate-50'
                  }`}
                >
                  <img
                    src={item.icon}
                    alt=""
                    className="h-4 w-4 shrink-0"
                    style={active ? { filter: 'invert(27%) sepia(93%) saturate(4200%) hue-rotate(246deg) brightness(98%) contrast(103%)' } : { opacity: 0.65 }}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Content */}
        <main className="flex-1 overflow-y-auto pl-8 pr-12 py-7">
          {statusMsg && (
            <div
              className={`mb-5 rounded-xl px-4 py-2.5 text-xs font-medium ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                  : 'bg-rose-50 text-rose-600 border border-rose-200/80'
              }`}
            >
              {statusMsg.text}
            </div>
          )}
          {tab === 'general' && (
            <div className="space-y-6">
              {/* Time Format (live current time) */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.timeFormat}</span>
                </div>
                <select
                  value={settings.timeFormat}
                  onChange={(e) =>
                    updateSettings({ timeFormat: Number(e.target.value) as 12 | 24 })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  <option value={24}>{live24h}</option>
                  <option value={12}>{live12h}</option>
                </select>
              </div>

              {/* Font Color */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/palette.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.fontColor}</span>
                </div>
                <div className="flex items-center gap-2">
                  {FONT_COLOR_SWATCHES.map((color) => {
                    const active = settings.fontColor.toLowerCase() === color.toLowerCase();
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => updateSettings({ fontColor: color })}
                        style={{ backgroundColor: color }}
                        className={`h-5 w-5 rounded-full transition cursor-pointer ${
                          active ? 'ring-2 ring-[#6946ff] ring-offset-2' : 'border border-slate-300/80'
                        }`}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={settings.fontColor}
                    onChange={(e) => updateSettings({ fontColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* Open Website */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/window-alt.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.openLinks}</span>
                </div>
                <select
                  value={settings.openCase}
                  onChange={(e) =>
                    updateSettings({ openCase: e.target.value as 'current' | 'newTab' })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  <option value="current">{t.currentTab}</option>
                  <option value="newTab">{t.newTab}</option>
                </select>
              </div>

              {/* Import Settings */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/download-up.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.importBackup}</span>
                </div>
                <label className="cursor-pointer rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition">
                  <span>{settings.lang === 'zh-CN' ? '选择文件' : 'Select File'}</span>
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleImport}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Export Settings */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/download-01.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.exportBackup}</span>
                </div>
                <button
                  type="button"
                  onClick={handleExport}
                  className="rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition cursor-pointer"
                >
                  {settings.lang === 'zh-CN' ? '导出' : 'Export'}
                </button>
              </div>
            </div>
          )}

          {tab === 'background' && (
            <div className="space-y-6">
              {/* Exact Tabrr BackgroundPage: Blur RangePicker (0..50) at TOP */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/drop.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.wallpaperBlur}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={settings.backgroundBlur}
                    onChange={(e) =>
                      updateSettings({ backgroundBlur: Number(e.target.value) })
                    }
                    className="w-28 accent-[#6946ff] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        backgroundBlur: Math.max(0, settings.backgroundBlur - 1),
                      })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-slate-200 text-[#6946ff] hover:bg-[#f2f4ff] cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-semibold tabular-nums">
                    {settings.backgroundBlur}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        backgroundBlur: Math.min(50, settings.backgroundBlur + 1),
                      })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-slate-200 text-[#6946ff] hover:bg-[#f2f4ff] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Presets Grid + current custom wallpaper indicator */}
              <div className="grid grid-cols-3 gap-3.5">
                {settings.background.type === 'custom' && customBgSrc && (
                  <div className="relative aspect-[16/10] overflow-hidden rounded-2xl ring-2 ring-[#6946ff]">
                    <img
                      src={customBgSrc}
                      alt="Custom"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </div>
                )}
                {WALLPAPER_PRESETS.map((wp) => {
                  const active =
                    settings.background.type === 'preset' &&
                    settings.background.src === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() =>
                        updateSettings({
                          background: { type: 'preset', src: wp.id },
                        })
                      }
                      className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer group"
                    >
                      <img
                        src={wp.src}
                        alt={wp.nameEn}
                        className="h-full w-full object-cover"
                      />
                      {active && (
                        <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Exact Tabrr Upload Image section at BOTTOM (PNG/JPEG) */}
              <div className="flex items-center justify-between border-t border-slate-200/70 pt-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/upload-01.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.uploadWallpaper}</span>
                </div>
                <label className="cursor-pointer rounded-xl bg-[#6946ff] hover:bg-[#5835ec] px-5 py-2 text-xs font-medium text-white transition">
                  <span>{settings.lang === 'zh-CN' ? '选择文件' : 'Select File'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleWallpaperUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'screensaver' && (
            <div className="space-y-6">
              {/* 1. Turn On */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/monitor-02.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.enableScreenSaver}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateScreenSaverSettings({ enabled: !settings.screenSaver.enabled })
                  }
                  className={`relative h-6 w-11 rounded-full transition cursor-pointer ${
                    settings.screenSaver.enabled ? 'bg-[#6946ff]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      settings.screenSaver.enabled ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* 2. Font Color */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/palette.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.fontColor}</span>
                </div>
                <div className="flex items-center gap-2">
                  {FONT_COLOR_SWATCHES.map((color) => {
                    const active =
                      settings.screenSaver.fontColor.toLowerCase() === color.toLowerCase();
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => updateScreenSaverSettings({ fontColor: color })}
                        style={{ backgroundColor: color }}
                        className={`h-5 w-5 rounded-full transition cursor-pointer ${
                          active ? 'ring-2 ring-[#6946ff] ring-offset-2' : 'border border-slate-300/80'
                        }`}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={settings.screenSaver.fontColor}
                    onChange={(e) => updateScreenSaverSettings({ fontColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </div>
              </div>

              {/* 3. Delay */}
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock-stopwatch.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.idleDelay}</span>
                </div>
                <select
                  value={settings.screenSaver.delaySec}
                  onChange={(e) =>
                    updateScreenSaverSettings({ delaySec: Number(e.target.value) })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#363636] outline-none focus:border-[#6946ff]"
                >
                  {DELAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {settings.lang === 'zh-CN' ? opt.labelZh : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4. Theme: Exact Tabrr 2 live visual preview cards (Digital & Flip) */}
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#363636]">
                  <img src="./static/svg/clock.svg" alt="" className="h-4 w-4 opacity-70" />
                  <span>{t.screenSaverStyle}</span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Digital Live Preview Card */}
                  <button
                    type="button"
                    onClick={() => updateScreenSaverSettings({ style: 'digital' })}
                    className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer"
                  >
                    <div
                      className="h-full w-full bg-cover bg-center flex flex-col items-center justify-center"
                      style={{
                        backgroundImage: `url("${activeBgPreviewUrl}")`,
                        color: settings.screenSaver.fontColor,
                      }}
                    >
                      <span
                        className="text-[3.4vmin] font-thin leading-none"
                        style={{ fontFamily: '"Barlow", sans-serif' }}
                      >
                        {liveDigitalPreview}
                      </span>
                    </div>
                    {settings.screenSaver.style === 'digital' && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>

                  {/* Flip Live Preview Card */}
                  <button
                    type="button"
                    onClick={() => updateScreenSaverSettings({ style: 'flip' })}
                    className="relative aspect-[16/10] overflow-hidden rounded-2xl cursor-pointer bg-black"
                  >
                    <div className="h-full w-full scale-[0.55] flex items-center justify-center">
                      <FlipClockDisplay
                        now={now}
                        timeFormat={settings.timeFormat}
                        textColor={settings.screenSaver.fontColor}
                        compact
                      />
                    </div>
                    {settings.screenSaver.style === 'flip' && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#6946ff] text-white shadow">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
