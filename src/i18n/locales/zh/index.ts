import { zhCore } from './core';
import { zhSettings } from './settings';
import { zhProductivity } from './productivity';
import { zhWeather } from './weather';
import { zhBrowser } from './browser';
import { zhWidgets } from './widgets';
import { zhAi } from './ai';
import { zhAiPetLines } from './aiPetLines';

export const zh = {
  ...zhCore,
  ...zhSettings,
  ...zhProductivity,
  ...zhWeather,
  ...zhBrowser,
  ...zhWidgets,
  ...zhAi,
  aiPetLines: zhAiPetLines,
};
