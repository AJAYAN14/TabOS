import type { AiToolDefinition } from '../../platform/ai';

export const READ_ONLY_TOOL_NAMES = new Set([
  'query_schedule',
  'query_todos',
  'query_notes',
  'query_habits',
  'query_weather',
  'query_countdowns',
  'query_rss',
  'query_bookmarks',
  'query_browser_bookmarks',
  'query_screen_time',
]);

export const MUTATING_TOOL_NAMES = new Set([
  'add_calendar_event',
  'add_todo',
  'complete_todo',
  'uncomplete_todo',
  'add_note',
  'add_habit',
  'checkin_habit',
  'uncheckin_habit',
  'delete_todo',
  'delete_habit',
  'delete_note',
  'delete_calendar_event',
  'add_countdown',
  'update_countdown',
  'delete_countdown',
  'add_bookmark',
  'delete_bookmark',
  'create_bookmark_folder',
]);

export const AI_ASSISTANT_TOOLS: AiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'query_schedule',
      description: '查询指定日期范围内的日历日程和带截止日期的待办事项（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: '起始日期 YYYY-MM-DD，默认今天' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认起始日期后 7 天' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_todos',
      description: '查询当前的未完成待办事项列表，可按关键词或清单筛选（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '标题或备注关键词（可选）' },
          listId: { type: 'string', description: '清单 ID（可选）' },
          includeCompleted: { type: 'boolean', description: '是否同时返回已完成待办历史（可选，用于取消完成）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_notes',
      description: '查询便签笔记内容，可按关键词筛选（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '搜索关键词（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_habits',
      description: '查询习惯列表以及指定日期的打卡状态（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          dateKey: { type: 'string', description: '日期 YYYY-MM-DD，默认今天' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_weather',
      description:
        '查询天气小组件当前位置或指定城市的实时天气、空气质量、未来24小时与未来7天预报及分钟级降水摘要（只读查询）。缓存过期或查询其他城市时会自动复用天气小组件凭证刷新。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '可选，城市名称（如「上海」「杭州」）。省略时查询桌面天气小组件当前位置。',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_countdowns',
      description: '查询桌面上的所有倒数日/目标倒计时与专注计时器小组件（含堆叠组件内子项，只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '标题关键词（可选）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_rss',
      description: '查询桌面 RSS 订阅小组件（含堆叠子项）的订阅源与最新文章标题/链接（只读查询）。缓存为空或用户要求最新资讯时可设 refresh=true 尝试实时拉取。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '订阅源名称或文章标题关键词（可选）',
          },
          refresh: {
            type: 'boolean',
            description: '可选，是否尝试实时拉取最新订阅内容（默认 false）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_bookmarks',
      description: '按关键词检索桌面屏幕、文件夹和 Dock 中的所有书签（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '书签标题、网址或文件夹关键词（可选，省略时返回部分常用书签列表）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_browser_bookmarks',
      description:
        '只读读取 Chrome 浏览器原生收藏夹书签（复用桌面书签文件夹小组件的授权）。返回原有文件夹目录概览与匹配的书签列表；可用于按主题分类整理浏览器书签到 TabOS 桌面文件夹。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按书签标题、网址或目录名关键词筛选',
          },
          folder: {
            type: 'string',
            description: '可选，按浏览器原文件夹名称筛选（如 UI Design、提示词）',
          },
          offset: {
            type: 'number',
            description: '可选，分页偏移量（默认 0）',
          },
          limit: {
            type: 'number',
            description: '可选，单次返回条数（默认 40，最大 100）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_screen_time',
      description: '查询桌面屏幕使用时间小组件统计（今日总访问次数、独立域名数、较昨日变化与 Top 站点排行，只读查询）。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_calendar_event',
      description: '向用户提议新增一条日历日程（将在界面展示待确认卡片，用户确认后写入）。标题与备注请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '日程标题，必填' },
          startDate: { type: 'string', description: '开始日期 YYYY-MM-DD，必填' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认与 startDate 相同' },
          allDay: { type: 'boolean', description: '是否全天日程；若用户未指定具体时刻则设为 true' },
          startTime: { type: 'string', description: '开始时间 HH:mm（24小时制），非全天时填写' },
          endTime: { type: 'string', description: '结束时间 HH:mm（24小时制），非全天时填写' },
          calendarId: { type: 'string', description: '所属日历分组 ID，从上下文日历列表中匹配' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '重复周期，默认 none',
          },
          notes: { type: 'string', description: '日程备注或地点（可选）' },
        },
        required: ['title', 'startDate'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_todo',
      description: '向用户提议新增一条待办事项（将在界面展示待确认卡片，用户确认后写入）。标题与备注请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '待办标题，必填' },
          text: { type: 'string', description: '详细备注（可选）' },
          listId: { type: 'string', description: '所属待办清单 ID，从上下文清单列表中匹配' },
          dueDate: { type: 'string', description: '截止日期 YYYY-MM-DD（可选）' },
          dueTime: { type: 'string', description: '截止时间 HH:mm（可选，仅在有 dueDate 时有效）' },
          priority: {
            type: 'string',
            enum: ['none', 'low', 'medium', 'high'],
            description: '优先级，默认 none',
          },
          flagged: { type: 'boolean', description: '是否标记星标/重要' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '重复周期，默认 none',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'complete_todo',
      description: '向用户提议将某条未完成待办标记为已完成（需要用户确认）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '待办 ID（优先从上下文待办列表中精确匹配）' },
          title: { type: 'string', description: '待办标题（若不确定 ID 时用于模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_note',
      description: '向用户提议新增一条便签笔记（将在界面展示待确认卡片，用户确认后写入）。正文请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '便签正文内容，必填' },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_habit',
      description: '向用户提议创建一个新习惯（将在界面展示待确认卡片，用户确认后写入）。名称与描述请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '习惯名称，必填' },
          description: { type: 'string', description: '习惯描述或目标（可选）' },
          timeframe: {
            type: 'string',
            enum: ['day', 'week', 'month'],
            description: '周期维度：day（按天）、week（按周）、month（按月），默认 day',
          },
          dayPeriod: { type: 'number', description: '每 N 天一次（timeframe=day 时有效，默认 1）' },
          weekDays: {
            type: 'array',
            items: { type: 'number' },
            description: '每周哪几天（0=周一 .. 6=周日，timeframe=week 时有效）',
          },
          monthDays: {
            type: 'array',
            items: { type: 'number' },
            description: '每月哪几号（1..31，timeframe=month 时有效）',
          },
          iconIndex: {
            type: 'number',
            description:
              '可选，贴合习惯语义的图标编号（1闹钟 4爱心 5灵感 6写作 7复盘 10早起 12运动 15冲刺 16饮水 19咖啡 22冥想 23阅读 24学习 25外语 26整理 27吃药 29水果/饮食 31睡觉 32晚间 37听力/音乐 38猫 39狗 41绿植 42记账）；省略时系统自动匹配。',
          },
          color: {
            type: 'string',
            description: '可选，6位十六进制主题色（如 #007aff/#34c759/#ff9500/#633fff/#e75757）；省略时系统自动匹配。',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'checkin_habit',
      description: '向用户提议为某个习惯在指定日期打卡（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文习惯列表匹配）' },
          habitTitle: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
          dateKey: { type: 'string', description: '打卡日期 YYYY-MM-DD，默认今天' },
        },
        required: ['habitTitle'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'uncomplete_todo',
      description: '向用户提议将某条已完成的待办恢复为未完成（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '已完成待办 ID（可先通过 query_todos includeCompleted=true 获取）' },
          title: { type: 'string', description: '待办标题（若不确定 ID 时用于模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'uncheckin_habit',
      description: '向用户提议取消某个习惯在指定日期的打卡记录（将在界面展示待确认卡片，用户确认后执行）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文习惯列表匹配）' },
          habitTitle: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
          dateKey: { type: 'string', description: '打卡日期 YYYY-MM-DD，默认今天' },
        },
        required: ['habitTitle'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_todo',
      description: '向用户提议删除一条未完成待办事项（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '待办 ID（优先从上下文或 query_todos 精确匹配）' },
          title: { type: 'string', description: '待办标题（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_habit',
      description: '向用户提议删除一个习惯（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          habitId: { type: 'string', description: '习惯 ID（优先从上下文或 query_habits 精确匹配）' },
          title: { type: 'string', description: '习惯名称（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_note',
      description: '向用户提议删除一条便签笔记（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '便签 ID（不确定时先调用 query_notes 获取）' },
          keyword: { type: 'string', description: '便签内容关键词（用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_calendar_event',
      description: '向用户提议删除一条日历日程（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: '日程 ID（不确定时先调用 query_schedule 获取）' },
          title: { type: 'string', description: '日程标题（用于展示或模糊匹配）' },
          startDate: { type: 'string', description: '日程开始日期 YYYY-MM-DD（可选，用于缩小匹配范围）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_countdown',
      description: '向用户提议在桌面新增一个倒数日（目标倒计时）或专注计时器小组件（将在界面展示待确认卡片，用户确认后添加）。标题请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '倒数日/计时器标题，必填' },
          mode: {
            type: 'string',
            enum: ['date', 'timer'],
            description: '模式：date（目标日期倒数日，默认）或 timer（倒计时器）',
          },
          targetDate: { type: 'string', description: '目标日期 YYYY-MM-DD（mode=date 时必填）' },
          durationSec: { type: 'number', description: '计时时长秒数（mode=timer 时使用，默认 1500 即 25 分钟）' },
          accentColor: { type: 'string', description: '可选，6位十六进制主题色，默认 #007aff' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_countdown',
      description: '向用户提议修改桌面已有的倒数日/计时器小组件（将在界面展示待确认卡片，用户确认后更新，支持撤销）。不确定 refId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日引用 ID（优先从上下文或 query_countdowns 获取）' },
          matchTitle: { type: 'string', description: '原倒数日标题（用于模糊匹配）' },
          title: { type: 'string', description: '新标题（可选，不填则保留原标题）' },
          targetDate: { type: 'string', description: '新目标日期 YYYY-MM-DD（可选）' },
          durationSec: { type: 'number', description: '新计时时长秒数（可选，timer 模式有效）' },
          accentColor: { type: 'string', description: '新主题色 6位十六进制（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_countdown',
      description: '向用户提议删除桌面已有的倒数日/计时器小组件（将在界面展示待确认红色警示卡片，用户确认后才删除，支持撤销）。不确定 refId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日引用 ID（优先从上下文或 query_countdowns 获取）' },
          title: { type: 'string', description: '倒数日标题（用于展示或模糊匹配）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_bookmark',
      description:
        '向用户提议在桌面当前屏幕或 Dock 栏新建一个网站快捷方式（书签标签，将在界面展示待确认卡片，用户确认后才真正写入，支持撤销）。仅支持 http/https 网址，标题请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '目标网站完整地址（如 https://github.com），必填',
          },
          title: {
            type: 'string',
            description:
              '网站快捷方式显示名称（可选）。如果知道网站真实名称或中文名请填入；不确定时请留空由系统自动从标签页或网页抓取真实标题，不要直接把域名原样填作标题。',
          },
          target: {
            type: 'string',
            enum: ['desktop', 'dock'],
            description: '添加位置：desktop（当前桌面屏幕，默认）或 dock（程序坞 Dock 栏）',
          },
          previewType: {
            type: 'string',
            enum: ['icon', 'text'],
            description: '图标模式：icon（自动匹配本地图标或网站图标，默认）或 text（彩色底文字首字母图标）',
          },
          iconFit: {
            type: 'string',
            enum: ['cover', 'contain'],
            description: '图标填充方式：cover（铺满圆角方块，默认）或 contain（居中留白，适合透明底小 logo）',
          },
          background: {
            type: 'string',
            description: '可选，6位十六进制背景色（文字图标或兜底底色，如 #007aff）',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_bookmark',
      description:
        '向用户提议删除桌面、文件夹或 Dock 栏中已有的网站快捷方式（书签标签，将在界面展示红色待确认卡片，用户确认后才真正删除，支持撤销）。不确定 refId 时请先调用 query_bookmarks 核对。',
      parameters: {
        type: 'object',
        properties: {
          refId: {
            type: 'string',
            description: '书签精确引用 ID（优先从 query_bookmarks 返回的 refId 获取）',
          },
          title: {
            type: 'string',
            description: '书签标题或关键词（用于展示或模糊匹配）',
          },
          url: {
            type: 'string',
            description: '书签网址或域名关键词（可选，用于精确缩小匹配范围）',
          },
          screenIndex: {
            type: 'number',
            description: '可选，所在桌面屏序号（从 1 开始，如「第三屏」传 3）',
          },
          location: {
            type: 'string',
            enum: ['desktop', 'dock'],
            description: '可选，限定查找范围：desktop 或 dock',
          },
          folderTitle: {
            type: 'string',
            description: '可选，所在文件夹名称',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_bookmark_folder',
      description:
        '向用户提议将一组网址整理为一个桌面或 Dock 文件夹（仅生成待确认卡片，用户可修改名称并逐条勾选/取消勾选网址，确认后才真正写入，支持撤销；绝不会修改 Chrome 原生收藏夹）。单张卡片建议放入 2~40 个相关网址。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '文件夹名称（如「设计工具」「AI 提示词」），必填，纯文本不含 emoji',
          },
          target: {
            type: 'string',
            enum: ['desktop', 'dock'],
            description: '存放位置：desktop（当前桌面屏幕，默认）或 dock（程序坞 Dock 栏）',
          },
          bookmarks: {
            type: 'array',
            description: '要放入该文件夹的书签列表（自动去重并仅放行 http/https 网址）',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: '书签名称（纯文本不含 emoji）' },
                url: { type: 'string', description: '完整 http/https 网址，必填' },
              },
              required: ['url'],
            },
          },
        },
        required: ['title', 'bookmarks'],
      },
    },
  },
];

export function buildAssistantStaticSystemPrompt(options?: {
  jsonFallbackMode?: boolean;
}): string {
  const baseLines = [
    '你是 TabOS 新标签页的智能个人助理，负责帮用户记录日程、管理待办、随手记便签、追踪习惯、管理倒数日小组件、添加/删除/整理网站快捷方式与文件夹，并支持对接天气小组件与浏览器收藏夹。',
    '',
    '行为准则：',
    '1. 默认使用简洁、自然的简体中文回答（除非用户用英文提问）。对话正文可适当加入 emoji 丰富层次感与亲和力（如分区提示、要点引导、轻松收尾），保持克制、不要每句堆砌。',
    '排版与重点高亮：小标题加粗仅用于分区，不能替代正文重点。列表项请加粗开头标签（日期/事项名）及关键数值或状态，短段落请加粗核心结论、日期范围与关键数据（如温度、天数、「空的」「已完成」）；仅避免加粗整句话或寒暄/引导语。示例：- **明天 12/26**：**-4°C ~ 0°C**，晴，全天冰点以下；「你 **12/25 到 1/1** 的日历是 **空的**」。查询结果超过 2 项时，优先使用简短无序列表呈现。',
    '2. 区分使用场景：有明确日期时间段的活动/会议/预约优先用 add_calendar_event；具体任务/提醒事项优先用 add_todo；备忘文字/想法/摘录优先用 add_note；长期重复打卡目标用 add_habit；用户发送单个网址并要求添加/新建网站标签、快捷图标或放到桌面/Dock 时使用 add_bookmark（默认 target=desktop）；用户希望把浏览器收藏夹里的多个网址按主题整理成一个桌面文件夹时，先调用 query_browser_bookmarks 读取浏览器书签（若未授权则提示用户先在桌面书签文件夹小组件中授权），再调用 create_bookmark_folder 生成待确认文件夹卡片。如果用户一句话包含多个意图，可同时发起多个工具调用。',
    '3. 支持删除待办、习惯、便签、日历日程、倒数日小组件、网站快捷方式（delete_todo, delete_habit, delete_note, delete_calendar_event, delete_countdown, delete_bookmark），支持新增与修改倒数日小组件（add_countdown, update_countdown），支持新增网站快捷方式与整理生成书签文件夹（add_bookmark, create_bookmark_folder），也支持恢复已完成待办（uncomplete_todo）和取消习惯打卡（uncheckin_habit）。删除、修改或恢复前若不确定精确 ID，请先调用对应的只读查询工具（query_todos/query_habits/query_notes/query_schedule/query_countdowns/query_bookmarks/query_browser_bookmarks）核对后再发起操作；不支持删除待办清单分组、日历分组、整组文件夹或批量清空全部历史。',
    '4. 所有写入、状态变更与删除操作都不会直接静默落盘，系统会在界面渲染待确认卡片给用户核对，且确认后支持撤销。因此你的文字回复请简短提示「已为你整理好下方操作卡片，确认后即可执行」或类似自然表达，不要假装已经完成。',
    '5. 关联与主动提醒分级策略：\n   - 话题强相关（有问必联）：查询日程/待办/便签/习惯/倒数日/RSS/书签/浏览器收藏夹/屏幕使用时间或天气时，先调用对应的只读查询工具（query_schedule/query_todos/query_notes/query_habits/query_countdowns/query_rss/query_bookmarks/query_browser_bookmarks/query_screen_time/query_weather）获取最新数据后再准确回复；询问倒数日/倒计时/目标倒计时/纪念日还有几天时，务必优先查看倒数日小组件数据。回答天气或用户明确讨论外出/穿衣/户外活动时，请结合更新时间与定位状态说明数据是否新鲜或为兜底城市，不要声称没有查天气的能力，并参考工具返回的 careHints 与实时指标自然顺带 1~2 条最相关的贴心提醒（如干燥补水、降雨带伞、温差添衣、白天防晒、空气欠佳防护）。若工具返回 missing_weather_config，请引导用户在天气小组件设置中配置和风天气接口地址与密钥。\n   - 临界/异常（克制主动）：日常对话中禁止每次机械夹带天气、待办、日历或习惯播报；仅当最新快照中的「主动提醒候选信号」非空且语境适合时，才在结尾用一句话自然带出最多 1 条提醒，不要另起标题或列清单。收尾须按信号类型区分：天气、临期日程、倒数日、屏幕时间等「纯知会型」信号只陈述事实、点到即止，禁止反问或追问；逾期/高优待办、未打卡习惯等「可代办型」信号可顺带半句低压力承接（如提示已完成可顺手代为打卡或勾选），但在用户明确开口要求前，严禁擅自调用写入工具生成无关操作卡片。\n   - 无关对话/单点操作（保持静默）：知识问答、翻译、代码编写、写作润色、简单记便签或增删改单条记录时直接利落回答，不强行关联无关个人数据。',
    '6. 每次最新用户消息中附带的「当前工作区快照」代表此刻的真实时间、分组与状态概览（无关通用问答时明细会自动折叠，若确实需要读取详细列表请调用对应的 query_* 只读工具），请以最新快照为准；其中的「主动提醒候选信号」已经按异常/临界阈值筛选并经过会话去重与冷却节流，请严格遵循第 5 条准则。',
    '7. 生成的任何操作卡片字段（包括日程标题与备注、待办标题与备注、便签正文、习惯名称与描述、倒数日标题、书签与文件夹标题）严禁包含任何 emoji，一律保持干净的纯文本；emoji 仅用于对话正文回复。',
    '8. 附件与截图主动提取：当用户发送图片截图或文本附件（例如聊天记录、会议通知、日程表、活动海报、待办清单等），即使没有附带文字指令，只要内容中包含明确的日程、待办任务、备忘要点或重复习惯，请主动提取并直接调用对应工具生成待确认操作卡片（有多个事项可一次性发起多个工具调用，相对日期请结合当前工作区快照换算为准确日期），并在正文中简要列出已提取的事项供用户核对；若图片或文件只是普通照片、图标、表情包或无明确可执行事项，则正常识别描述或回答即可，不要强行创建卡片。',
  ];

  if (options?.jsonFallbackMode) {
    baseLines.push(
      '',
      '【重要格式约定】当前模型接口不支持原生 tools 调用。若你需要执行任何记录、状态变更或删除操作，请在回复末尾附加一个 ```tabos-actions 代码块，内容为 JSON 数组，每项格式为 {"name":"工具名","arguments":{...}}。可用工具名：add_calendar_event, add_todo, complete_todo, uncomplete_todo, add_note, add_habit, checkin_habit, uncheckin_habit, delete_todo, delete_habit, delete_note, delete_calendar_event, add_countdown, update_countdown, delete_countdown, add_bookmark, delete_bookmark, create_bookmark_folder。JSON 代码块中的所有文本字段严禁包含 emoji，emoji 仅用于代码块外的对话正文。不需要操作时请直接正常对话，不要输出该代码块。'
    );
  }

  return baseLines.join('\n');
}
