import type { LocaleMessages } from '../../types';
import { jaCore } from './core';
import { jaSettings } from './settings';
import { jaProductivity } from './productivity';
import { jaWeather } from './weather';
import { jaBrowser } from './browser';
import { jaWidgets } from './widgets';
import { jaAi } from './ai';
import { jaAiPetLines } from './aiPetLines';

export const ja: LocaleMessages = {
  ...jaCore,
  ...jaSettings,
  ...jaProductivity,
  ...jaWeather,
  ...jaBrowser,
  ...jaWidgets,
  ...jaAi,
  aiPetLines: jaAiPetLines,
};
