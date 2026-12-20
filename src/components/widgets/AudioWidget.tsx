import React, { useEffect, useState } from 'react';
import { CloudRain, Coffee, Flame, Pause, Play, Radio, Trees, Volume2 } from 'lucide-react';
import type { AudioWidgetData, NoiseSoundId } from '../../types';
import { useT } from '../../i18n';
import { useSystemDark } from '../../hooks/useSystemDark';
import { noiseAudioEngine } from '../../engine/noiseAudio';
import {
  getMacWidgetSurfaceStyle,
  MAC_SYSTEM_FONT,
  MAC_WIDGET_RADIUS_CLASS,
  resolveMacSurface,
} from './widgetTheme';

interface AudioWidgetProps {
  data: AudioWidgetData;
  widthCells?: number;
  heightCells?: number;
  preview?: boolean;
  onUpdate?: (patch: Partial<AudioWidgetData>) => void;
  onOpenModal?: () => void;
}

const SOUND_COLORS: Record<NoiseSoundId, string> = {
  rain: '#0a84ff',
  forest: '#30d158',
  cafe: '#ff9f0a',
  fireplace: '#ff453a',
  white: '#5e5ce6',
};

export const AudioWidget: React.FC<AudioWidgetProps> = ({
  data,
  widthCells = 1,
  heightCells = 1,
  preview = false,
  onUpdate,
  onOpenModal,
}) => {
  const t = useT();
  const systemDark = useSystemDark();
  const [engineState, setEngineState] = useState(() => noiseAudioEngine.getState());

  useEffect(() => {
    if (preview) return;
    return noiseAudioEngine.subscribe(setEngineState);
  }, [preview]);

  const surface = resolveMacSurface(data.appearance, systemDark, true);
  const isDark = surface === 'dark' || surface === 'glass';
  const is1x1 = widthCells === 1 && heightCells === 1;
  const is2x2 = widthCells >= 2 && heightCells >= 2;

  const sounds: Array<{ id: NoiseSoundId; label: string; icon: React.ReactNode }> = [
    { id: 'rain', label: t.audioSoundRain, icon: <CloudRain className="h-[1.8vmin] w-[1.8vmin]" /> },
    { id: 'forest', label: t.audioSoundForest, icon: <Trees className="h-[1.8vmin] w-[1.8vmin]" /> },
    { id: 'cafe', label: t.audioSoundCafe, icon: <Coffee className="h-[1.8vmin] w-[1.8vmin]" /> },
    { id: 'fireplace', label: t.audioSoundFireplace, icon: <Flame className="h-[1.8vmin] w-[1.8vmin]" /> },
    { id: 'white', label: t.audioSoundWhite, icon: <Radio className="h-[1.8vmin] w-[1.8vmin]" /> },
  ];

  const activeId = data.soundId || 'rain';
  const currentSound = sounds.find((s) => s.id === activeId) ?? sounds[0];
  const isPlayingCurrent = !preview && engineState.playingId === currentSound.id;
  const accent = SOUND_COLORS[currentSound.id];
  const volume = data.volume ?? engineState.volume;

  const handleTogglePlay = (e: React.MouseEvent, targetId: NoiseSoundId = currentSound.id) => {
    e.stopPropagation();
    if (preview) return;
    onUpdate?.({ soundId: targetId });
    void noiseAudioEngine.toggle(targetId, volume);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    onUpdate?.({ volume: nextVol });
    noiseAudioEngine.setVolume(nextVol);
  };

  const surfaceStyle: React.CSSProperties = {
    ...getMacWidgetSurfaceStyle(surface),
    fontFamily: MAC_SYSTEM_FONT,
  };

  if (is1x1) {
    return (
      <div
        onClick={(e) => handleTogglePlay(e, currentSound.id)}
        onDoubleClick={onOpenModal}
        style={surfaceStyle}
        className={`flex h-full w-full flex-col justify-between p-[1.7vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
          isDark ? 'text-white' : 'text-[#1d1d1f]'
        }`}
      >
        <div className="flex items-center justify-between">
          <div
            className="flex h-[3.6vmin] w-[3.6vmin] items-center justify-center rounded-full text-white shadow-sm"
            style={{ backgroundColor: accent }}
          >
            {currentSound.icon}
          </div>
          <span
            className="flex h-[2.8vmin] w-[2.8vmin] items-center justify-center rounded-full"
            style={{
              backgroundColor: isPlayingCurrent ? accent : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
              color: isPlayingCurrent ? '#ffffff' : undefined,
            }}
          >
            {isPlayingCurrent ? (
              <Pause className="h-[1.3vmin] w-[1.3vmin]" />
            ) : (
              <Play className="h-[1.3vmin] w-[1.3vmin] translate-x-[0.5px]" />
            )}
          </span>
        </div>

        <div>
          <div className="truncate text-[1.45vmin] font-semibold leading-tight">
            {currentSound.label}
          </div>
          <div className={`mt-[0.2vmin] text-[1.1vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
            {isPlayingCurrent ? t.audioPlaying : t.audioPaused}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onOpenModal}
      style={surfaceStyle}
      className={`flex h-full w-full flex-col justify-between p-[1.8vmin] cursor-pointer select-none overflow-hidden ${MAC_WIDGET_RADIUS_CLASS} ${
        isDark ? 'text-white' : 'text-[#1d1d1f]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-[1vmin]">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => handleTogglePlay(e, currentSound.id)}
            style={{ backgroundColor: accent }}
            className="flex h-[4.2vmin] w-[4.2vmin] shrink-0 items-center justify-center rounded-full text-white shadow-sm hover:scale-105 transition cursor-pointer"
            aria-label={isPlayingCurrent ? t.countdownPause : t.countdownStart}
          >
            {isPlayingCurrent ? (
              <Pause className="h-[1.8vmin] w-[1.8vmin]" />
            ) : (
              <Play className="h-[1.8vmin] w-[1.8vmin] translate-x-[1px]" />
            )}
          </button>
          <div className="min-w-0">
            <div className="truncate text-[1.55vmin] font-semibold leading-tight">
              {currentSound.label}
            </div>
            <div className={`text-[1.15vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`}>
              {isPlayingCurrent ? t.audioPlaying : t.audioWidget}
            </div>
          </div>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-[0.6vmin]"
        >
          <Volume2 className={`h-[1.4vmin] w-[1.4vmin] ${isDark ? 'text-white/55' : 'text-[#8e8e93]'}`} />
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={volume}
            onChange={handleVolumeChange}
            className="w-[7vmin] accent-[#007aff] cursor-pointer"
            aria-label={t.audioVolume}
          />
        </div>
      </div>

      <div className={`grid gap-[0.7vmin] ${is2x2 ? 'grid-cols-2 pt-[1vmin]' : 'grid-cols-5 pt-[0.6vmin]'}`}>
        {sounds.map((s) => {
          const active = s.id === currentSound.id;
          const playing = !preview && engineState.playingId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => handleTogglePlay(e, s.id)}
              style={
                active
                  ? {
                      backgroundColor: SOUND_COLORS[s.id],
                      color: '#ffffff',
                    }
                  : undefined
              }
              className={`flex items-center justify-center gap-[0.55vmin] rounded-[1.1vmin] px-[0.7vmin] py-[0.8vmin] text-[1.15vmin] font-medium transition cursor-pointer ${
                active
                  ? 'shadow-xs'
                  : isDark
                  ? 'bg-white/8 text-white/80 hover:bg-white/14'
                  : 'bg-black/5 text-[#1d1d1f]/80 hover:bg-black/9'
              }`}
            >
              {s.icon}
              {is2x2 && <span className="truncate">{s.label}</span>}
              {playing && !is2x2 && <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
