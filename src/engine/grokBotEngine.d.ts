export type GrokBotState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'streaming'
  | 'searching'
  | 'reading'
  | 'working'
  | 'coding'
  | 'running'
  | 'computing'
  | 'controlling'
  | 'waiting'
  | 'blocked'
  | 'finished'
  | 'failed'
  | 'sleeping'
  | 'waking'
  | 'happy'
  | 'excited'
  | 'laughing'
  | 'proud'
  | 'curious'
  | 'playful'
  | 'shy'
  | 'surprised'
  | 'suspicious'
  | 'angry'
  | 'confused'
  | 'sad'
  | 'drowsy'
  | 'bored'
  | 'scared'
  | 'celebrate'
  | 'approving'
  | 'orbit'
  | 'radar'
  | 'progress'
  | 'spawning'
  | 'loading'
  | 'dictating'
  | 'sending'
  | 'receiving'
  | 'uploading'
  | 'writing'
  | 'alerting'
  | 'bouncing'
  | 'powering-down'
  | 'humming'
  | 'notifying'
  | 'dragging'
  | 'logo'
  | 'showcase'
  | 'turntable';

export type GrokBotExpression =
  | 'neutral'
  | 'happy'
  | 'surprised'
  | 'inspecting'
  | 'sad'
  | 'sleepy'
  | 'squinted'
  | 'calm'
  | 'confused';

export type GrokBotPokeKind = 'bounce' | 'nod' | 'spin';

export type GrokBotLookDirection = 'left' | 'right' | 'up' | 'down' | 'center';

export type RgbTuple = [number, number, number];

export interface GrokBotTheme {
  ink?: RgbTuple;
  spot?: RgbTuple;
  cutout?: boolean;
  inkPaint?: string;
  spotPaint?: string;
}

export interface GrokBotGlow {
  inner: RgbTuple;
  mid: RgbTuple;
  rim: RgbTuple;
  halo: number;
}

export interface GrokBotOptions {
  size?: number;
  state?: GrokBotState;
  seed?: number | string;
  follow?: boolean;
  gazeAlways?: boolean;
  compact?: boolean;
  staticMode?: boolean;
  reducedMotion?: boolean;
  maxFps?: number;
  zoomMul?: number;
  firstPhase?: number;
  frozenAt?: number;
  theme?: GrokBotTheme;
  glow?: GrokBotGlow | null;
  recipesUrl?: string | URL;
  data?: unknown;
  syncKey?: string;
}

export interface GrokBotInstance {
  readonly ready: Promise<void>;
  readonly error: unknown;
  readonly state: GrokBotState;
  readonly clip: string | null;
  readonly el: SVGSVGElement | null;
  setState(state: GrokBotState): void;
  setExpression(name: GrokBotExpression, opts?: { throughBlink?: boolean }): void;
  blink(): void;
  look(direction: GrokBotLookDirection): void;
  poke(kind: GrokBotPokeKind, turns?: number): void;
  setGaze(gaze: [number, number] | null): void;
  setFollow(enabled: boolean): void;
  setCompact(compact: boolean): void;
  setResting(resting: boolean): void;
  setEmphasis(emphasis: boolean): void;
  setGlow(glow: GrokBotGlow | null): void;
  setTheme(nextTheme: GrokBotTheme): void;
  destroy(): void;
}

export function createGrokBot(
  container: HTMLElement,
  opts?: GrokBotOptions
): GrokBotInstance;
