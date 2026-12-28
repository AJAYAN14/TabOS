import React from 'react';
import { Plug } from 'lucide-react';
import { getAiPlatformMeta } from '../../../platform/aiPlatformConfig';
import type { AiPlatformId } from '../../../types';
import { AI_PLATFORM_ICON_SRC } from './aiAssistantUtils';

interface ModelPlatformIconProps {
  platform: AiPlatformId;
  className?: string;
}

export const ModelPlatformIcon: React.FC<ModelPlatformIconProps> = ({
  platform,
  className = 'h-3.5 w-3.5',
}) => {
  const src = AI_PLATFORM_ICON_SRC[platform];
  if (!src) {
    return (
      <Plug
        className={`${className} shrink-0`}
        style={{ color: getAiPlatformMeta('custom').accentColor }}
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} shrink-0 rounded-[3px] object-contain select-none`}
    />
  );
};
