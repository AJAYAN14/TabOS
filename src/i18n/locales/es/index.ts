import type { LocaleMessages } from '../../types';
import { esCore } from './core';
import { esSettings } from './settings';
import { esProductivity } from './productivity';
import { esWeather } from './weather';
import { esBrowser } from './browser';
import { esWidgets } from './widgets';
import { esAi } from './ai';
import { esAiPetLines } from './aiPetLines';

export const es: LocaleMessages = {
  ...esCore,
  ...esSettings,
  ...esProductivity,
  ...esWeather,
  ...esBrowser,
  ...esWidgets,
  ...esAi,
  aiPetLines: esAiPetLines,
};
