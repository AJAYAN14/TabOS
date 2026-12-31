import type { LocaleMessages } from '../../types';
import { frCore } from './core';
import { frSettings } from './settings';
import { frProductivity } from './productivity';
import { frWeather } from './weather';
import { frBrowser } from './browser';
import { frWidgets } from './widgets';
import { frAi } from './ai';
import { frAiPetLines } from './aiPetLines';

export const fr: LocaleMessages = {
  ...frCore,
  ...frSettings,
  ...frProductivity,
  ...frWeather,
  ...frBrowser,
  ...frWidgets,
  ...frAi,
  aiPetLines: frAiPetLines,
};
