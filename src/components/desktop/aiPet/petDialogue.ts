import type { GrokBotState } from '../../../engine/grokBotEngine';
import { getLunarDateInfo, getOccurrencesForDate, toDateKey } from '../../../engine/calendar';
import { isHabitScheduledToday } from '../../../engine/habits';
import { getWeatherIconKind } from '../../../platform/weather';
import type { CalendarEvent, CalendarGroup, HabitItem, TodoItem, WeatherSnapshot } from '../../../types';
import type { LocaleMessages } from '../../../i18n';
import {
  analyzeWeatherInsights,
  formatTemplate,
  type PetMessageEntry,
} from './petTypesAndUtils';

interface BuildDynamicPetMessagesParams {
  todos: readonly TodoItem[];
  habits: readonly HabitItem[];
  calendars: readonly CalendarGroup[];
  calendarEvents: readonly CalendarEvent[];
  latestWeather: WeatherSnapshot | null;
  t: LocaleMessages;
  now?: Date;
}

const SOLAR_FESTIVAL_KEYS: Record<string, keyof LocaleMessages['aiPetLines']> = {
  元旦: 'festivalNewYear',
  情人节: 'festivalValentine',
  劳动节: 'festivalLaborDay',
  儿童节: 'festivalChildren',
  教师节: 'festivalTeacher',
  国庆节: 'festivalNationalDay',
  平安夜: 'festivalChristmasEve',
  圣诞节: 'festivalChristmas',
};

const LUNAR_FESTIVAL_KEYS: Record<string, keyof LocaleMessages['aiPetLines']> = {
  除夕: 'festivalSpringEve',
  春节: 'festivalSpring',
  元宵节: 'festivalLantern',
  端午节: 'festivalDragonBoat',
  七夕节: 'festivalQixi',
  中秋节: 'festivalMidAutumn',
  重阳节: 'festivalDoubleNinth',
  腊八节: 'festivalLaba',
  小年: 'festivalLittleNewYear',
};

const SOLAR_TERM_KEYS: Record<string, keyof LocaleMessages['aiPetLines']> = {
  立春: 'termStartSpring',
  清明: 'termQingming',
  夏至: 'termSummerSolstice',
  立秋: 'termStartAutumn',
  冬至: 'termWinterSolstice',
};

export function buildDynamicPetMessages({
  todos,
  habits,
  calendars,
  calendarEvents,
  latestWeather,
  t,
  now = new Date(),
}: BuildDynamicPetMessagesParams): {
  priority: PetMessageEntry[];
  all: PetMessageEntry[];
} {
  const todayKey = toDateKey(now);
  const topLevelTodos = todos.filter((item) => !item.parentId);
  const pendingTopLevelTodos = topLevelTodos.filter((item) => !item.dateCompleted);
  const scheduledTodayHabits = habits.filter((h) => isHabitScheduledToday(h, now));
  const pendingScheduledHabits = scheduledTodayHabits.filter(
    (h) => !(h.completedDates ?? []).includes(todayKey)
  );
  const todayOccurrences = getOccurrencesForDate(
    todayKey,
    [...(calendarEvents ?? [])],
    [...(calendars ?? [])]
  );

  const hour = now.getHours();
  const dayOfWeek = now.getDay();
  const isNight = hour >= 19 || hour < 6;
  const lines = t.aiPetLines;
  const priorityItems: PetMessageEntry[] = [];
  const items: PetMessageEntry[] = [];

  const pushBatch = (
    target: PetMessageEntry[],
    list: readonly string[],
    state: GrokBotState,
    opts?: { prompt?: string; vars?: Record<string, string | number> }
  ) => {
    for (const tpl of list) {
      target.push({
        text: opts?.vars ? formatTemplate(tpl, opts.vars) : tpl,
        prompt: opts?.prompt,
        state,
      });
    }
  };

  // 1. 日程/待办过载共情安慰 vs 清空夸夸
  const totalLoad = pendingTopLevelTodos.length + todayOccurrences.length;
  if (
    todayOccurrences.length >= 4 ||
    pendingTopLevelTodos.length >= 6 ||
    totalLoad >= 7
  ) {
    pushBatch(priorityItems, lines.busyComfort, 'shy', {
      prompt: t.aiPetPromptBusy,
      vars: { count: totalLoad },
    });
  } else if (topLevelTodos.length > 0 && pendingTopLevelTodos.length === 0) {
    pushBatch(priorityItems, lines.allTodosDone, 'celebrate');
  }

  if (scheduledTodayHabits.length > 0 && pendingScheduledHabits.length === 0) {
    pushBatch(priorityItems, lines.allHabitsDone, 'proud');
  }

  // 2. 桌面天气小组件实时天气感知（现象 + 湿度补水 + 降水概率/小时预测 + 紫外线/AQI）
  if (latestWeather) {
    const tempNum = Number(latestWeather.temp);
    const kind = getWeatherIconKind(latestWeather.icon, isNight);
    const vars = { temp: latestWeather.temp };
    if (kind === 'storm') {
      pushBatch(priorityItems, lines.weatherStorm, 'shy', { vars });
    } else if (kind === 'rain') {
      pushBatch(priorityItems, lines.weatherRain, 'curious', { vars });
    } else if (kind === 'snow') {
      pushBatch(priorityItems, lines.weatherSnow, 'excited', { vars });
    } else if (Number.isFinite(tempNum) && tempNum >= 31) {
      pushBatch(priorityItems, lines.weatherHot, 'drowsy', { vars });
    } else if (Number.isFinite(tempNum) && tempNum <= 7) {
      pushBatch(priorityItems, lines.weatherCold, 'shy', { vars });
    } else if (kind === 'sun') {
      pushBatch(priorityItems, lines.weatherSun, 'happy', { vars });
    } else if (kind === 'fog' || kind === 'haze' || kind === 'dust' || kind === 'cloud') {
      pushBatch(priorityItems, lines.weatherCloud, 'humming', { vars });
    }

    const insights = analyzeWeatherInsights(latestWeather, now.getTime(), isNight);

    if (insights.rainSoon) {
      pushBatch(priorityItems, lines.rainSoon, 'notifying');
    } else if (insights.rainInHours) {
      pushBatch(priorityItems, lines.rainInHours, 'notifying', {
        vars: {
          hours: insights.rainInHours.hours,
          pop: insights.rainInHours.pop,
        },
      });
    } else if (insights.rainZero) {
      pushBatch(items, lines.rainZero, 'happy');
    } else if (insights.rainLowChance !== undefined) {
      pushBatch(items, lines.rainLowChance, 'curious', {
        vars: { pop: insights.rainLowChance },
      });
    }

    if (insights.humidity !== undefined) {
      if (insights.humidity <= 35) {
        pushBatch(priorityItems, lines.humidityDry, 'curious', {
          vars: { humidity: insights.humidity },
        });
      } else if (insights.humidity >= 80) {
        pushBatch(items, lines.humidityHumid, 'humming', {
          vars: { humidity: insights.humidity },
        });
      }
    }

    if (!isNight && insights.uvIndex !== undefined && insights.uvIndex >= 7) {
      pushBatch(items, lines.uvHigh, 'notifying', {
        vars: { uv: insights.uvIndex },
      });
    }

    if (insights.aqi !== undefined && insights.aqi > 100) {
      pushBatch(priorityItems, lines.aqiPoor, 'shy', {
        vars: { aqi: insights.aqi },
      });
    }
  }

  // 3. 精细时间段问候（7 段全量多句变体池）
  if (hour >= 5 && hour < 9) {
    pushBatch(priorityItems, lines.morning, 'happy', {
      prompt: t.aiPetPromptMorning,
    });
  } else if (hour >= 9 && hour < 11) {
    pushBatch(priorityItems, lines.lateMorning, 'playful', {
      prompt: t.aiPetPromptMorning,
    });
  } else if (hour >= 11 && hour < 14) {
    pushBatch(priorityItems, lines.noon, 'humming');
  } else if (hour >= 14 && hour < 17) {
    pushBatch(priorityItems, lines.afternoon, 'playful', {
      prompt: t.aiPetPromptAfternoon,
    });
  } else if (hour >= 17 && hour < 19) {
    pushBatch(priorityItems, lines.dusk, 'excited', {
      prompt: t.aiPetPromptEvening,
    });
  } else if (hour >= 19 && hour < 22) {
    pushBatch(priorityItems, lines.evening, 'curious', {
      prompt: t.aiPetPromptEvening,
    });
  } else {
    pushBatch(priorityItems, lines.lateNight, 'drowsy');
  }

  // 4. 节假日与二十四节气专属彩蛋（复用日历农历/节气计算）
  const lunar = getLunarDateInfo(now);
  if (lunar.lunarFestival) {
    const key = LUNAR_FESTIVAL_KEYS[lunar.lunarFestival];
    if (key) {
      pushBatch(priorityItems, lines[key], 'celebrate', {
        vars: lunar.lunarFestival === '春节' ? { zodiac: lunar.zodiac } : undefined,
      });
    } else {
      pushBatch(priorityItems, lines.festivalGeneric, 'celebrate', {
        vars: { name: lunar.lunarFestival },
      });
    }
  }
  if (lunar.solarFestival) {
    const key = SOLAR_FESTIVAL_KEYS[lunar.solarFestival];
    if (key) {
      pushBatch(priorityItems, lines[key], 'celebrate');
    } else {
      pushBatch(priorityItems, lines.festivalGeneric, 'celebrate', {
        vars: { name: lunar.solarFestival },
      });
    }
  }
  if (lunar.solarTerm) {
    const key = SOLAR_TERM_KEYS[lunar.solarTerm];
    if (key) {
      pushBatch(priorityItems, lines[key], 'happy');
    } else {
      pushBatch(priorityItems, lines.termGeneric, 'happy', {
        vars: { name: lunar.solarTerm },
      });
    }
  }

  // 5. 星期/周末彩蛋
  if (dayOfWeek === 1) {
    pushBatch(items, lines.monday, 'happy');
  } else if (dayOfWeek === 5) {
    pushBatch(items, lines.friday, 'celebrate');
  } else if (dayOfWeek === 0 || dayOfWeek === 6) {
    pushBatch(items, lines.weekend, 'playful');
  }

  // 5. 待办/日程/习惯温和提醒
  if (pendingTopLevelTodos.length > 0) {
    const topTitle = pendingTopLevelTodos[0]?.title?.trim();
    items.push({
      text: topTitle
        ? formatTemplate(t.aiPetMsgTodosWithTitle, {
            count: pendingTopLevelTodos.length,
            title: topTitle,
          })
        : formatTemplate(t.aiPetMsgTodosCount, {
            count: pendingTopLevelTodos.length,
          }),
      prompt: t.aiPetPromptTodos,
      state: 'notifying',
    });
  }

  if (todayOccurrences.length > 0) {
    const firstEv = todayOccurrences[0].event;
    items.push({
      text: formatTemplate(t.aiPetMsgEvents, {
        count: todayOccurrences.length,
        title: firstEv.title,
      }),
      prompt: t.aiPetPromptEvents,
      state: 'notifying',
    });
  }

  if (pendingScheduledHabits.length > 0) {
    items.push({
      text: formatTemplate(t.aiPetMsgHabits, {
        count: pendingScheduledHabits.length,
      }),
      prompt: t.aiPetPromptHabits,
      state: 'happy',
    });
  }

  // 6. 主动陪伴与俏皮撒娇池
  const companionStates: readonly GrokBotState[] = [
    'happy',
    'playful',
    'humming',
    'curious',
  ];
  lines.companion.forEach((text, index) => {
    items.push({
      text,
      state: companionStates[index % companionStates.length],
    });
  });

  return { priority: priorityItems, all: [...priorityItems, ...items] };
}
