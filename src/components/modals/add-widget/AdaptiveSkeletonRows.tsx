import React from 'react';

export const AdaptiveSkeletonRows: React.FC<{ isDark: boolean }> = ({
  isDark,
}) => (
  <div className="space-y-2 py-2">
    {[0, 1, 2, 3, 4].map((idx) => (
      <div
        key={idx}
        className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 animate-pulse ${
          isDark
            ? 'border-white/[0.08] bg-white/[0.05]'
            : 'border-black/[0.06] bg-white/75'
        }`}
      >
        <div
          className={`h-8 w-8 rounded-lg shrink-0 ${
            isDark ? 'bg-white/[0.12]' : 'bg-black/[0.08]'
          }`}
        />
        <div className="flex-1 space-y-1.5">
          <div
            className={`h-3.5 w-2/5 rounded ${
              isDark ? 'bg-white/[0.14]' : 'bg-black/[0.09]'
            }`}
          />
          <div
            className={`h-2.5 w-1/4 rounded ${
              isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
            }`}
          />
        </div>
        <div
          className={`h-7 w-16 rounded-lg shrink-0 ${
            isDark ? 'bg-white/[0.08]' : 'bg-black/[0.05]'
          }`}
        />
      </div>
    ))}
  </div>
);
