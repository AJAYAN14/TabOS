import { formatMinutesToHHMM, getOccurrencesForDate } from '../calendar';
import { getLocalDateKey, isTodoOverdue } from '../todo';
import { isHabitScheduledToday } from '../habits';
import { getWeatherIconKind, isNightTime } from '../../platform/weather';
import type {
  AiProactiveSignal,
  AiProactiveSignalCategory,
  AiWorkspaceSnapshot,
  BuildProactiveSignalsOptions,
} from './types';
import { DATE_RE, expandCountdownEntries } from './shared';
import { isSnapshotFreshAt, parseMaxWindScale, pickPrimaryWeatherSnapshot } from './weatherHelpers';

function normalizeMatchText(raw: string): string {
  return raw.trim().toLowerCase();
}

const SIGNAL_CATEGORY_CONTEXT_RE: Record<AiProactiveSignalCategory, RegExp> = {
  calendar:
    /(?:日程|会议|开会|例会|安排|开始|即将|提醒|顺带|顺便|\d{1,2}:\d{2}|\d{1,2}\s*点|schedule|meeting|event|calendar|starts?\s+in)/i,
  todo:
    /(?:待办|任务|事项|清单|逾期|过期|截止|到期|高优|完成|勾选|提醒|顺带|顺便|记得|别忘|todo|task|overdue|due|deadline|remind)/i,
  habit:
    /(?:习惯|打卡|完成|坚持|今日|今天|还没|尚未|未打|提醒|顺带|顺便|记得|别忘|habit|check[- ]?in|streak|remind)/i,
  note:
    /(?:备忘录|便签|回收站|最近删除|清理|notes?|trash)/i,
  countdown:
    /(?:倒数|倒计时|纪念|生日|还有|就在|明天|今天|\d+\s*天|提醒|顺带|顺便|countdown|days?\s+left|tomorrow|today|anniversary)/i,
  weather: /(?:天气|气温|温度|下雨|降水|带伞|防晒|保暖|湿度|大风|空气|weather|rain|snow|temp)/i,
  screen_time: /(?:屏幕|访问|休息|用眼|screen\s*time|visits)/i,
};

const LEADING_ACTION_VERB_RE =
  /^(?:提交|完成|整理|准备|参加|出席|处理|回复|跟进|核对|确认|发送|撰写|编写|修改|更新|检查|复习|阅读|学习)\s*/u;

const DISTINGUISHING_ORDINAL_TOKEN_RE =
  /(?:第[一二三四五六七八九十百零\d]+|[一二三四五六七八九十]+季度|q[1-4]|\d+)/giu;

const EXPLICIT_NUDGE_PHRASE_RE =
  /(?:顺带提醒|顺便提醒|顺带一提|顺便提一句|另外提醒|温馨提醒|顺便说一声|by the way,\s*just a heads[- ]?up|quick heads[- ]?up)/i;

function splitNormalizedClauses(text: string): string[] {
  return text
    .split(/[。！？!?\n；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWrappedInQuotes(text: string, term: string): boolean {
  const wrappers: ReadonlyArray<readonly [string, string]> = [
    ['「', '」'],
    ['『', '』'],
    ['“', '”'],
    ['"', '"'],
    ["'", "'"],
    ['《', '》'],
    ['**', '**'],
  ];
  return wrappers.some(([open, close]) => text.includes(`${open}${term}${close}`));
}

function buildChineseCoreShingles(title: string, windowSize = 4): string[] {
  const stripped = title.replace(LEADING_ACTION_VERB_RE, '').replace(/\s+/g, '');
  const cjkChars = Array.from(stripped).filter((ch) => /[\p{Script=Han}a-z0-9]/iu.test(ch));
  if (cjkChars.length < windowSize) return [];
  const shingles: string[] = [];
  for (let i = 0; i <= cjkChars.length - windowSize; i += 1) {
    shingles.push(cjkChars.slice(i, i + windowSize).join(''));
  }
  return shingles;
}

function buildLatinWordBigrams(title: string): string[] {
  const words = title
    .split(/[^a-z0-9]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);
  if (words.length < 2) return [];
  const bigrams: string[] = [];
  for (let i = 0; i <= words.length - 2; i += 1) {
    bigrams.push(`${words[i]} ${words[i + 1]}`);
  }
  return bigrams;
}

/**
 * 判定单条历史回复是否已提及目标信号：
 * - 短实体标题（<=3 字符，如「读书」「喝水」）要求显式引号包裹或同分句命中领域锚点词，防止日常闲聊误杀；
 * - 长实体标题（>=6 字符）额外支持同分句「领域锚点词 + 4 字核心片段 + 序数/数字特征一致」匹配，防止口语化简称转述漏判。
 */
function isSignalMentionedInSingleText(signal: AiProactiveSignal, text: string): boolean {
  if (!text) return false;

  if (!signal.entityTitle) {
    for (const term of signal.matchTerms) {
      const clean = normalizeMatchText(term);
      if (clean.length < 2) continue;
      if (text.includes(clean)) return true;
    }
    return false;
  }

  const cleanTitle = normalizeMatchText(signal.entityTitle);
  if (cleanTitle.length < 2) return false;
  if (isWrappedInQuotes(text, cleanTitle)) return true;

  const charLen = Array.from(cleanTitle).length;
  const contextRe = SIGNAL_CATEGORY_CONTEXT_RE[signal.category];
  const clauses = splitNormalizedClauses(text);

  if (charLen <= 3) {
    return clauses.some((clause) => clause.includes(cleanTitle) && contextRe.test(clause));
  }

  if (text.includes(cleanTitle)) {
    return true;
  }

  if (charLen >= 6) {
    const requiredOrdinals = Array.from(
      new Set(cleanTitle.match(DISTINGUISHING_ORDINAL_TOKEN_RE) ?? [])
    );
    const shingles = buildChineseCoreShingles(cleanTitle, 4);
    const bigrams = buildLatinWordBigrams(cleanTitle);
    if (shingles.length === 0 && bigrams.length === 0) return false;

    for (const clause of clauses) {
      if (!contextRe.test(clause)) continue;
      if (
        requiredOrdinals.length > 0 &&
        !requiredOrdinals.every((token) => clause.includes(token))
      ) {
        continue;
      }
      if (
        shingles.some((sh) => clause.includes(sh)) ||
        bigrams.some((bg) => clause.includes(bg))
      ) {
        return true;
      }
    }
  }

  return false;
}

function isSignalAlreadyMentioned(
  signal: AiProactiveSignal,
  normalizedAssistantTexts: readonly string[]
): boolean {
  if (normalizedAssistantTexts.length === 0) return false;
  return normalizedAssistantTexts.some((txt) => isSignalMentionedInSingleText(signal, txt));
}

/**
 * 基于工作区数据、时间阈值、会话去重与跨轮冷却阀筛选高价值临界/异常提醒信号。
 */
export function buildProactiveContextSignals(
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  options?: BuildProactiveSignalsOptions
): AiProactiveSignal[] {
  const nowMs = now.getTime();
  const todayKey = getLocalDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const maxPerCategory = Math.max(1, options?.maxPerCategory ?? 1);
  const maxTotal = Math.max(1, options?.maxTotal ?? 3);

  const candidates: AiProactiveSignal[] = [];

  // 1. 未来 2 小时内即将开始的非全天日程（展开重复日程并自动跳过隐藏日历分组）
  const todayOccurrences = getOccurrencesForDate(
    todayKey,
    snapshot.calendarEvents,
    snapshot.calendars
  );
  for (const occ of todayOccurrences) {
    if (occ.allDay) continue;
    const diffMin = occ.startMinutes - nowMinutes;
    if (diffMin >= 0 && diffMin <= 120) {
      const title = (occ.event.title || '').trim();
      if (!title) continue;
      const normTime = formatMinutesToHHMM(occ.startMinutes);
      const inText = diffMin === 0 ? '即将开始' : `约 ${diffMin} 分钟后开始`;
      candidates.push({
        key: `calendar:${occ.event.id}:${todayKey}`,
        category: 'calendar',
        priority: diffMin <= 30 ? 96 : 92,
        text: `日程「${title}」将于 ${normTime} ${inText}`,
        matchTerms: [title],
        actionable: false,
        entityTitle: title,
      });
    }
  }

  // 1.1 今日忙碌日程时间冲突提示
  const busyToday = todayOccurrences
    .filter((occ) => !occ.allDay && (occ.event.status ?? 'busy') !== 'free')
    .sort((a, b) => a.startMinutes - b.startMinutes);
  for (let i = 0; i < busyToday.length; i += 1) {
    let foundConflict = false;
    for (let j = i + 1; j < busyToday.length; j += 1) {
      if (busyToday[j].startMinutes < busyToday[i].endMinutes) {
        const aTitle = busyToday[i].event.title.trim();
        const bTitle = busyToday[j].event.title.trim();
        candidates.push({
          key: `calendar_conflict:${busyToday[i].event.id}:${busyToday[j].event.id}:${todayKey}`,
          category: 'calendar',
          priority: 91,
          text: `今日日程「${aTitle}」与「${bTitle}」存在时间冲突`,
          matchTerms: [aTitle, bTitle, '冲突'],
          actionable: true,
        });
        foundConflict = true;
        break;
      }
      break;
    }
    if (foundConflict) break;
  }

  // 1.2 日历收件箱待处理邀请/通知
  const pendingCalNotifs = (snapshot.calendarPrefs?.notifications ?? []).filter(
    (n) => n.status === 'pending'
  );
  if (pendingCalNotifs.length > 0) {
    const first = pendingCalNotifs[0];
    candidates.push({
      key: `calendar_notif:${pendingCalNotifs.length}:${todayKey}`,
      category: 'calendar',
      priority: 72,
      text:
        pendingCalNotifs.length === 1
          ? `日历收件箱有 1 条待处理通知「${first.title}」`
          : `日历收件箱有 ${pendingCalNotifs.length} 条待处理邀请或通知`,
      matchTerms: [first.title, '收件箱', '邀请'],
      actionable: true,
    });
  }

  // 2. 已逾期（含当日已过截止时刻）或今日高优/旗标的未完成待办
  for (const todo of snapshot.todos) {
    if (todo.dateCompleted) continue;
    if (!todo.dueDate || !DATE_RE.test(todo.dueDate)) continue;
    const title = (todo.title || '').trim();
    if (!title) continue;
    if (isTodoOverdue(todo, now)) {
      const dueDesc =
        todo.dueDate === todayKey && todo.dueTime
          ? `今日 ${todo.dueTime} 截止`
          : `截止 ${todo.dueDate}`;
      candidates.push({
        key: `todo_overdue:${todo.id}:${todayKey}`,
        category: 'todo',
        priority: 90,
        text: `待办「${title}」已逾期（${dueDesc}）`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    } else if (todo.dueDate === todayKey && (todo.priority === 'high' || Boolean(todo.flagged))) {
      const dueSuffix = todo.dueTime ? `（${todo.dueTime}）` : '';
      candidates.push({
        key: `todo_high:${todo.id}:${todayKey}`,
        category: 'todo',
        priority: 82,
        text: `高优待办「${title}」今日截止${dueSuffix}`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    }
  }

  // 3. 3 天内的日期倒数日小组件（含多日期列表 dates 与 yearly 跨年循环纪念日）
  const expandedCountdowns = expandCountdownEntries(
    snapshot.countdownWidgets ?? [],
    now,
    snapshot.countdownItems
  );
  for (const entry of expandedCountdowns) {
    if (entry.mode !== 'date' || entry.daysLeft === null) continue;
    if (entry.daysLeft < 0 || entry.daysLeft > 3) continue;
    const leftText =
      entry.daysLeft === 0
        ? '就是今天'
        : entry.daysLeft === 1
        ? '就在明天'
        : `还有 ${entry.daysLeft} 天`;
    candidates.push({
      key: `countdown:${entry.entryKey}:${todayKey}`,
      category: 'countdown',
      priority: entry.daysLeft === 0 ? 88 : entry.daysLeft === 1 ? 80 : 68,
      text: `倒数日「${entry.title}」${leftText}`,
      matchTerms: [entry.title],
      actionable: false,
      entityTitle: entry.title,
    });
  }

  // 4. 天气异常或突变（仅在缓存新鲜时入选，舒适天气不打扰）
  const primaryWeather = pickPrimaryWeatherSnapshot(snapshot.weatherWidgets ?? []);
  if (primaryWeather && isSnapshotFreshAt(primaryWeather, nowMs)) {
    const isNight = isNightTime(
      primaryWeather.icon,
      primaryWeather.sunrise,
      primaryWeather.sunset,
      now
    );
    const kind = getWeatherIconKind(primaryWeather.icon, isNight);
    const location = primaryWeather.location || '当前位置';

    if (kind === 'storm') {
      candidates.push({
        key: `weather_storm:${location}:${todayKey}`,
        category: 'weather',
        priority: 86,
        text: `${location}当前有雷雨，注意关窗与出行安全`,
        matchTerms: ['雷雨', '暴雨', '带伞', '下雨'],
        actionable: false,
      });
    } else if (kind === 'rain' || kind === 'snow') {
      const label = kind === 'snow' ? '降雪' : '下雨';
      candidates.push({
        key: `weather_wet:${location}:${todayKey}`,
        category: 'weather',
        priority: 79,
        text: `${location}当前正在${label}，出门注意防护`,
        matchTerms: kind === 'snow' ? ['降雪', '下雪', '防滑'] : ['下雨', '带伞', '降水'],
        actionable: false,
      });
    } else {
      const minutelyItems = primaryWeather.minutely?.items ?? [];
      const rainSoon = minutelyItems.some((item) => {
        const fxMs = Date.parse(item.fxTime);
        const precipVal = Number(item.precip);
        return (
          Number.isFinite(fxMs) &&
          fxMs >= nowMs - 5 * 60_000 &&
          fxMs <= nowMs + 120 * 60_000 &&
          Number.isFinite(precipVal) &&
          precipVal >= 0.05
        );
      });
      if (rainSoon) {
        candidates.push({
          key: `weather_rain_soon:${location}:${todayKey}`,
          category: 'weather',
          priority: 76,
          text: `${location}未来 2 小时内可能有降水，出门建议带伞`,
          matchTerms: ['降水', '下雨', '带伞', '有雨'],
          actionable: false,
        });
      }
    }

    const maxWindScale = parseMaxWindScale(primaryWeather.windScale);
    if (Number.isFinite(maxWindScale) && maxWindScale >= 6) {
      candidates.push({
        key: `weather_wind:${location}:${todayKey}`,
        category: 'weather',
        priority: 74,
        text: `${location}风力较大（${primaryWeather.windScale}级），外出注意防风`,
        matchTerms: ['风力', '大风', '防风'],
        actionable: false,
      });
    }

    const tempNum = Number(primaryWeather.temp);
    if (Number.isFinite(tempNum) && (tempNum >= 31 || tempNum <= 7)) {
      candidates.push({
        key: `weather_extreme_temp:${location}:${todayKey}`,
        category: 'weather',
        priority: tempNum >= 35 || tempNum <= 0 ? 74 : 68,
        text:
          tempNum >= 31
            ? `${location}气温偏高（${tempNum}°C），注意防暑补水`
            : `${location}气温偏低（${tempNum}°C），外出记得添衣保暖`,
        matchTerms: tempNum >= 31 ? ['高温', '偏高', '防暑'] : ['冰点', '防寒', '保暖', '低温', '偏低', '添衣'],
        actionable: false,
      });
    }

    const aqiNum = Number(primaryWeather.aqi);
    if (
      (Number.isFinite(aqiNum) && aqiNum > 100) ||
      kind === 'haze' ||
      kind === 'dust'
    ) {
      const aqiText = Number.isFinite(aqiNum) && aqiNum > 100 ? `（AQI ${Math.round(aqiNum)}）` : '';
      candidates.push({
        key: `weather_aqi:${location}:${todayKey}`,
        category: 'weather',
        priority: 70,
        text: `${location}空气质量欠佳${aqiText}，外出建议防护`,
        matchTerms: ['空气', 'aqi', '雾霾', '沙尘', '口罩'],
        actionable: false,
      });
    }

    const maxNum = Number(primaryWeather.tempMax);
    const minNum = Number(primaryWeather.tempMin);
    if (Number.isFinite(maxNum) && Number.isFinite(minNum) && maxNum - minNum >= 10) {
      candidates.push({
        key: `weather_swing:${location}:${todayKey}`,
        category: 'weather',
        priority: 62,
        text: `${location}今日温差达 ${Math.round(maxNum - minNum)}°C，注意适时增减衣物`,
        matchTerms: ['温差', '添衣', '增减衣物'],
        actionable: false,
      });
    }

    const uvNum = Number(primaryWeather.uvIndex);
    if (!isNight && Number.isFinite(uvNum) && uvNum >= 7) {
      candidates.push({
        key: `weather_uv:${location}:${todayKey}`,
        category: 'weather',
        priority: 60,
        text: `${location}当前紫外线较强（指数 ${Math.round(uvNum)}），外出注意防晒`,
        matchTerms: ['紫外线', '防晒'],
        actionable: false,
      });
    }

    const humidityNum = Number(primaryWeather.humidity);
    if (Number.isFinite(humidityNum) && humidityNum <= 35) {
      candidates.push({
        key: `weather_dry:${location}:${todayKey}`,
        category: 'weather',
        priority: 58,
        text: `${location}空气偏干（湿度 ${Math.round(humidityNum)}%），记得多喝温水保湿`,
        matchTerms: ['干燥', '偏干', '湿度', '补水', '多喝水', '多喝温水', '保湿'],
        actionable: false,
      });
    }
  }

  // 5. 今日应打卡但尚未完成的习惯（优先遵循习惯自定义 reminders 时刻，无配置时回退 19:00 后）
  for (const habit of snapshot.habits) {
    const title = (habit.title || '').trim();
    if (!title) continue;
    if ((habit.completedDates ?? []).includes(todayKey)) continue;
    if (!isHabitScheduledToday(habit, now)) continue;

    const validReminderMins = (habit.reminders ?? [])
      .filter(
        (r) =>
          typeof r.hours === 'number' &&
          typeof r.minutes === 'number' &&
          r.hours >= 0 &&
          r.hours <= 23 &&
          r.minutes >= 0 &&
          r.minutes <= 59
      )
      .map((r) => r.hours * 60 + r.minutes)
      .sort((a, b) => a - b);

    if (validReminderMins.length > 0) {
      const passedMins = validReminderMins.filter((m) => nowMinutes >= m + 30);
      if (passedMins.length === 0) continue;
      const latestPassed = passedMins[passedMins.length - 1];
      candidates.push({
        key: `habit:${habit.id}:${todayKey}`,
        category: 'habit',
        priority: 56,
        text: `习惯「${title}」（设定 ${formatMinutesToHHMM(latestPassed)}）今日尚未打卡`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    } else if (now.getHours() >= 19) {
      candidates.push({
        key: `habit:${habit.id}:${todayKey}`,
        category: 'habit',
        priority: 55,
        text: `习惯「${title}」今日尚未打卡`,
        matchTerms: [title],
        actionable: true,
        entityTitle: title,
      });
    }
  }

  // 6. 备忘录回收站堆积过多（>= 10 篇）提示清理
  const trashedNotesCount = snapshot.notes.filter((n) => Boolean(n.deletedAt)).length;
  if (trashedNotesCount >= 10) {
    candidates.push({
      key: `note_trash:${trashedNotesCount >= 30 ? 'high' : 'mid'}:${todayKey}`,
      category: 'note',
      priority: trashedNotesCount >= 30 ? 58 : 48,
      text: `备忘录「最近删除」已堆积 ${trashedNotesCount} 篇，方便时可以清理一下`,
      matchTerms: ['最近删除', '回收站', '备忘录'],
      actionable: true,
    });
  }

  // 7. 晚间（20:00 后）屏幕使用访问量大幅飙升
  const st = snapshot.screenTime;
  if (
    now.getHours() >= 20 &&
    st?.hasPerm &&
    st.totalVisits >= 30 &&
    typeof st.deltaPercent === 'number' &&
    st.deltaPercent >= 50
  ) {
    candidates.push({
      key: `screen_time:${todayKey}`,
      category: 'screen_time',
      priority: 50,
      text: `今日屏幕访问较昨日上升 ${Math.round(st.deltaPercent)}%，已晚注意休息`,
      matchTerms: ['屏幕使用', '屏幕时间', '访问量'],
      actionable: false,
    });
  }

  const normalizedAssistantTexts = (options?.assistantHistory ?? [])
    .map(normalizeMatchText)
    .filter(Boolean);

  candidates.sort((a, b) => b.priority - a.priority);

  // 会话级跨轮冷却阀：若最近 cooldownTurns 轮刚发生过轻推或累计已达单会话上限，仅放行临期紧急信号
  const cooldownTurns = Math.max(0, options?.cooldownTurns ?? 0);
  const maxSessionMentions = Math.max(0, options?.maxSessionMentions ?? 0);
  const criticalOverridePriority = options?.criticalOverridePriority ?? 95;
  let isThrottled = false;

  if (normalizedAssistantTexts.length > 0 && (cooldownTurns > 0 || maxSessionMentions > 0)) {
    const nudgeTurnIndices: number[] = [];
    normalizedAssistantTexts.forEach((txt, idx) => {
      const hitCandidate = candidates.some((sig) => isSignalMentionedInSingleText(sig, txt));
      if (hitCandidate || EXPLICIT_NUDGE_PHRASE_RE.test(txt)) {
        nudgeTurnIndices.push(idx);
      }
    });

    if (maxSessionMentions > 0 && nudgeTurnIndices.length >= maxSessionMentions) {
      isThrottled = true;
    } else if (
      cooldownTurns > 0 &&
      nudgeTurnIndices.some((idx) => normalizedAssistantTexts.length - idx <= cooldownTurns)
    ) {
      isThrottled = true;
    }
  }

  const perCategoryCount = new Map<AiProactiveSignalCategory, number>();
  const picked: AiProactiveSignal[] = [];
  for (const sig of candidates) {
    if (picked.length >= maxTotal) break;
    if (isThrottled && sig.priority < criticalOverridePriority) continue;
    if (isSignalAlreadyMentioned(sig, normalizedAssistantTexts)) continue;
    const count = perCategoryCount.get(sig.category) ?? 0;
    if (count >= maxPerCategory) continue;
    perCategoryCount.set(sig.category, count + 1);
    picked.push(sig);
  }
  return picked;
}
