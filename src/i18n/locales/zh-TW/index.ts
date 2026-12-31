import type { LocaleMessages } from '../../types';
import { zhTwCore } from './core';
import { zhTwSettings } from './settings';
import { zhTwProductivity } from './productivity';
import { zhTwWeather } from './weather';
import { zhTwBrowser } from './browser';
import { zhTwWidgets } from './widgets';
import { zhTwAi } from './ai';
import { zhTwAiPetLines } from './aiPetLines';

export const zhTW: LocaleMessages = {
  ...zhTwCore,
  ...zhTwSettings,
  ...zhTwProductivity,
  ...zhTwWeather,
  ...zhTwBrowser,
  ...zhTwWidgets,
  ...zhTwAi,
  aiPetLines: zhTwAiPetLines,
};
