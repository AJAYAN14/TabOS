import type {
  CalendarEvent,
  HabitItem,
  MailSettings,
  NoteItem,
  Screen,
  StackChildWidgetData,
  TodoItem,
  WidgetStackData,
  WidgetType,
} from '../types';
import { getWidgetSupportedSizes } from '../components/widgets/widgetTheme';
import { getTimeBucket, type SmartRotateTimeBucket } from './smartRotate';

export interface SmartStackRecommendationInput {
  screens: readonly Screen[];
  activeScreenId: string;
  todos: readonly TodoItem[];
  habits: readonly HabitItem[];
  notes: readonly NoteItem[];
  calendarEvents?: readonly CalendarEvent[];
  mailSettings?: MailSettings;
  now?: Date;
  maxItems?: number;
}

type CandidateRole = 'time' | 'environment' | 'productivity' | 'utility';

interface CandidateSpec {
  type: Exclude<WidgetType, 'bookmark' | 'folder' | 'stack'>;
  role: CandidateRole;
  baseScore: number;
  build: () => StackChildWidgetData;
}

const DEFAULT_RECOMMENDED_STACK_SIZE = 3;

const CANDIDATE_SPECS: readonly CandidateSpec[] = [
  {
    type: 'weather',
    role: 'environment',
    baseScore: 28,
    build: () => ({ type: 'weather', locationMode: 'auto' }),
  },
  {
    type: 'calendar',
    role: 'time',
    baseScore: 27,
    build: () => ({ type: 'calendar', weekStartsOn: 1 }),
  },
  {
    type: 'todo',
    role: 'productivity',
    baseScore: 26,
    build: () => ({ type: 'todo', filterMode: 'smart', smartView: 'today' }),
  },
  {
    type: 'habits',
    role: 'productivity',
    baseScore: 22,
    build: () => ({ type: 'habits' }),
  },
  {
    type: 'notepad',
    role: 'productivity',
    baseScore: 21,
    build: () => ({ type: 'notepad', viewType: 'open' }),
  },
  {
    type: 'clock',
    role: 'time',
    baseScore: 20,
    build: () => ({ type: 'clock', viewType: 'digital' }),
  },
  {
    type: 'mail',
    role: 'productivity',
    baseScore: 18,
    build: () => ({ type: 'mail', provider: 'all', filter: 'all' }),
  },
  {
    type: 'countdown',
    role: 'time',
    baseScore: 16,
    build: () => ({ type: 'countdown', mode: 'date', title: '', accentColor: '#ff9500' }),
  },
  {
    type: 'screen-time',
    role: 'utility',
    baseScore: 17,
    build: () => ({ type: 'screen-time' }),
  },
  {
    type: 'system-monitor',
    role: 'utility',
    baseScore: 14,
    build: () => ({ type: 'system-monitor' }),
  },
  {
    type: 'calculator',
    role: 'utility',
    baseScore: 15,
    build: () => ({ type: 'calculator', mode: 'calc' }),
  },
  {
    type: 'history',
    role: 'environment',
    baseScore: 13,
    build: () => ({ type: 'history', sortBy: 'frequent' }),
  },
  {
    type: 'translate',
    role: 'utility',
    baseScore: 12,
    build: () => ({ type: 'translate' }),
  },
  {
    type: 'ai',
    role: 'utility',
    baseScore: 14,
    build: () => ({ type: 'ai' }),
  },
];

const TIME_BUCKET_BONUS: Record<SmartRotateTimeBucket, Partial<Record<WidgetType, number>>> = {
  morning: { weather: 14, calendar: 12, todo: 10, habits: 9 },
  day: { todo: 14, calendar: 11, mail: 10, notepad: 8, calculator: 6 },
  evening: { habits: 14, 'screen-time': 11, countdown: 7, notepad: 6 },
  night: { clock: 14, weather: 10, notepad: 9, habits: 7 },
};

const SAME_SCREEN_PENALTY = -24;
const OTHER_SCREEN_PENALTY = -9;
const INSIDE_STACK_PENALTY = -7;
const MISSING_EVERYWHERE_BONUS = 10;
const SAME_ROLE_PENALTY = -16;

function supportsSize(type: WidgetType, w: number, h: number): boolean {
  return getWidgetSupportedSizes(type).some((s) => s.w === w && s.h === h);
}

function collectDesktopPresence(screens: readonly Screen[], activeScreenId: string) {
  const onActiveScreen = new Set<WidgetType>();
  const onOtherScreens = new Set<WidgetType>();
  const insideStacks = new Set<WidgetType>();

  for (const screen of screens) {
    const isActive = screen.id === activeScreenId;
    for (const item of screen.layout) {
      if (item.data.type === 'bookmark' || item.data.type === 'folder') continue;
      if (item.data.type === 'stack') {
        for (const child of item.data.items ?? []) {
          insideStacks.add(child.type);
        }
        continue;
      }
      if (isActive) {
        onActiveScreen.add(item.data.type);
      } else {
        onOtherScreens.add(item.data.type);
      }
    }
  }

  return { onActiveScreen, onOtherScreens, insideStacks };
}

function computeDataSignalBonus(type: WidgetType, input: SmartStackRecommendationInput): number {
  switch (type) {
    case 'todo': {
      const openCount = input.todos.filter((item) => !item.dateCompleted).length;
      if (openCount <= 0) return 0;
      return Math.min(22, 8 + openCount * 2);
    }
    case 'habits': {
      if (input.habits.length <= 0) return 0;
      return Math.min(18, 8 + input.habits.length * 2);
    }
    case 'notepad': {
      if (input.notes.length <= 0) return 0;
      return Math.min(16, 6 + input.notes.length * 2);
    }
    case 'calendar': {
      const eventCount = input.calendarEvents?.length ?? 0;
      if (eventCount <= 0) return 0;
      return Math.min(16, 6 + eventCount * 2);
    }
    case 'mail': {
      const gmailReady = Boolean(input.mailSettings?.gmail?.accountEmail || input.mailSettings?.gmail?.clientId);
      const outlookReady = Boolean(
        input.mailSettings?.outlook?.accountEmail || input.mailSettings?.outlook?.clientId
      );
      return gmailReady || outlookReady ? 14 : 0;
    }
    default:
      return 0;
  }
}

function scoreCandidate(
  spec: CandidateSpec,
  bucket: SmartRotateTimeBucket,
  presence: ReturnType<typeof collectDesktopPresence>,
  input: SmartStackRecommendationInput
): number {
  let score = spec.baseScore;
  score += TIME_BUCKET_BONUS[bucket][spec.type] ?? 0;
  score += computeDataSignalBonus(spec.type, input);

  const onActive = presence.onActiveScreen.has(spec.type);
  const onOther = presence.onOtherScreens.has(spec.type);
  const inStack = presence.insideStacks.has(spec.type);

  if (onActive) {
    score += SAME_SCREEN_PENALTY;
  } else if (onOther) {
    score += OTHER_SCREEN_PENALTY;
  }

  if (inStack) {
    score += INSIDE_STACK_PENALTY;
  }

  if (!onActive && !onOther && !inStack) {
    score += MISSING_EVERYWHERE_BONUS;
  }

  return score;
}

/**
 * 基于目标尺寸、桌面去重、本地数据活跃度、当前时段与角色互补性生成智能叠放默认配置。
 */
export function buildSmartRecommendedStack(
  w: number,
  h: number,
  input: SmartStackRecommendationInput,
  fallbackItems: readonly StackChildWidgetData[] = []
): WidgetStackData {
  const targetCount = Math.max(1, input.maxItems ?? DEFAULT_RECOMMENDED_STACK_SIZE);
  const now = input.now ?? new Date();
  const bucket = getTimeBucket(now);
  const presence = collectDesktopPresence(input.screens, input.activeScreenId);

  const pool = CANDIDATE_SPECS.filter((spec) => supportsSize(spec.type, w, h)).map((spec) => ({
    spec,
    score: scoreCandidate(spec, bucket, presence, input),
  }));

  const selected: CandidateSpec[] = [];
  const usedRoles = new Map<CandidateRole, number>();

  while (selected.length < targetCount && pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < pool.length; i += 1) {
      const entry = pool[i];
      const roleCount = usedRoles.get(entry.spec.role) ?? 0;
      const adjusted = entry.score + roleCount * SAME_ROLE_PENALTY;
      if (adjusted > bestScore) {
        bestScore = adjusted;
        bestIdx = i;
      }
    }

    const [picked] = pool.splice(bestIdx, 1);
    if (!picked) break;
    selected.push(picked.spec);
    usedRoles.set(picked.spec.role, (usedRoles.get(picked.spec.role) ?? 0) + 1);
  }

  const items: StackChildWidgetData[] = selected.map((spec) => spec.build());

  if (items.length < targetCount && fallbackItems.length > 0) {
    const existingTypes = new Set(items.map((it) => it.type));
    for (const fb of fallbackItems) {
      if (items.length >= targetCount) break;
      if (!existingTypes.has(fb.type) && supportsSize(fb.type, w, h)) {
        items.push({ ...fb });
        existingTypes.add(fb.type);
      }
    }
  }

  return {
    type: 'stack',
    activeIndex: 0,
    autoRotate: true,
    items,
  };
}
