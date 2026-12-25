import { useSyncStore } from '../store/useSyncStore';
import {
  hasLocalSessionHint,
  resolveDisplayAccount,
  type DisplayAccountState,
} from '../services/supabase/accountPreview';

export function useAccountDisplay(): DisplayAccountState {
  const authStatus = useSyncStore((s) => s.authStatus);
  const user = useSyncStore((s) => s.user);
  const accountPreview = useSyncStore((s) => s.accountPreview);

  const hasSessionHint =
    authStatus === 'initializing' && !user && !accountPreview && hasLocalSessionHint();

  return resolveDisplayAccount({
    authStatus,
    user,
    accountPreview,
    hasSessionHint,
  });
}
