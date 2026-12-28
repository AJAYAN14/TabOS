import type { LocaleMessages } from '../../../i18n';
import type {
  CalendarEvent,
  CalendarGroup,
  HabitItem,
  TodoItem,
  WeatherSnapshot,
} from '../../../types';
import type { PetCallScene } from './petIdentity';
import {
  resolveInitialPos,
  type PetBehaviorMode,
  type PetDanmakuInlineAction,
  type RestGlanceStep,
  type RestMoodStage,
} from './petTypesAndUtils';

export type PetCelebrationKind = 'todo' | 'allTodos' | 'habit' | 'allHabits';

export interface PetMotionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  mode: PetBehaviorMode;
  modeStart: number;
  modeUntil: number;
  moveDuration: number;
  arcAmp: number;
  hopCount: number;
  hopHeight: number;
  lastHopIndex: number;
  orbitCenterX: number;
  orbitCenterY: number;
  orbitRx: number;
  orbitRy: number;
  orbitDir: number;
  orbitTurns: number;
  peekSide: 'left' | 'right' | null;
  restMood: RestMoodStage;
  restGlances: RestGlanceStep[];
  morphPlayUntil: number;
  sleepAnnounced: boolean;
  pendingPersistAfterSlide: boolean;
  isSlingshotFlight: boolean;
  pendingDizzyAfterSlide: boolean;
  bobPhase: number;
  tiltDeg: number;
  scaleX: number;
  scaleY: number;
  vScaleX: number;
  vScaleY: number;
  lastAlignCheck: number;
}

export interface PetPointerState {
  x: number;
  y: number;
  lastMoveAt: number;
  lastStartleAt: number;
  lastApproachAt: number;
  active: boolean;
}

export interface PetDragSession {
  pointerId: number;
  button: number;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  lastClientX: number;
  lastClientY: number;
  lastTime: number;
  vx: number;
  vy: number;
  moved: boolean;
  longPressed: boolean;
  chargeTriggered: boolean;
  slingshotCharging: boolean;
  chargeTimer: number | null;
  longPressTimer: number | null;
}

export interface PetProgressSnapshot {
  ready: boolean;
  completedTodos: number;
  pendingTopTodos: number;
  completedHabitsToday: number;
  pendingHabitsToday: number;
}

export interface PetPokeStreak {
  count: number;
  lastAt: number;
}

export interface PetIdentitySnapshot {
  petName: string;
  userCallName: string;
}

export interface PetDynamicMessageInput {
  todos: TodoItem[];
  habits: HabitItem[];
  calendars: CalendarGroup[];
  calendarEvents: CalendarEvent[];
  latestWeather: WeatherSnapshot | null;
  t: LocaleMessages;
}

export interface PetSpeakOptions {
  prompt?: string;
  durationMs?: number;
  scene?: PetCallScene;
  bypassCooldown?: boolean;
  inlineAction?: PetDanmakuInlineAction;
}

export function createInitialPetMotionState(
  petSize: number,
  savedPetPosition: { x: number; y: number } | null | undefined,
  now: number
): PetMotionState {
  const start = resolveInitialPos(petSize, savedPetPosition);
  return {
    x: start.x,
    y: start.y,
    vx: 0,
    vy: 0,
    startX: start.x,
    startY: start.y,
    targetX: start.x,
    targetY: start.y,
    mode: 'rest',
    modeStart: now,
    modeUntil: now + 4200,
    moveDuration: 2200,
    arcAmp: 0,
    hopCount: 4,
    hopHeight: 18,
    lastHopIndex: -1,
    orbitCenterX: start.x,
    orbitCenterY: start.y,
    orbitRx: 34,
    orbitRy: 22,
    orbitDir: 1,
    orbitTurns: 1,
    peekSide: null,
    restMood: 'active',
    restGlances: [],
    morphPlayUntil: 0,
    sleepAnnounced: false,
    pendingPersistAfterSlide: false,
    isSlingshotFlight: false,
    pendingDizzyAfterSlide: false,
    bobPhase: 0,
    tiltDeg: 0,
    scaleX: 1,
    scaleY: 1,
    vScaleX: 0,
    vScaleY: 0,
    lastAlignCheck: 0,
  };
}

export function createInitialPetPointerState(): PetPointerState {
  return {
    x: -9999,
    y: -9999,
    lastMoveAt: 0,
    lastStartleAt: 0,
    lastApproachAt: 0,
    active: false,
  };
}

export function createInitialPetProgressSnapshot(): PetProgressSnapshot {
  return {
    ready: false,
    completedTodos: 0,
    pendingTopTodos: 0,
    completedHabitsToday: 0,
    pendingHabitsToday: 0,
  };
}

export function createInitialPetPokeStreak(): PetPokeStreak {
  return {
    count: 0,
    lastAt: 0,
  };
}
