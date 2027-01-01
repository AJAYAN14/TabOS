export interface AmbientItem {
  type:
    | 'lantern'
    | 'skyLantern'
    | 'boat'
    | 'leaf'
    | 'osmanthus'
    | 'cloud'
    | 'snow'
    | 'bat'
    | 'heart';
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  speed?: number;
  phase?: number;
  sway?: number;
  rot?: number;
  size: number;
  scale?: number;
  alpha?: number;
}

export interface BurstParticle {
  kind: 'spark' | 'confetti' | 'heartBurst' | 'ghost' | 'star' | 'splash' | 'leafBurst';
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot?: number;
  vrot?: number;
  alpha: number;
  decay: number;
  color: string;
  size: number;
  w?: number;
  h?: number;
}

export interface HolidayEffectRuntime {
  width: number;
  height: number;
  tick: number;
  ambient: AmbientItem[];
  particles: BurstParticle[];
}

export interface HolidayEffectModule {
  seed: (runtime: HolidayEffectRuntime) => void;
  draw: (ctx: CanvasRenderingContext2D, runtime: HolidayEffectRuntime) => void;
  burst: (runtime: HolidayEffectRuntime, x: number, y: number) => void;
  setupListeners?: (runtime: HolidayEffectRuntime) => () => void;
}
