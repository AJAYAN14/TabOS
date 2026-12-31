import type { LocaleMessages } from '../../types';
import { deCore } from './core';
import { deSettings } from './settings';
import { deProductivity } from './productivity';
import { deWeather } from './weather';
import { deBrowser } from './browser';
import { deWidgets } from './widgets';
import { deAi } from './ai';
import { deAiPetLines } from './aiPetLines';

export const de: LocaleMessages = {
  ...deCore,
  ...deSettings,
  ...deProductivity,
  ...deWeather,
  ...deBrowser,
  ...deWidgets,
  ...deAi,
  aiPetLines: deAiPetLines,
};
