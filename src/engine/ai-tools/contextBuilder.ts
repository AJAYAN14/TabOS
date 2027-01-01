import { getLangOption, isZhLang } from '../../i18n/types';
import { DEFAULT_CALENDAR_ID } from '../calendar';
import { DEFAULT_TODO_LIST_ID, getLocalDateKey } from '../todo';
import { isHabitScheduledToday } from '../habits';
import { extractNoteTitleAndPreview } from '../noteMarkdown';
import {
  DEFAULT_NOTE_FOLDER_ID,
  getNoteFolderId,
  getNoteTime,
  isNoteDeleted,
  noteHasAttachment,
  noteHasChecklist,
  noteHasTable,
} from '../../components/modals/notepad/notesUtils';
import type {
  AiQueryIntentKind,
  AiWorkspaceSnapshot,
  BuildAssistantContextSnapshotOptions,
} from './types';
import { buildAssistantStaticSystemPrompt } from './toolSchemas';
import { expandCountdownEntries, getWeekdayZh } from './shared';
import { buildWeatherSummaryLine } from './weatherHelpers';
import { buildProactiveContextSignals } from './proactiveSignals';

const WORKSPACE_RELEVANT_QUERY_RE =
  /(?:日程|日历|会议|例会|约会|活动|安排|计划|排期|时间块|冲突|撞车|改期|今天|今日|明天|明日|后天|大后天|昨天|昨日|周[一二三四五六日天末]|星期|本周|这周|下周|本月|下月|早安|早上好|中午好|下午好|晚上好|晚安|待办|任务|事项|提醒|清单|逾期|过期|截止|到期|旗标|高优|习惯|打卡|坚持|倒数|倒计时|纪念日|生日|节日|节假日|放假|假期|调休|补班|法定|还有几天|计时器|番茄钟|工作时间|默认时长|天气|气温|温度|降温|升温|下雨|有雨|降雪|下雪|大风|台风|雾霾|沙尘|湿度|干燥|紫外线|防晒|穿衣|穿什么|带伞|出门|外出|出行|户外|世界时钟|时钟|时区|时差|日出|日落|当地时间|几点|时间换算|计算器|算一下|科学计算|汇率|换算|单位换算|进制|大写金额|大写数字|人民币大写|个税|房贷|月供|等额本息|等额本金|bmi|体脂|体重指数|计算历史|便签|笔记|备忘|备忘录|随手记|记一下|帮我记|记个|加个|建个|设个|定个|新增|创建|添加|删掉|删除|移除|取消|修改|更新|改到|推迟|顺延|隐藏|刷新|同步|完成|搞定|打勾|勾选|恢复|撤回|补打|文件夹|归档|置顶|回收站|最近删除|废纸篓|清空|表格|附件|摘要|润色|提取|书签|收藏|资源库|网址|网站|链接|搜索|搜过|搜索记录|搜索历史|浏览器历史|访问历史|网页历史|历史记录|浏览过|看过|订阅|新闻|资讯|头条|屏幕|使用时间|访问量|统计|复盘|周报|概览|忙不忙|有空|空闲|邮件|邮箱|收件箱|未读邮件|回复邮件|发邮件|gmail|outlook|处理器|内存|电池|电量|充电|标签页|系统状态|系统监控)|\b(?:todo|todos|task|tasks|remind|reminder|reminders|list|calendar|schedule|event|events|meeting|conflict|reschedule|free\s*slot|time\s*block|habit|habits|checkin|check-in|countdown|timer|anniversary|birthday|holiday|holidays|workday|makeup|weather|temperature|forecast|rain|snow|umbrella|uv|aqi|world\s*clock|clock|time\s*zone|timezone|time\s*diff|convert\s*(?:[\w\s:]+)?time|what\s*time|current\s*time|time\s*in\b|sunrise|sunset|calculator|calc|currency|exchange\s*rate|unit\s*convert|radix|binary|hex|octal|rmb|income\s*tax|mortgage|loan|bmi|note|notes|memo|notepad|folder|trash|pin|checklist|table|attachment|bookmark|bookmarks|library|search\s*history|browsing\s*history|history|rss|feed|feeds|news|screen\s*time|mail|email|emails|inbox|unread|reply|gmail|outlook|today|tomorrow|yesterday|weekend|week|morning|afternoon|evening|tonight|plan|busy|free|summary|add|create|delete|remove|complete|undo|cpu|memory|ram|battery|charging|tabs|open\s*tabs|system\s*status)\b/iu;

const SHORT_FOLLOWUP_CONFIRM_RE =
  /^(?:好的|好呀|好滴|行|可以|嗯|嗯嗯|是的|对|没问题|帮我|顺手|打上|补上|勾上|加上|完成吧|打卡吧|改一下|处理吧|yes|sure|ok|okay|please|do it|go ahead)/iu;

const CASUAL_CHITCHAT_QUERY_RE =
  /^(?:你好|您好|嗨|哈喽|嘿|在吗|在不在|早|早呀|早安|午安|晚安|你好呀|晚上好|下午好|早上好|中午好|辛苦了|好累|累死|忙完了|终于忙完|搞定了|下班了|下班啦|休息一下|歇会儿|摸鱼|无聊|聊聊天|陪我聊聊|在干嘛|干嘛呢|谢谢|多谢|感谢|哈哈|哈哈哈|hi|hello|hey|yo|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you)[!！。.~～，,\s]*$/iu;

const CASUAL_MOOD_PHRASE_RE =
  /(?:终于忙完|刚忙完|好累啊|累趴|困死|不想干活|下班啦|总算搞定|休息会儿|歇一会|今天真忙|心情不好|有点焦虑)/iu;

/**
 * 将用户输入划分为三档语境：
 * - workspace：涉及个人记录、时间安排、天气出行、附件提取或上一轮代办承接，保留完整工作区明细与主动信号；
 * - casual：日常寒暄或状态倾诉，折叠冗长平淡明细，但保留完整主动轻推候选信号；
 * - utility：纯知识问答、编程、翻译、写作等正交工具请求，折叠工作区明细且仅放行临期紧急日程（priority >= 95）。
 */
export function classifyUserQueryIntent(
  query: string | undefined,
  options?: { hasAttachments?: boolean; previousAssistantText?: string }
): AiQueryIntentKind {
  if (options?.hasAttachments) return 'workspace';
  if (query === undefined) return 'workspace';
  const trimmed = query.trim();
  if (!trimmed) return 'workspace';

  const charLen = Array.from(trimmed).length;
  if (charLen <= 28 && CASUAL_CHITCHAT_QUERY_RE.test(trimmed)) {
    return 'casual';
  }
  if (WORKSPACE_RELEVANT_QUERY_RE.test(trimmed)) {
    return 'workspace';
  }
  if (charLen <= 18 && SHORT_FOLLOWUP_CONFIRM_RE.test(trimmed)) {
    return 'workspace';
  }
  if (
    charLen <= 24 &&
    options?.previousAssistantText &&
    /(?:帮你|代为|打卡|勾选|完成|改期|日程|待办|习惯)/.test(options.previousAssistantText)
  ) {
    return 'workspace';
  }
  if (charLen <= 36 && CASUAL_MOOD_PHRASE_RE.test(trimmed)) {
    return 'casual';
  }

  return 'utility';
}

export function isWorkspaceRelevantQuery(
  query: string | undefined,
  options?: { hasAttachments?: boolean; previousAssistantText?: string }
): boolean {
  return classifyUserQueryIntent(query, options) === 'workspace';
}

export function buildAssistantContextSnapshot(
  snapshot: AiWorkspaceSnapshot,
  now: Date = new Date(),
  options?: BuildAssistantContextSnapshotOptions
): string {
  const todayKey = getLocalDateKey(now);
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const dateGuide: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = getLocalDateKey(d);
    const tag = i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : `+${i}天`;
    dateGuide.push(`${tag}=${key}(${getWeekdayZh(d)})`);
  }

  const calSummary =
    snapshot.calendars.length > 0
      ? snapshot.calendars
          .map((c) => {
            const flags: string[] = [];
            if (!c.visible) flags.push('隐藏');
            if (c.isSubscription) flags.push('订阅');
            return `${c.id}:${c.name}${flags.length > 0 ? `[${flags.join(',')}]` : ''}`;
          })
          .join(' | ')
      : `${DEFAULT_CALENDAR_ID}:个人`;

  const listSummary =
    snapshot.todoLists.length > 0
      ? snapshot.todoLists.map((l) => `${l.id}:${l.name}(${l.icon})`).join(' | ')
      : `${DEFAULT_TODO_LIST_ID}:提醒事项(list)`;

  const noteFoldersList = snapshot.noteFolders ?? [];
  const noteFolderSummary = [
    `${DEFAULT_NOTE_FOLDER_ID}:备忘录`,
    ...noteFoldersList.map((f) => `${f.id}:${f.name}`),
  ].join(' | ');
  const activeNotesList = snapshot.notes.filter((n) => !isNoteDeleted(n));
  const trashedNotesCount = snapshot.notes.length - activeNotesList.length;

  const petName = typeof snapshot.petName === 'string' ? snapshot.petName.trim() : '';
  const userCallName =
    typeof snapshot.userCallName === 'string' ? snapshot.userCallName.trim() : '';
  const callNameParts: string[] = [];
  const isZh = isZhLang(snapshot.lang);
  if (petName) {
    callNameParts.push(
      isZh ? `你的名字是「${petName}」` : `Your name is "${petName}"`
    );
  }
  if (userCallName) {
    callNameParts.push(
      isZh
        ? `称呼用户为「${userCallName}」`
        : `address the user as "${userCallName}"`
    );
  }
  const callNameLine =
    callNameParts.length > 0
      ? isZh
        ? `专属称呼约定：${callNameParts.join('，')}（自然适量使用，不必每句重复）。`
        : `Preferred names: ${callNameParts.join('; ')} (use naturally and sparingly).`
      : '';

  const previousAssistantText =
    options?.assistantHistory && options.assistantHistory.length > 0
      ? options.assistantHistory[options.assistantHistory.length - 1]
      : undefined;
  const queryIntent = classifyUserQueryIntent(options?.userQuery, {
    hasAttachments: options?.hasAttachments,
    previousAssistantText,
  });
  const includeWorkspaceDetails = queryIntent === 'workspace';

  const countdownEntries = expandCountdownEntries(
    snapshot.countdownWidgets ?? [],
    now,
    snapshot.countdownItems
  );

  const rawProactiveSignals = buildProactiveContextSignals(snapshot, now, {
    assistantHistory: options?.assistantHistory,
    cooldownTurns: options?.cooldownTurns,
    maxSessionMentions: options?.maxSessionMentions,
  });
  const proactiveSignals =
    queryIntent === 'utility'
      ? rawProactiveSignals.filter((s) => s.priority >= 95)
      : rawProactiveSignals;
  const proactiveSignalsBlock =
    proactiveSignals.length > 0
      ? [
          '主动提醒候选信号（已按阈值筛选、会话去重并执行冷却节流；仅在语境适合时于结尾带出最多 1 条，无关问答/单点操作请保持静默）：',
          ...proactiveSignals.map(
            (s) =>
              `- [${s.category}] ${s.text}（${
                s.actionable
                  ? '可顺带半句轻问是否代办，严禁擅自生成操作卡片'
                  : '纯知会信号，点到即止勿反问'
              }）`
          ),
        ]
      : ['主动提醒候选信号：当前无紧急或异常提醒，无关对话请勿主动夹带天气、待办、日历或习惯播报。'];

  if (!includeWorkspaceDetails) {
    return [
      '【当前工作区快照】',
      ...(callNameLine ? [callNameLine] : []),
      `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
      `近8天日期对照：${dateGuide.join('，')}`,
      `可用日历分组：${calSummary}`,
      `可用待办清单：${listSummary}`,
      `可用备忘录文件夹：${noteFolderSummary}`,
      `工作区记录概览：未完成待办 ${snapshot.todos.length} 项、习惯 ${snapshot.habits.length} 项、倒数日 ${countdownEntries.length} 项、备忘录 ${activeNotesList.length} 篇（回收站 ${trashedNotesCount} 篇）（当前输入属于通用问答/创作，明细已折叠以避免干扰；如确需核查个人记录请调用 query_* 只读工具）`,
      ...proactiveSignalsBlock,
    ].join('\n');
  }

  const listNameById = new Map(snapshot.todoLists.map((l) => [l.id, l.name]));
  const todoWidgetsLine =
    (snapshot.todoWidgets?.length ?? 0) > 0
      ? `桌面提醒事项小组件：共 ${snapshot.todoWidgets!.length} 个（${snapshot.todoWidgets!
          .slice(0, 6)
          .map((w) => {
            const label =
              w.filterMode === 'list' && w.listId
                ? `清单:${listNameById.get(w.listId) ?? w.listId}`
                : `视图:${w.smartView ?? 'all'}`;
            return `${w.refId}(${label})`;
          })
          .join(' | ')}）`
      : null;
  const activeTodosSummary =
    snapshot.todos.length > 0
      ? snapshot.todos
          .slice(0, 20)
          .map((t) => {
            const tags: string[] = [];
            const listName = listNameById.get(t.listId ?? '');
            if (listName) tags.push(`清单:${listName}`);
            if (t.dueDate) tags.push(`${t.dueDate}${t.dueTime ? ` ${t.dueTime}` : ''}`);
            if (t.priority && t.priority !== 'none') tags.push(`优先级:${t.priority}`);
            if (t.flagged) tags.push('旗标');
            if (t.repeat && t.repeat !== 'none') tags.push(`重复:${t.repeat}`);
            if (t.icon) tags.push(`图标:${t.icon}`);
            if (t.color) tags.push(`颜色:${t.color}`);
            if (t.parentId) tags.push(`子任务(父:${t.parentId})`);
            return `[${t.id}] ${t.title}${tags.length > 0 ? ` (${tags.join(' | ')})` : ''}`;
          })
          .join('\n')
      : '（暂无未完成待办）';

  const habitsSummary =
    snapshot.habits.length > 0
      ? snapshot.habits
          .slice(0, 15)
          .map((h) => {
            const doneToday = (h.completedDates ?? []).includes(todayKey);
            const scheduledToday = isHabitScheduledToday(h, now);
            const statusLabel = doneToday
              ? '今日已打卡'
              : scheduledToday
              ? '今日未打卡'
              : '非今日排期';
            return `[${h.id}] ${h.title} (${statusLabel})`;
          })
          .join('\n')
      : '（暂无习惯）';

  const weatherLine = buildWeatherSummaryLine(snapshot, now.getTime());
  const worldClockCitiesList = snapshot.worldClockCities ?? [];
  const clockWidgetsList = snapshot.clockWidgets ?? [];
  const worldClockLine =
    snapshot.worldClockCities !== undefined || clockWidgetsList.length > 0
      ? `世界时钟概览：${
          worldClockCitiesList.length > 0
            ? worldClockCitiesList
                .slice(0, 12)
                .map((c) => `${c.cityLabel}(${c.cityId})`)
                .join('、')
            : '空'
        }（共 ${worldClockCitiesList.length} 城；桌面时钟小组件 ${clockWidgetsList.length} 个；详情与换算请调用 query_world_clocks / convert_world_time）`
      : null;
  const calcWidgetsList = snapshot.calculatorWidgets ?? [];
  const primaryCalcData = calcWidgetsList[0]?.data ?? snapshot.standaloneCalculatorData;
  const calculatorLine =
    snapshot.calculatorWidgets !== undefined || snapshot.standaloneCalculatorData !== undefined
      ? `计算器概览：桌面小组件 ${calcWidgetsList.length} 个${
          primaryCalcData
            ? `（当前模式 ${primaryCalcData.mode ?? 'calc'}${primaryCalcData.scientific ? '/科学' : ''}，角度 ${primaryCalcData.angleUnit ?? 'deg'}${primaryCalcData.activeTool ? `，工具 ${primaryCalcData.activeTool}` : ''}，历史 ${primaryCalcData.history?.length ?? 0} 条）`
            : ''
        }（查询详情、全部计算换算、控制与删除历史请调用 query_calculator / evaluate_calculator / convert_calculator_* / calculate_calculator_* / *_calculator_history / update_calculator_state / focus_calculator）`
      : null;
  const rssWidgets = snapshot.rssWidgets ?? [];
  const rssSummaryLine =
    rssWidgets.length > 0
      ? `桌面 RSS 订阅源（${rssWidgets.length}个）：${rssWidgets
          .slice(0, 8)
          .map((r) => r.data.title || r.data.feedUrl)
          .join(' | ')}`
      : null;
  const bookmarkCount = snapshot.bookmarks?.length ?? 0;
  const bookmarkSummaryLine =
    snapshot.bookmarks !== undefined
      ? `桌面/Dock 书签总数：${bookmarkCount} 个（可通过 query_bookmarks 按关键词检索）`
      : null;
  const libraryEntries = snapshot.libraryEntries ?? [];
  const libraryCategoryCount = new Set(libraryEntries.map((e) => e.categoryId)).size;
  const librarySummaryLine =
    snapshot.libraryEntries !== undefined
      ? `资源库（App Library）概览：共 ${libraryEntries.length} 个标签、${libraryCategoryCount} 个分类（可通过 query_library 查询并复用 add_bookmark/create_bookmark_folder 放到桌面或 Dock）`
      : null;
  const searchHistoryCount = snapshot.searchHistory?.length ?? 0;
  const searchHistorySummaryLine =
    snapshot.searchHistory !== undefined
      ? `桌面搜索小组件历史记录：共 ${searchHistoryCount} 条（可通过 query_search_history 按关键词检索）`
      : null;
  const screenTimeLine = snapshot.screenTime?.hasPerm
    ? `今日屏幕使用统计：共访问 ${snapshot.screenTime.totalVisits} 次，涉及 ${snapshot.screenTime.uniqueDomains} 个站点${
        typeof snapshot.screenTime.deltaPercent === 'number'
          ? `（较昨日 ${snapshot.screenTime.deltaPercent >= 0 ? '+' : ''}${snapshot.screenTime.deltaPercent}%）`
          : ''
      }`
    : null;
  const mailStatusLine = snapshot.mailStatus
    ? `已连接邮箱状态：Gmail ${snapshot.mailStatus.gmailConnected ? '已连接' : '未连接'} / Outlook ${
        snapshot.mailStatus.outlookConnected ? '已连接' : '未连接'
      }（可通过 query_emails / read_email 查询；回复与移入回收站均需用户卡片确认）`
    : null;

  const noteFolderNameMap = new Map<string, string>();
  noteFolderNameMap.set(DEFAULT_NOTE_FOLDER_ID, '备忘录');
  for (const f of noteFoldersList) noteFolderNameMap.set(f.id, f.name);
  const recentNotesSummary =
    activeNotesList.length > 0
      ? [...activeNotesList]
          .sort((a, b) => {
            if (Boolean(b.pinned) !== Boolean(a.pinned)) {
              return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
            }
            return getNoteTime(b) - getNoteTime(a);
          })
          .slice(0, 10)
          .map((n) => {
            const { title } = extractNoteTitleAndPreview(n);
            const tags: string[] = [];
            tags.push(`文件夹:${noteFolderNameMap.get(getNoteFolderId(n)) ?? '备忘录'}`);
            if (n.pinned) tags.push('置顶');
            if (noteHasChecklist(n)) tags.push('清单');
            if (noteHasTable(n)) tags.push('表格');
            if (noteHasAttachment(n)) tags.push(`附件:${n.attachments!.length}`);
            return `[${n.id}] ${title} (${tags.join(' | ')})`;
          })
          .join('\n')
      : '（暂无备忘录）';

  const carouselWidgetCount = (snapshot.countdownWidgets ?? []).filter(
    (c) => c.data.mode === 'date' && !c.data.pinnedDateId
  ).length;
  const countdownSummary =
    countdownEntries.length > 0
      ? [
          ...(carouselWidgetCount > 0
            ? [
                `（桌面现有 ${carouselWidgetCount} 个全部/轮播倒数日小组件，会自动轮播展示所有未单独固定的目标日）`,
              ]
            : []),
          ...countdownEntries.slice(0, 15).map((entry) => {
            if (entry.mode === 'date') {
              const target = entry.targetDate || '';
              const leftText =
                entry.daysLeft === null
                  ? ''
                  : entry.daysLeft > 0
                  ? `，还有${entry.daysLeft}天`
                  : entry.daysLeft === 0
                  ? `，就是今天`
                  : `，已过去${Math.abs(entry.daysLeft)}天`;
              const repeatTag = entry.repeat === 'yearly' ? '，每年重复' : '';
              const displayTag =
                entry.desktopDisplay === 'pinned'
                  ? '，桌面:独立固定小组件'
                  : entry.desktopDisplay === 'carousel'
                  ? '，桌面:在全部/轮播小组件内'
                  : entry.desktopDisplay === 'none'
                  ? '，桌面:未放置'
                  : '';
              return `[${entry.refId}] ${entry.title} (目标日期: ${target || '未设置'}${repeatTag}${leftText}${displayTag})`;
            }
            const mins = Math.round(Math.max(60, entry.durationSec ?? 1500) / 60);
            return `[${entry.refId}] ${entry.title} (计时器: ${mins}分钟)`;
          }),
        ].join('\n')
      : '（暂无倒数日小组件）';

  return [
    '【当前工作区快照】',
    ...(callNameLine ? [callNameLine] : []),
    `当前本地时间：${todayKey} ${getWeekdayZh(now)} ${nowTime}`,
    `近8天日期对照：${dateGuide.join('，')}`,
    ...(weatherLine ? [weatherLine] : []),
    ...(worldClockLine ? [worldClockLine] : []),
    ...(calculatorLine ? [calculatorLine] : []),
    ...(rssSummaryLine ? [rssSummaryLine] : []),
    ...(bookmarkSummaryLine ? [bookmarkSummaryLine] : []),
    ...(librarySummaryLine ? [librarySummaryLine] : []),
    ...(searchHistorySummaryLine ? [searchHistorySummaryLine] : []),
    ...(screenTimeLine ? [screenTimeLine] : []),
    ...(mailStatusLine ? [mailStatusLine] : []),
    `可用日历分组：${calSummary}`,
    ...(todoWidgetsLine ? [todoWidgetsLine] : []),
    `可用待办清单：${listSummary}`,
    `可用备忘录文件夹：${noteFolderSummary}（有效 ${activeNotesList.length} 篇，最近删除 ${trashedNotesCount} 篇；读取全文请调用 read_note）`,
    `当前未完成待办（共 ${snapshot.todos.length} 项，快照最多显示前 20 条；更多请调用 query_todos 分页或 summarize_todos 统计）：`,
    activeTodosSummary,
    '最近备忘录（置顶优先，最多显示10篇）：',
    recentNotesSummary,
    '当前习惯列表：',
    habitsSummary,
    '当前桌面倒数日小组件：',
    countdownSummary,
    ...proactiveSignalsBlock,
    ...(snapshot.lang !== 'zh-CN'
      ? [
          '',
          `Reply language priority: (1) explicit language of the user's latest message; (2) for ultra-short/ambiguous inputs ("ok", "thx", emoji, bare URL), keep the current conversation's language; (3) otherwise default to ${getLangOption(snapshot.lang).promptName} (${getLangOption(snapshot.lang).nativeLabel}). Do NOT fall back to Simplified Chinese.`,
        ]
      : []),
  ].join('\n');
}

export function buildAssistantSystemPrompt(
  snapshot: AiWorkspaceSnapshot,
  options?: { now?: Date; jsonFallbackMode?: boolean }
): string {
  const staticPrompt = buildAssistantStaticSystemPrompt({
    jsonFallbackMode: options?.jsonFallbackMode,
    lang: snapshot.lang,
  });
  const contextSnapshot = buildAssistantContextSnapshot(snapshot, options?.now ?? new Date());
  return `${staticPrompt}\n\n${contextSnapshot}`;
}

/**
 * 按固定批次裁剪历史消息窗口，避免每新增一条消息就左移前缀导致服务端前缀缓存失效。
 */
export function selectStableHistoryWindow<T extends { role: 'user' | 'assistant' }>(
  history: T[],
  maxMessages = 20,
  batchStep = 8
): T[] {
  if (history.length <= maxMessages) return history;
  const overflow = history.length - maxMessages;
  const safeStep = Math.max(2, batchStep);
  let dropCount = Math.ceil(overflow / safeStep) * safeStep;
  if (dropCount >= history.length) {
    dropCount = Math.max(0, history.length - 1);
  }
  while (dropCount > 0 && dropCount < history.length && history[dropCount]?.role !== 'user') {
    dropCount -= 1;
  }
  return history.slice(dropCount);
}
