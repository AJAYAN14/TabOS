import type { HolidayEffectId } from '../../../engine/holidayEffects';
import type { HolidayEffectModule } from './types';
import { springEffect } from './effects/spring';
import { lanternEffect } from './effects/lantern';
import { dragonEffect } from './effects/dragon';
import { midautumnEffect } from './effects/midautumn';
import { christmasEffect } from './effects/christmas';
import { halloweenEffect } from './effects/halloween';
import { valentineEffect } from './effects/valentine';
import { newyearEffect } from './effects/newyear';

export const HOLIDAY_EFFECT_MODULES: Record<HolidayEffectId, HolidayEffectModule> = {
  spring: springEffect,
  lantern: lanternEffect,
  dragon: dragonEffect,
  midautumn: midautumnEffect,
  christmas: christmasEffect,
  halloween: halloweenEffect,
  valentine: valentineEffect,
  newyear: newyearEffect,
};
