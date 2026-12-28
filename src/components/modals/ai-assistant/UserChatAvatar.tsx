import React, { useState } from 'react';
import { User } from 'lucide-react';
import {
  getAccountAvatarInitialStyle,
  type DisplayAccountState,
} from '../../../services/supabase/accountPreview';
import { AccountAvatar, AccountAvatarSkeleton } from '../../ui/AccountAvatar';
import { MAC_ROUNDED_FONT } from '../../widgets/widgetTheme';
import {
  DEFAULT_GUEST_AVATAR_URL,
  USER_CHAT_AVATAR_BASE_CLASS,
} from './aiAssistantUtils';

interface UserChatAvatarProps {
  display: DisplayAccountState;
  fallbackLabel: string;
  isDark: boolean;
}

export const UserChatAvatar: React.FC<UserChatAvatarProps> = React.memo(
  ({ display, fallbackLabel, isDark }) => {
    const [presetLoadFailed, setPresetLoadFailed] = useState(false);

    const ringClass = isDark ? 'ring-1 ring-inset ring-white/[0.14]' : 'ring-1 ring-inset ring-black/[0.08]';

    if (display.mode === 'account') {
      return (
        <div
          aria-label={display.displayName || fallbackLabel}
          className={`${USER_CHAT_AVATAR_BASE_CLASS} relative overflow-hidden ${ringClass}`}
        >
          <AccountAvatar
            src={display.avatarUrl}
            alt={display.displayName || fallbackLabel}
            isDark={isDark}
            fallback={
              <div
                style={{
                  ...getAccountAvatarInitialStyle(
                    display.userId || display.initial,
                    isDark
                  ),
                  fontFamily: MAC_ROUNDED_FONT,
                }}
                className="flex h-full w-full items-center justify-center text-[18px] font-medium"
              >
                {display.initial}
              </div>
            }
          />
        </div>
      );
    }

    if (display.mode === 'pending') {
      return (
        <div
          aria-hidden="true"
          className={`${USER_CHAT_AVATAR_BASE_CLASS} overflow-hidden ${ringClass}`}
        >
          <AccountAvatarSkeleton isDark={isDark} />
        </div>
      );
    }

    if (!presetLoadFailed) {
      return (
        <img
          src={DEFAULT_GUEST_AVATAR_URL}
          alt={fallbackLabel}
          draggable={false}
          onError={() => setPresetLoadFailed(true)}
          className={`${USER_CHAT_AVATAR_BASE_CLASS} object-cover ${ringClass}`}
        />
      );
    }

    return (
      <div
        aria-label={fallbackLabel}
        className={`${USER_CHAT_AVATAR_BASE_CLASS} flex items-center justify-center ${
          isDark ? 'bg-white/[0.14] text-white/80' : 'bg-black/[0.10] text-[#48484a]'
        }`}
      >
        <User className="h-[21px] w-[21px]" strokeWidth={2.1} />
      </div>
    );
  }
);
UserChatAvatar.displayName = 'UserChatAvatar';
