import type { LocaleMessages } from '../../types';
import { enCore } from './core';
import { enSettings } from './settings';
import { enProductivity } from './productivity';
import { enWeather } from './weather';
import { enBrowser } from './browser';
import { enWidgets } from './widgets';
import { enAi } from './ai';
import { enAiPetLines } from './aiPetLines';

export const en: LocaleMessages = {
  ...enCore,
  ...enSettings,
  ...enProductivity,
  ...enWeather,
  ...enBrowser,
  ...enWidgets,
  ...enAi,
  aiPetLines: enAiPetLines,
};
