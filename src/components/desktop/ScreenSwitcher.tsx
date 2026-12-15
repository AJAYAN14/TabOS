import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useGridMetrics } from '../../hooks/useGridMetrics';

export const ScreenSwitcher: React.FC = () => {
  const screens = useAppStore((s) => s.screens);
  const activeScreenId = useAppStore((s) => s.activeScreenId);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const { dockItemSize } = useGridMetrics();

  if (screens.length <= 1) return null;

  return (
    <div
      className="fixed left-1/2 z-20 -translate-x-1/2 flex items-center gap-[1.2vmin]"
      style={{ bottom: `calc(7.4vmin + ${dockItemSize}px)` }}
    >
      {screens.map((sc) => {
        const isActive = sc.id === activeScreenId;
        return (
          <button
            key={sc.id}
            type="button"
            aria-label={sc.name}
            onClick={() => setActiveScreen(sc.id)}
            className={`rounded-full border-0 p-0 cursor-pointer transition-transform duration-200 ${
              isActive
                ? 'h-[0.9vmin] w-[0.9vmin] min-h-[7px] min-w-[7px] bg-white scale-[1.2] opacity-100'
                : 'h-[0.9vmin] w-[0.9vmin] min-h-[7px] min-w-[7px] bg-white/65 opacity-70 hover:opacity-100'
            }`}
          />
        );
      })}
    </div>
  );
};
