import { loadAuxData, saveAuxData } from '../../../platform/storage';
import { normalizeAiPetCallName } from '../../../store/slices/persistence';
import type { LocaleMessages } from '../../../i18n';
import { formatTemplate } from './petTypesAndUtils';

export const PET_IDENTITY_STORAGE_KEY = 'tabos_ai_pet_identity_v1';
export const NAME_SPEAK_COOLDOWN_MS = 8 * 60 * 1000;
export const NAME_HIGH_PRIORITY_COOLDOWN_MS = 4 * 60 * 1000;
export const REUNION_GAP_MS = 12 * 60 * 60 * 1000;

export interface PetIdentityMemory {
  lastGreetedDate: string;
  lastNameSpokenAt: number;
  lastKnownPetName: string;
  lastKnownUserCallName: string;
}

export type PetCallScene =
  | 'greet'
  | 'reunion'
  | 'celebrate'
  | 'comfort'
  | 'lateNight'
  | 'festival'
  | 'pokeDizzy'
  | 'fed'
  | 'play'
  | 'down'
  | 'grumpy'
  | 'selfAction'
  | 'normal';

export type PetIdentityChangeKind =
  | 'none'
  | 'pet-named'
  | 'pet-renamed'
  | 'pet-cleared'
  | 'user-named'
  | 'user-renamed'
  | 'user-cleared'
  | 'both-cleared';

export interface PetIdentityChange {
  kind: PetIdentityChangeKind;
  petName: string;
  userCallName: string;
}

export function createDefaultPetIdentityMemory(): PetIdentityMemory {
  return {
    lastGreetedDate: '',
    lastNameSpokenAt: 0,
    lastKnownPetName: '',
    lastKnownUserCallName: '',
  };
}

export function normalizePetIdentityMemory(raw: unknown): PetIdentityMemory {
  const fallback = createDefaultPetIdentityMemory();
  if (!raw || typeof raw !== 'object') return fallback;
  const candidate = raw as Partial<Record<keyof PetIdentityMemory, unknown>>;
  return {
    lastGreetedDate:
      typeof candidate.lastGreetedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.lastGreetedDate)
        ? candidate.lastGreetedDate
        : fallback.lastGreetedDate,
    lastNameSpokenAt:
      typeof candidate.lastNameSpokenAt === 'number' &&
      Number.isFinite(candidate.lastNameSpokenAt) &&
      candidate.lastNameSpokenAt > 0
        ? candidate.lastNameSpokenAt
        : fallback.lastNameSpokenAt,
    lastKnownPetName: normalizeAiPetCallName(candidate.lastKnownPetName),
    lastKnownUserCallName: normalizeAiPetCallName(candidate.lastKnownUserCallName),
  };
}

export async function loadPetIdentityMemory(): Promise<PetIdentityMemory> {
  const raw = await loadAuxData<unknown>(PET_IDENTITY_STORAGE_KEY);
  return normalizePetIdentityMemory(raw);
}

export async function savePetIdentityMemory(memory: PetIdentityMemory): Promise<void> {
  await saveAuxData(PET_IDENTITY_STORAGE_KEY, memory);
}

export function detectIdentityChange(params: {
  prevPetName: string;
  prevUserCallName: string;
  nextPetName: string;
  nextUserCallName: string;
}): PetIdentityChange {
  const prevPet = normalizeAiPetCallName(params.prevPetName);
  const prevUser = normalizeAiPetCallName(params.prevUserCallName);
  const nextPet = normalizeAiPetCallName(params.nextPetName);
  const nextUser = normalizeAiPetCallName(params.nextUserCallName);

  const petChanged = prevPet !== nextPet;
  const userChanged = prevUser !== nextUser;

  if (!petChanged && !userChanged) {
    return { kind: 'none', petName: nextPet, userCallName: nextUser };
  }
  if (petChanged && userChanged && !nextPet && !nextUser) {
    return { kind: 'both-cleared', petName: '', userCallName: '' };
  }
  if (petChanged) {
    if (!prevPet && nextPet) return { kind: 'pet-named', petName: nextPet, userCallName: nextUser };
    if (prevPet && nextPet) return { kind: 'pet-renamed', petName: nextPet, userCallName: nextUser };
    return { kind: 'pet-cleared', petName: '', userCallName: nextUser };
  }
  if (!prevUser && nextUser) return { kind: 'user-named', petName: nextPet, userCallName: nextUser };
  if (prevUser && nextUser) return { kind: 'user-renamed', petName: nextPet, userCallName: nextUser };
  return { kind: 'user-cleared', petName: nextPet, userCallName: '' };
}

export function buildIdentityReactionLine(
  change: PetIdentityChange,
  t: LocaleMessages
): string {
  switch (change.kind) {
    case 'pet-named':
      return formatTemplate(t.aiPetNamedLine, { petName: change.petName });
    case 'pet-renamed':
      return formatTemplate(t.aiPetRenamedLine, { petName: change.petName });
    case 'pet-cleared':
      return t.aiPetNameClearedLine;
    case 'user-named':
      return formatTemplate(t.aiPetUserNamedLine, { userName: change.userCallName });
    case 'user-renamed':
      return formatTemplate(t.aiPetUserRenamedLine, { userName: change.userCallName });
    case 'user-cleared':
      return t.aiPetUserNameClearedLine;
    case 'both-cleared':
      return t.aiPetNamesClearedLine;
    case 'none':
      return '';
  }
}

export function shouldInjectUserCallName(params: {
  scene: PetCallScene;
  userCallName: string;
  lastNameSpokenAt: number;
  nowMs: number;
  bypassCooldown?: boolean;
  random?: () => number;
}): boolean {
  const { scene, userCallName, lastNameSpokenAt, nowMs, bypassCooldown, random = Math.random } = params;
  if (!userCallName) return false;
  if (scene === 'normal' || scene === 'selfAction') return false;
  if (bypassCooldown || scene === 'greet' || scene === 'reunion') return true;

  const elapsed = Math.max(0, nowMs - lastNameSpokenAt);
  if (
    scene === 'celebrate' ||
    scene === 'comfort' ||
    scene === 'lateNight' ||
    scene === 'festival' ||
    scene === 'down' ||
    scene === 'grumpy'
  ) {
    return lastNameSpokenAt === 0 || elapsed >= NAME_HIGH_PRIORITY_COOLDOWN_MS;
  }

  if (lastNameSpokenAt > 0 && elapsed < NAME_SPEAK_COOLDOWN_MS) {
    return false;
  }
  return random() < 0.55;
}

const ZH_GREETING_PREFIX_RE =
  /^(早安呀|早安早安|早安|早上好呀|早上好|中午好呀|中午好|下午好呀|下午好|傍晚好呀|傍晚好|晚上好呀|晚上好|周末愉快呀|周五快乐|新年好)([！!，,。~～]*)/;
const ZH_INTERJECTION_PREFIX_RE =
  /^(哼|哇|呜呜|呜哇|嘿嘿|唔|哎呀|好耶)([！!…，,。~～]+)/;
const EN_GREETING_PREFIX_RE =
  /^(Good morning|Morning|Happy Friday|Happy weekend|Good evening|Good afternoon|Yay|Whoa|Aww|Hehe|Hmph)([!,.~]*)/i;

const ZH_SELF_ACTION_PREFIX_RE = /^我(?=(先|悄悄|偷偷|自己|在这儿|来当|替你|滚过来|躲在|扒在|缩成|转身|把))/;

export function applyPetSelfName(params: {
  text: string;
  petName: string;
  isEn: boolean;
  scene: PetCallScene;
  random?: () => number;
}): string {
  const { text, petName, isEn, scene, random = Math.random } = params;
  if (!text || !petName || text.includes(petName)) return text;

  let next = text;
  if (isEn) {
    next = next
      .replace(/\byour official desktop mascot\b/gi, petName)
      .replace(/\byour desktop mascot\b/gi, petName)
      .replace(/\bround little me\b/gi, petName)
      .replace(/\bbouncy little me\b/gi, petName)
      .replace(/\blittle me\b/gi, petName);
    if (next === text && scene === 'selfAction' && random() < 0.4) {
      next = next
        .replace(/^I am\b/, `${petName} is`)
        .replace(/^I'm\b/, `${petName} is`)
        .replace(/^I will\b/, `${petName} will`)
        .replace(/^I just\b/, `${petName} just`);
    }
    return next;
  }

  next = next
    .replace(/这颗圆滚滚的小球/g, petName)
    .replace(/圆滚滚的我/g, petName)
    .replace(/你桌面的专属小吉祥物/g, petName)
    .replace(/这颗球/g, petName)
    .replace(/球球/g, petName);

  if (next === text && (scene === 'selfAction' || scene === 'normal') && random() < 0.35) {
    next = next.replace(ZH_SELF_ACTION_PREFIX_RE, petName);
  }
  return next;
}

export function injectUserCallName(params: {
  text: string;
  userCallName: string;
  isEn: boolean;
  scene: PetCallScene;
}): string {
  const { text, userCallName, isEn, scene } = params;
  if (!text || !userCallName || text.includes(userCallName)) return text;

  const maxLen = isEn ? 78 : 38;
  if (Array.from(text).length > maxLen) return text;

  if (isEn) {
    const greetMatch = text.match(EN_GREETING_PREFIX_RE);
    if (greetMatch) {
      const [full, head, punct] = greetMatch;
      return `${head}, ${userCallName}${punct}${text.slice(full.length)}`;
    }
    if (scene === 'celebrate' || scene === 'reunion') {
      return `${userCallName}! ${text}`;
    }
    return `${userCallName}, ${text}`;
  }

  const greetMatch = text.match(ZH_GREETING_PREFIX_RE);
  if (greetMatch) {
    const [full, head, punct] = greetMatch;
    return `${head}，${userCallName}${punct || '！'}${text.slice(full.length)}`;
  }

  const interjectionMatch = text.match(ZH_INTERJECTION_PREFIX_RE);
  if (interjectionMatch) {
    const [full, head, punct] = interjectionMatch;
    const rest = text.slice(full.length);
    if (rest) {
      return `${head}${punct}${userCallName}，${rest}`;
    }
  }

  if (scene === 'celebrate' || scene === 'reunion') {
    return `${userCallName}！${text}`;
  }
  return `${userCallName}，${text}`;
}

export function personalizePetLine(params: {
  text: string;
  petName: string;
  userCallName: string;
  isEn: boolean;
  scene: PetCallScene;
  lastNameSpokenAt: number;
  nowMs: number;
  bypassCooldown?: boolean;
  random?: () => number;
}): { text: string; spokeUserName: boolean } {
  const {
    text,
    petName,
    userCallName,
    isEn,
    scene,
    lastNameSpokenAt,
    nowMs,
    bypassCooldown,
    random,
  } = params;

  const selfNamed = applyPetSelfName({
    text,
    petName,
    isEn,
    scene,
    random,
  });

  const canCallUser = shouldInjectUserCallName({
    scene,
    userCallName,
    lastNameSpokenAt,
    nowMs,
    bypassCooldown,
    random,
  });

  if (!canCallUser) {
    return { text: selfNamed, spokeUserName: false };
  }

  const finalText = injectUserCallName({
    text: selfNamed,
    userCallName,
    isEn,
    scene,
  });
  return {
    text: finalText,
    spokeUserName: finalText !== selfNamed && finalText.includes(userCallName),
  };
}

export function buildAssistantWelcomeTitle(params: {
  petName: string;
  userCallName: string;
  t: LocaleMessages;
}): string {
  const petName = normalizeAiPetCallName(params.petName);
  const userName = normalizeAiPetCallName(params.userCallName);
  if (petName && userName) {
    return formatTemplate(params.t.aiAssistantWelcomeBoth, { petName, userName });
  }
  if (userName) {
    return formatTemplate(params.t.aiAssistantWelcomeUserOnly, { userName });
  }
  if (petName) {
    return formatTemplate(params.t.aiAssistantWelcomePetOnly, { petName });
  }
  return params.t.aiAssistantTitle;
}
