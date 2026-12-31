import type { LocaleMessages } from '../../types';
import { koCore } from './core';
import { koSettings } from './settings';
import { koProductivity } from './productivity';
import { koWeather } from './weather';
import { koBrowser } from './browser';
import { koWidgets } from './widgets';
import { koAi } from './ai';
import { koAiPetLines } from './aiPetLines';

export const ko: LocaleMessages = {
  ...koCore,
  ...koSettings,
  ...koProductivity,
  ...koWeather,
  ...koBrowser,
  ...koWidgets,
  ...koAi,
  aiPetLines: koAiPetLines,
};
