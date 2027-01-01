import { getLangOption, type SupportedLang } from '../../i18n/types';
import type { AiToolDefinition } from '../../platform/ai';

export const READ_ONLY_TOOL_NAMES = new Set([
  'query_schedule',
  'summarize_schedule',
  'query_calendar_notifications',
  'find_free_slots',
  'query_holidays',
  'query_todos',
  'summarize_todos',
  'query_notes',
  'read_note',
  'read_note_attachment',
  'query_habits',
  'query_weather',
  'query_world_clocks',
  'convert_world_time',
  'query_calculator',
  'evaluate_calculator',
  'convert_calculator_currency',
  'convert_calculator_unit',
  'convert_calculator_radix',
  'convert_calculator_amount_words',
  'calculate_calculator_tax',
  'calculate_calculator_mortgage',
  'calculate_calculator_bmi',
  'query_countdowns',
  'query_rss',
  'query_bookmarks',
  'query_library',
  'query_browser_bookmarks',
  'query_browser_history',
  'query_browser_tabs',
  'query_search_history',
  'query_screen_time',
  'query_system_status',
  'query_emails',
  'read_email',
  'read_thread',
  'list_mail_folders',
  'list_mail_filters',
]);

export const MUTATING_TOOL_NAMES = new Set([
  'add_calendar_event',
  'update_calendar_event',
  'batch_update_calendar_events',
  'batch_delete_calendar_events',
  'reschedule_calendar_events',
  'plan_time_blocks',
  'respond_calendar_notification',
  'manage_calendar_groups',
  'focus_calendar',
  'update_calendar_widget',
  'export_calendar_ics',
  'remove_calendar_event_attachment',
  'add_calendar',
  'update_calendar',
  'delete_calendar',
  'update_calendar_prefs',
  'subscribe_calendar',
  'refresh_calendar_subscriptions',
  'add_todo',
  'update_todo',
  'batch_update_todos',
  'batch_complete_todos',
  'batch_delete_todos',
  'reschedule_todos',
  'duplicate_todo',
  'reorder_todos',
  'focus_todo',
  'update_todo_widget',
  'complete_todo',
  'uncomplete_todo',
  'add_todo_list',
  'update_todo_list',
  'delete_todo_list',
  'delete_todo_history',
  'clear_todo_history',
  'add_note',
  'update_note',
  'append_note',
  'toggle_checklist_item',
  'move_note',
  'pin_note',
  'duplicate_note',
  'restore_note',
  'permanently_delete_note',
  'empty_notes_trash',
  'add_note_folder',
  'rename_note_folder',
  'delete_note_folder',
  'batch_move_notes',
  'batch_delete_notes',
  'batch_pin_notes',
  'pin_note_to_widget',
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
  'pin_countdown_widget',
  'add_bookmark',
  'delete_bookmark',
  'create_bookmark_folder',
  'add_weather_city',
  'remove_weather_city',
  'add_world_clock_city',
  'remove_world_clock_city',
  'batch_remove_world_clock_cities',
  'reorder_world_clock_cities',
  'update_clock_widget',
  'focus_world_clock',
  'add_calculator_history',
  'update_calculator_state',
  'delete_calculator_history',
  'batch_delete_calculator_history',
  'clear_calculator_history',
  'focus_calculator',
  'reply_email',
  'trash_email',
  'mark_emails_read',
  'batch_trash_emails',
  'send_email',
  'archive_emails',
  'star_email',
  'restore_email',
  'create_draft',
  'forward_email',
  'mark_spam',
  'move_email',
  'block_sender',
  'unsubscribe_email',
]);

export const AI_ASSISTANT_TOOLS: AiToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'query_schedule',
      description:
        '查询指定日期范围内的日历日程（含完整地点/链接/提醒/行程时间/忙碌状态/附件元信息/重复例外日期/关联待办ID）、带截止日期的待办事项、日程时间冲突、统计摘要（数量/总时长）以及区间内的法定节假日与调休补班（只读查询，支持分页，单次最多跨 366 天）。',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: '起始日期 YYYY-MM-DD，默认今天' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认起始日期后 7 天' },
          calendarId: { type: 'string', description: '可选，按日历分组 ID 或名称筛选' },
          keyword: { type: 'string', description: '可选，按日程标题、地点或备注关键词筛选' },
          includeHidden: { type: 'boolean', description: '可选，是否包含已隐藏的日历分组（默认 false）' },
          offset: { type: 'number', description: '可选，分页偏移量（默认 0）' },
          limit: { type: 'number', description: '可选，单次返回条数（默认 60，最大 200）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'summarize_schedule',
      description:
        '对任意日期范围（支持月度/季度/全年最多 366 天）做日历日程聚合统计，返回总场次、总时长、按日历分组时长分布、按月份分布、最忙日期 Top 5 与冲突总数（只读查询，无 60 条截断限制）。适合复盘、月报/年报。',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: '起始日期 YYYY-MM-DD，默认本月 1 号' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认起始日期后 30 天' },
          includeHidden: { type: 'boolean', description: '可选，是否包含已隐藏的日历分组（默认 false）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_calendar_notifications',
      description: '查询日历通知收件箱中的邀请、变更与提醒通知（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['all', 'pending', 'accepted', 'tentative', 'declined', 'acknowledged'],
            description: '可选，按状态筛选（默认 all）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_free_slots',
      description:
        '计算指定日期范围内每天工作时间段中的连续空闲时段（自动剔除 status=busy 的时段日程及可选行程时间，并标记周末/节假日/调休补班；只读查询）。适合回答「什么时候有空」「帮我找 2 小时会议时间」「Time Blocking 排期」。',
      parameters: {
        type: 'object',
        properties: {
          startDate: { type: 'string', description: '起始日期 YYYY-MM-DD，默认今天' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认起始日期后 6 天（最多跨 92 天）' },
          minDurationMinutes: { type: 'number', description: '可选，最小连续空闲时长（分钟，默认 30）' },
          dayStartHour: { type: 'number', description: '可选，每天开始小时（0-23，默认读取日历偏好或 9）' },
          dayEndHour: { type: 'number', description: '可选，每天结束小时（1-24，默认读取日历偏好或 18）' },
          includeTravelTime: { type: 'boolean', description: '可选，是否将行程时间计入占用（默认 true）' },
          includeTodos: { type: 'boolean', description: '可选，是否将带具体截止时间的待办也计入占用（默认 false）' },
          skipOffDays: { type: 'boolean', description: '可选，是否跳过周末与法定休假日（保留调休补班日，默认 false）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_holidays',
      description:
        '查询指定年份的日历法定节假日与调休补班安排（只读查询）。优先读取日历已同步的官方节假日缓存（cachedCnHolidays）；缺失或过期时会自动尝试联网同步 NateScarlet/holiday-cn 官方数据并回写缓存。询问放假、节假日、调休、补班时必须先调用此工具，不要凭记忆猜测。',
      parameters: {
        type: 'object',
        properties: {
          year: {
            type: 'number',
            description: '可选，目标年份（如 2026、2027），省略时默认查询当前年份',
          },
          holidayName: {
            type: 'string',
            description: '可选，按节日名称关键词筛选（如「元旦」「春节」「国庆节」）',
          },
          onlyWorkdays: {
            type: 'boolean',
            description: '可选，是否仅返回调休补班日（isOffDay 为 false 的日期）',
          },
          refresh: {
            type: 'boolean',
            description: '可选，是否强制尝试重新联网同步官方节假日数据（默认 false）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_todos',
      description: '查询当前的未完成待办事项列表，支持按视图（今天/逾期/已排期/旗标）、优先级、日期范围、关键词、清单、排序及分页筛选，并返回全部清单与统计概览（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '标题或备注关键词（可选）' },
          listId: { type: 'string', description: '清单 ID 或名称（可选）' },
          view: {
            type: 'string',
            enum: ['all', 'today', 'overdue', 'scheduled', 'flagged'],
            description: '智能视图筛选（可选：today 今天含逾期、overdue 仅逾期、scheduled 有截止日期、flagged 已标记星标）',
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
            description: '按优先级筛选（可选）',
          },
          flagged: { type: 'boolean', description: '是否仅筛选已标记星标/未标记（可选）' },
          dueFrom: { type: 'string', description: '截止日期起 YYYY-MM-DD（可选）' },
          dueTo: { type: 'string', description: '截止日期止 YYYY-MM-DD（可选）' },
          sortBy: {
            type: 'string',
            enum: ['manual', 'dueDate', 'priority', 'created', 'title'],
            description: '排序方式（可选，默认 manual）',
          },
          offset: { type: 'number', description: '分页偏移量（可选，默认 0）' },
          limit: { type: 'number', description: '单页返回条数上限（可选，默认 40，最大 200）' },
          includeCompleted: { type: 'boolean', description: '是否同时返回已完成待办历史（可选，用于取消完成或清理历史）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'summarize_todos',
      description: '对全部或指定清单的提醒事项进行全量聚合统计复盘（无分页截断限制），返回未完成总数、已完成总数、近 7 天完成数、逾期/今日/已排期/无日期/旗标/重复/子任务分布、按优先级与清单分布及未来 7 天到期数量。适合负荷评估、周报复盘。',
      parameters: {
        type: 'object',
        properties: {
          listId: { type: 'string', description: '可选，按清单 ID 或名称限定统计范围' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_notes',
      description:
        '查询备忘录列表（默认自动排除「最近删除」回收站）。支持按关键词、文件夹、置顶、清单/表格/附件标记、日期范围、排序与回收站状态筛选，并返回全部文件夹与数量统计（只读查询）。需要读取某篇完整正文时请再调用 read_note。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '标题、正文或附件名关键词（可选）' },
          folderId: {
            type: 'string',
            description: '文件夹 ID 或名称（可选；传 "__all__" 查全部，"__default__" 查默认文件夹，"__trash__" 查最近删除）',
          },
          pinned: { type: 'boolean', description: '是否仅筛选置顶或非置顶（可选）' },
          hasChecklist: { type: 'boolean', description: '是否仅筛选包含可勾选清单的备忘录（可选）' },
          hasTable: { type: 'boolean', description: '是否仅筛选包含表格的备忘录（可选）' },
          hasAttachment: { type: 'boolean', description: '是否仅筛选包含附件的备忘录（可选）' },
          updatedFrom: { type: 'string', description: '修改日期起 YYYY-MM-DD（可选）' },
          updatedTo: { type: 'string', description: '修改日期止 YYYY-MM-DD（可选）' },
          includeDeleted: { type: 'boolean', description: '是否包含最近删除回收站中的备忘录（默认 false）' },
          sortBy: {
            type: 'string',
            enum: ['modified', 'created', 'title'],
            description: '排序方式（默认 modified 按编辑时间倒序）',
          },
          limit: { type: 'number', description: '返回条数上限（默认 20，最大 50）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_note',
      description:
        '按 ID 或关键词读取单篇备忘录的完整正文、Markdown 视图、可勾选清单项数组、表格标记、附件元信息、所属文件夹与时间信息（只读查询）。整理长笔记、修改原文或提取待办/日程前务必先调用此工具。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '备忘录 ID（优先精确匹配）' },
          keyword: { type: 'string', description: '标题或正文关键词（不确定 ID 时匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_note_attachment',
      description:
        '按备忘录 ID 与附件 ID 读取本地 IndexedDB 中保存的附件内容（只读查询）。文本/JSON/Markdown 类附件直接返回解码文本；图片附件返回给支持视觉的模型进行识别。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '所属备忘录 ID，必填' },
          attachmentId: { type: 'string', description: '附件 ID（先通过 read_note 获取），必填' },
        },
        required: ['noteId', 'attachmentId'],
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
      name: 'query_library',
      description:
        '只读查询 TabOS 资源库（App Library）中的常用收藏、用户自定义分组和系统预设分类标签。当用户要求把资源库里的某个标签或整个分组放到桌面或 Dock 时，先调用此工具获取条目，再复用 add_bookmark（单个）或 create_bookmark_folder（多个/整组）生成待确认卡片。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按标签名称、网址或分类名关键词筛选',
          },
          category: {
            type: 'string',
            description: '可选，按分类 ID 或分类名称筛选（如 favorites、ai、设计、自定义分组名）',
          },
          limit: {
            type: 'number',
            description: '可选，单次返回条目数（默认 40，最大 100）',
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
      name: 'query_browser_history',
      description:
        '只读检索 Chrome 浏览器访问历史记录（与桌面搜索小组件「本地直达 → 历史」数据源一致，复用 history 可选权限）。支持按关键词、时间范围与排序方式查询。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按网页标题或 URL 关键词筛选',
          },
          range: {
            type: 'string',
            enum: ['today', 'yesterday', 'week', 'all'],
            description: '可选，时间范围（默认 week）',
          },
          sortBy: {
            type: 'string',
            enum: ['recent', 'frequent'],
            description: '可选，排序方式：recent（最近访问，默认）或 frequent（访问频率）',
          },
          limit: {
            type: 'number',
            description: '可选，返回条数上限（默认 20，最大 100）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_browser_tabs',
      description:
        '只读查询当前 Chrome 浏览器已打开的标签页列表（与桌面搜索小组件「本地直达 → 标签页」数据源一致，无需额外授权）。支持按关键词筛选和范围选择。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按标签页标题或 URL 关键词筛选',
          },
          scope: {
            type: 'string',
            enum: ['all', 'current'],
            description: '可选，查询范围：all（全部窗口，默认）或 current（当前窗口）',
          },
          limit: {
            type: 'number',
            description: '可选，返回条数上限（默认 30，最大 100）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_search_history',
      description:
        '查询用户在桌面搜索小组件中搜索过的历史关键词列表（只读查询）。支持按关键词筛选和限制返回条数。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按关键词筛选历史搜索记录',
          },
          limit: {
            type: 'number',
            description: '可选，单次返回条数上限（默认 20，最大 50）',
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
      name: 'query_system_status',
      description:
        '查询当前设备与浏览器实时系统状态（处理器 CPU 使用率与核心数、内存占用与总容量、电池电量与充电状态、当前打开的标签页数量，只读查询）。处理器与内存需要 Chrome 扩展授权 system.cpu / system.memory。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_emails',
      description: '检索已连接的 Gmail / Outlook 邮件列表（支持收件箱、已发送、草稿箱、已星标、废纸篓、垃圾邮件或全部文件夹，及发件人/日期/附件筛选，只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['all', 'gmail', 'outlook'],
            description: '可选，限定邮箱服务，默认 all',
          },
          folder: {
            type: 'string',
            enum: ['inbox', 'sent', 'drafts', 'starred', 'trash', 'spam', 'all'],
            description: '可选，查询文件夹：inbox（收件箱，默认）、sent（已发送）、drafts（草稿箱）、starred（已星标/旗标）、trash（废纸篓/已删除）、spam（垃圾邮件）、all（全部邮件）',
          },
          query: {
            type: 'string',
            description: '可选，关键词（发件人或主题）',
          },
          from: {
            type: 'string',
            description: '可选，按发件人姓名或邮箱筛选',
          },
          after: {
            type: 'string',
            description: '可选，起始日期 YYYY-MM-DD',
          },
          before: {
            type: 'string',
            description: '可选，结束日期 YYYY-MM-DD',
          },
          hasAttachment: {
            type: 'boolean',
            description: '可选，是否仅查询带附件的邮件',
          },
          unreadOnly: {
            type: 'boolean',
            description: '可选，是否仅查询未读邮件',
          },
          maxResults: {
            type: 'number',
            description: '可选，返回数量（1~30，默认 10）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_email',
      description: '读取单封邮件摘要、附件元信息与正文（自动截断与基础脱敏，只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
        },
        required: ['provider', 'messageId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_thread',
      description: '读取一整串往来邮件会话（按时间顺序返回各封邮件摘要与正文，只读查询）。threadId 可从 query_emails 返回的 threadId 字段获取。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          threadId: {
            type: 'string',
            description: '会话 ID（Gmail 为 threadId，Outlook 为 conversationId），必填',
          },
        },
        required: ['provider', 'threadId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_mail_folders',
      description: '列出已连接邮箱的文件夹/标签列表（ID 与名称，只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['all', 'gmail', 'outlook'],
            description: '可选，限定邮箱服务，默认 all',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_mail_filters',
      description: '列出 Gmail 中已创建的发件人过滤器（只读查询）。若提示缺少权限，请引导用户前往「设置 → 邮箱」点击「重新授权」。',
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
      description: '向用户提议新增一条日历日程（将在界面展示待确认卡片，用户确认后写入）。支持完整检查器字段：地点、链接、行程时间、提前提醒、忙碌/空闲状态。标题、地点与备注请使用纯文本，不要包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '日程标题，必填' },
          startDate: { type: 'string', description: '开始日期 YYYY-MM-DD，必填' },
          endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，默认与 startDate 相同' },
          allDay: { type: 'boolean', description: '是否全天日程；若用户未指定具体时刻则设为 true' },
          startTime: { type: 'string', description: '开始时间 HH:mm（24小时制），非全天时填写' },
          endTime: { type: 'string', description: '结束时间 HH:mm（24小时制），非全天时填写' },
          calendarId: { type: 'string', description: '所属日历分组 ID 或名称，从上下文日历列表中匹配' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '重复周期，默认 none',
          },
          location: { type: 'string', description: '可选，地点或视频会议室' },
          url: { type: 'string', description: '可选，关联 URL 或会议链接' },
          travelTimeMinutes: { type: 'number', description: '可选，行程时间（分钟，0-240）' },
          alertMinutes: { type: ['number', 'null'], description: '可选，提前提醒分钟数（0=发生时，5/10/15/30/60/120/1440，null=无提醒）' },
          status: { type: 'string', enum: ['busy', 'free'], description: '可选，忙闲状态：busy（忙碌，默认）或 free（空闲）' },
          notes: { type: 'string', description: '日程备注（可选）' },
        },
        required: ['title', 'startDate'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_calendar_event',
      description: '向用户提议原地修改一条已有日历日程（标题、日期、时间、全天、重复、重复截止日、所属日历、地点、链接、行程时间、提前提醒、忙闲状态或备注）。支持通过 scope=single/future 仅改重复日程的某一次或某日起及以后。传 null 可清空可选字段。修改前不确定 ID 时先调用 query_schedule。',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: '日程 ID（优先精确匹配）' },
          matchTitle: { type: 'string', description: '原日程标题（不确定 ID 时模糊匹配）' },
          matchDate: { type: 'string', description: '原日程开始日期 YYYY-MM-DD（可选，用于缩小匹配范围）' },
          scope: {
            type: 'string',
            enum: ['series', 'single', 'future'],
            description: '可选，重复日程修改范围：series（整个系列，默认）、single（仅修改 occurrenceDate 这次实例）、future（自 occurrenceDate 起及以后）',
          },
          occurrenceDate: { type: 'string', description: '当 scope=single 或 future 时必传，表示要单独修改或切分的实例日期 YYYY-MM-DD' },
          title: { type: 'string', description: '新标题（可选）' },
          startDate: { type: 'string', description: '新开始日期 YYYY-MM-DD（可选）' },
          endDate: { type: 'string', description: '新结束日期 YYYY-MM-DD（可选）' },
          allDay: { type: 'boolean', description: '是否全天（可选）' },
          startTime: { type: ['string', 'null'], description: '新开始时间 HH:mm（可选）' },
          endTime: { type: ['string', 'null'], description: '新结束时间 HH:mm（可选）' },
          calendarId: { type: 'string', description: '迁移到的目标日历 ID 或名称（可选）' },
          repeat: { type: 'string', enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'], description: '重复周期（可选）' },
          repeatUntil: { type: ['string', 'null'], description: '重复截止日期 YYYY-MM-DD，null 清空（可选）' },
          location: { type: ['string', 'null'], description: '新地点，null 清空（可选）' },
          url: { type: ['string', 'null'], description: '新链接，null 清空（可选）' },
          travelTimeMinutes: { type: ['number', 'null'], description: '行程时间（分钟），null 清空（可选）' },
          alertMinutes: { type: ['number', 'null'], description: '提前提醒分钟数，null 关闭提醒（可选）' },
          status: { type: 'string', enum: ['busy', 'free'], description: '忙闲状态（可选）' },
          notes: { type: 'string', description: '新备注（可选，传空字符串清空）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_update_calendar_events',
      description: '向用户提议批量修改多条日历日程（支持整体顺延/提前 N 天、迁移日历分组、统一调整提醒/行程时间/重复/忙闲状态），确认后支持整批撤销。',
      parameters: {
        type: 'object',
        properties: {
          eventIds: {
            type: 'array',
            items: { type: 'string' },
            description: '目标日程 ID 列表（必填，先用 query_schedule 确认）',
          },
          dateShiftDays: { type: 'number', description: '可选，整体日期平移天数（如 +1 顺延 1 天，-2 提前 2 天）' },
          calendarId: { type: 'string', description: '可选，统一迁移到的日历 ID 或名称' },
          allDay: { type: 'boolean', description: '可选，统一设为全天或时段日程' },
          repeat: { type: 'string', enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'], description: '可选，统一修改重复周期' },
          status: { type: 'string', enum: ['busy', 'free'], description: '可选，统一修改忙闲状态' },
          travelTimeMinutes: { type: ['number', 'null'], description: '可选，统一修改行程时间（分钟），null 清空' },
          alertMinutes: { type: ['number', 'null'], description: '可选，统一修改提前提醒分钟数，null 关闭' },
          reason: { type: 'string', description: '可选，批量操作原因说明' },
        },
        required: ['eventIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_delete_calendar_events',
      description: '向用户提议批量删除多条日历日程（展示红色警示卡片供勾选，确认后删除且支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          eventIds: {
            type: 'array',
            items: { type: 'string' },
            description: '要删除的日程 ID 列表（必填，先用 query_schedule 确认）',
          },
          reason: { type: 'string', description: '可选，批量删除原因说明' },
        },
        required: ['eventIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reschedule_calendar_events',
      description: '差异化批量重排多条日历日程（解决时间冲突、个性调整一整周排期时优先使用）。每条日程可各自指定不同的新日期、起止时间、全天或目标日历分组，单卡勾选并支持整批撤销。',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            description: '要各自调整时间的日程列表',
            items: {
              type: 'object',
              properties: {
                eventId: { type: 'string', description: '日程 ID（必填）' },
                startDate: { type: 'string', description: '新开始日期 YYYY-MM-DD（可选）' },
                endDate: { type: 'string', description: '新结束日期 YYYY-MM-DD（可选）' },
                startTime: { type: 'string', description: '新开始时间 HH:mm（可选）' },
                endTime: { type: 'string', description: '新结束时间 HH:mm（可选）' },
                allDay: { type: 'boolean', description: '是否全天（可选）' },
                calendarId: { type: 'string', description: '目标日历 ID 或名称（可选）' },
              },
              required: ['eventId'],
            },
          },
          reason: { type: 'string', description: '可选，重排原因说明（如「消除周三下午冲突」）' },
        },
        required: ['updates'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'plan_time_blocks',
      description: '将多条待办事项、习惯或自定义专注任务一键排入日历空闲时间块（Time Blocking 原子工具）。先调用 find_free_slots 与 query_todos/query_habits 确认空闲段，再一次提交完整排期方案卡片；支持勾选与整批撤销。',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '要排入日历的时间块列表',
            items: {
              type: 'object',
              properties: {
                sourceType: { type: 'string', enum: ['todo', 'habit', 'custom'], description: '来源类型：todo/habit/custom' },
                sourceId: { type: 'string', description: '可选，对应的待办 ID 或习惯 ID' },
                title: { type: 'string', description: '时间块标题（不含 emoji），必填' },
                date: { type: 'string', description: '日期 YYYY-MM-DD，必填' },
                startTime: { type: 'string', description: '开始时间 HH:mm，必填' },
                endTime: { type: 'string', description: '结束时间 HH:mm，必填' },
                calendarId: { type: 'string', description: '可选，所属日历分组 ID 或名称' },
                notes: { type: 'string', description: '可选，备注' },
                syncTodoDue: { type: 'boolean', description: '可选，sourceType=todo 时是否同步更新待办截止日期与时间（默认 false）' },
              },
              required: ['title', 'date', 'startTime', 'endTime'],
            },
          },
          reason: { type: 'string', description: '可选，排期说明' },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'respond_calendar_notification',
      description: '响应或清理日历通知收件箱中的邀请/提醒通知（接受/待定/拒绝/确认已读/清理已处理通知），支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['accepted', 'tentative', 'declined', 'acknowledged', 'clear_processed'],
            description: '处理动作',
          },
          notificationIds: {
            type: 'array',
            items: { type: 'string' },
            description: '目标通知 ID 列表（可先用 query_calendar_notifications 获取；action=clear_processed 时可省略表示清理全部已处理）',
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_calendar_groups',
      description: '管理日历侧栏自定义分组列表（新增、重命名或删除 calendarGroups），支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          operation: { type: 'string', enum: ['add', 'rename', 'delete'], description: '操作类型' },
          name: { type: 'string', description: '分组名称（必填）' },
          newName: { type: 'string', description: '重命名时的新分组名（operation=rename 必填）' },
        },
        required: ['operation', 'name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'focus_calendar',
      description: '打开日历窗口并切换日/周/月/年视图、跳转到指定日期或选中高亮某条日程。',
      parameters: {
        type: 'object',
        properties: {
          viewMode: { type: 'string', enum: ['day', 'week', 'month', 'year'], description: '可选，目标视图模式' },
          dateKey: { type: 'string', description: '可选，目标日期 YYYY-MM-DD' },
          eventId: { type: 'string', description: '可选，要选中高亮的日程 ID' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_calendar_widget',
      description: '修改桌面（或堆叠内）日历小组件的显示样式（date/month/schedule/timeline/list）或每周起始日（0=周日，1=周一），支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，指定日历小组件引用 ID；省略时默认作用于首个日历小组件' },
          weekStartsOn: { type: 'number', enum: [0, 1], description: '可选，每周起始日：0=周日，1=周一' },
          viewType: { type: 'string', enum: ['date', 'month', 'schedule', 'timeline', 'list'], description: '可选，小组件视图类型' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'export_calendar_ics',
      description: '按指定日历分组与日期范围导出标准 .ics 日历文件（展示确认卡片，用户点击后下载）。',
      parameters: {
        type: 'object',
        properties: {
          calendarId: { type: 'string', description: '可选，仅导出指定日历 ID 或名称；省略则导出全部' },
          startDate: { type: 'string', description: '可选，起始日期 YYYY-MM-DD' },
          endDate: { type: 'string', description: '可选，结束日期 YYYY-MM-DD' },
          filename: { type: 'string', description: '可选，导出文件名（如 tabos-calendar.ics）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_calendar_event_attachment',
      description: '移除某条日程上的指定附件（展示红色警示卡片，确认后移除并支持撤销恢复）。先用 query_schedule 获取附件 ID。',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: '日程 ID，必填' },
          attachmentId: { type: 'string', description: '附件 ID（可选，与 attachmentName 至少传一个）' },
          attachmentName: { type: 'string', description: '附件文件名（可选）' },
        },
        required: ['eventId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_calendar',
      description: '向用户提议新建一个日历分组（如「健身」「项目A」），确认后写入并支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '日历名称，必填（不含 emoji）' },
          color: { type: 'string', enum: ['blue', 'red', 'orange', 'green', 'purple', 'yellow', 'brown'], description: '可选，预设颜色' },
          customColorHex: { type: 'string', description: '可选，自定义 6 位 Hex 颜色（如 #22c55e）' },
          groupName: { type: 'string', description: '可选，所属侧栏分组名称' },
          description: { type: 'string', description: '可选，日历说明' },
          ignoreAlerts: { type: 'boolean', description: '可选，是否忽略提醒' },
          visible: { type: 'boolean', description: '可选，默认是否显示（默认 true）' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_calendar',
      description: '向用户提议修改已有日历分组（改名、改色、显示/隐藏、忽略提醒、分组名或说明），确认后写入并支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          calendarId: { type: 'string', description: '目标日历 ID' },
          matchName: { type: 'string', description: '原日历名称（不确定 ID 时用于匹配）' },
          name: { type: 'string', description: '新名称（可选）' },
          color: { type: 'string', enum: ['blue', 'red', 'orange', 'green', 'purple', 'yellow', 'brown'], description: '新预设颜色（可选）' },
          customColorHex: { type: ['string', 'null'], description: '自定义 6 位 Hex 颜色，null 清空（可选）' },
          visible: { type: 'boolean', description: '显示或隐藏该日历（可选）' },
          groupName: { type: ['string', 'null'], description: '侧栏分组名，null 清空（可选）' },
          description: { type: ['string', 'null'], description: '说明，null 清空（可选）' },
          ignoreAlerts: { type: 'boolean', description: '是否忽略提醒（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_calendar',
      description: '向用户提议删除一个日历分组及其下全部日程（至少需保留 1 个日历分组；展示红色警示卡片，确认后支持无损撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          calendarId: { type: 'string', description: '目标日历 ID' },
          name: { type: 'string', description: '目标日历名称（不确定 ID 时用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_calendar_prefs',
      description: '向用户提议修改日历显示与排期偏好（节假日地区、显示节假日/提醒/全天日程/已完成提醒/行程时间、默认时长、工作起止时间），确认后生效并支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          showHolidays: { type: 'boolean', description: '是否显示节假日图层（可选）' },
          showReminders: { type: 'boolean', description: '是否显示提醒事项图层（可选）' },
          showAllDayEvents: { type: 'boolean', description: '是否显示全天日程（可选）' },
          showCompletedReminders: { type: 'boolean', description: '是否显示已完成提醒事项（可选）' },
          showTravelTime: { type: 'boolean', description: '是否显示行程时间（可选）' },
          defaultDurationMinutes: { type: 'number', description: '默认日程时长（分钟，15-240，可选）' },
          dayStartHour: { type: 'number', description: '工作日开始小时（0-23，可选）' },
          dayEndHour: { type: 'number', description: '工作日结束小时（1-24，可选）' },
          holidayRegion: { type: 'string', enum: ['auto', 'cn', 'us', 'uk', 'global'], description: '节假日地区（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'refresh_calendar_subscriptions',
      description: '向用户提议刷新指定或全部已订阅的 .ics 日历（将在确认卡片中异步拉取并替换对应订阅日程，支持撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          calendarId: { type: 'string', description: '可选，只刷新某个订阅日历 ID 或名称；省略则刷新全部订阅日历' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'subscribe_calendar',
      description:
        '向用户提议订阅一个 .ics / webcal:// 日历链接（将在界面展示待确认卡片，用户确认后自动拉取并创建只读订阅日历）。禁止将订阅链接当成普通日程或书签添加。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: '日历订阅地址（支持 http://、https://、webcal://），必填',
          },
          name: {
            type: 'string',
            description: '自定义订阅日历名称（可选，留空时将自动读取 .ics 内 X-WR-CALNAME 或域名）',
          },
          color: {
            type: 'string',
            enum: ['blue', 'red', 'orange', 'green', 'purple', 'yellow', 'brown'],
            description: '订阅日历显示颜色（可选，默认 purple）',
          },
        },
        required: ['url'],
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
          parentId: { type: 'string', description: '父待办 ID（可选，用于添加子任务；仅允许挂载到顶级未完成待办下）' },
          icon: {
            type: 'string',
            enum: [
              'list',
              'briefcase',
              'home',
              'graduation',
              'heart',
              'cart',
              'star',
              'bookmark',
            ],
            description: '待办图标（可选，根据事项语义选择：briefcase 工作、cart 购物、home 家务生活、graduation 学习阅读、heart 健康运动、star 重要纪念、bookmark 资料收藏、list 通用）',
          },
          color: {
            type: 'string',
            description: '待办图标颜色 6 位 Hex（可选，常用色：#007aff 蓝、#ff3b30 红、#ff9500 橙、#ffcc00 黄、#34c759 绿、#af52de 紫、#ff2d55 粉、#8e8e93 灰）',
          },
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
      name: 'update_todo',
      description: '向用户提议修改某条未完成待办的属性（标题、备注、清单、父任务/子任务层级、截止日期与时间、优先级、星标、重复周期、图标）。只需传入需要变更的字段，传 null 可清空日期/时间/图标/父任务。严禁在标题与备注中使用 emoji。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '待办 ID（优先从上下文或 query_todos 精确匹配）' },
          matchTitle: { type: 'string', description: '待办原标题（不确定 ID 时用于模糊匹配）' },
          title: { type: 'string', description: '新标题（可选）' },
          text: { type: 'string', description: '新备注（可选，传空字符串可清空）' },
          listId: { type: 'string', description: '目标清单 ID 或清单名称（可选）' },
          parentId: {
            type: ['string', 'null'],
            description: '父待办 ID（设为顶级任务传 null；变为子任务传入父待办 ID）',
          },
          icon: {
            type: ['string', 'null'],
            enum: ['list', 'briefcase', 'home', 'graduation', 'heart', 'cart', 'star', 'bookmark', null],
            description: '待办图标（可选，传 null 清除图标）',
          },
          color: {
            type: ['string', 'null'],
            description: '待办图标颜色 6 位 Hex（可选，传 null 清除颜色）',
          },
          dueDate: { type: ['string', 'null'], description: '新截止日期 YYYY-MM-DD（可选，传 null 清除日期）' },
          dueTime: { type: ['string', 'null'], description: '新截止时间 HH:mm（可选，传 null 清除时间）' },
          priority: {
            type: 'string',
            enum: ['none', 'low', 'medium', 'high'],
            description: '新优先级（可选）',
          },
          flagged: { type: 'boolean', description: '是否标记星标/重要（可选）' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '新重复周期（可选）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_update_todos',
      description: '向用户提议批量修改多条未完成待办（如将逾期待办全部顺延到明天、批量调整优先级/清单/星标/重复/图标）。将在界面展示汇总待确认卡片，用户可勾选后一次性执行并支持整批撤销。',
      parameters: {
        type: 'object',
        properties: {
          todoIds: {
            type: 'array',
            items: { type: 'string' },
            description: '要批量修改的待办 ID 列表（必填，请先通过 query_todos 或上下文确认）',
          },
          dateShiftDays: {
            type: 'number',
            description: '可选，将所选待办原有截止日期统一平移天数（如 +1 顺延 1 天，-1 提前 1 天；无截止日期者跳过或默认从今天起算）',
          },
          listId: { type: 'string', description: '统一迁移到的目标清单 ID 或名称（可选）' },
          dueDate: { type: ['string', 'null'], description: '统一修改的截止日期 YYYY-MM-DD，null 表示清除（可选）' },
          dueTime: { type: ['string', 'null'], description: '统一修改的截止时间 HH:mm，null 表示清除（可选）' },
          priority: {
            type: 'string',
            enum: ['none', 'low', 'medium', 'high'],
            description: '统一修改的优先级（可选）',
          },
          flagged: { type: 'boolean', description: '统一设置的星标状态（可选）' },
          repeat: {
            type: 'string',
            enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'],
            description: '统一修改的重复周期（可选）',
          },
          icon: {
            type: ['string', 'null'],
            enum: ['list', 'briefcase', 'home', 'graduation', 'heart', 'cart', 'star', 'bookmark', null],
            description: '统一修改的图标，null 表示清除（可选）',
          },
          color: {
            type: ['string', 'null'],
            description: '统一修改的图标颜色 6 位 Hex，null 表示清除（可选）',
          },
          reason: { type: 'string', description: '简短说明批量操作原因（可选，用于卡片展示）' },
        },
        required: ['todoIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_complete_todos',
      description: '向用户提议批量将多条未完成待办标记为已完成（将在界面展示汇总待确认卡片，用户确认后执行并支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          todoIds: {
            type: 'array',
            items: { type: 'string' },
            description: '要批量完成的待办 ID 列表（必填）',
          },
          reason: { type: 'string', description: '简短说明（可选，用于卡片展示）' },
        },
        required: ['todoIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_delete_todos',
      description: '向用户提议批量删除多条未完成待办（将在界面展示红色警示卡片供勾选，确认后连同子任务一并删除，支持整批无损撤销）。',
      parameters: {
        type: 'object',
        properties: {
          todoIds: {
            type: 'array',
            items: { type: 'string' },
            description: '要删除的待办 ID 列表（必填，先用 query_todos 确认）',
          },
          reason: { type: 'string', description: '可选，批量删除原因说明' },
        },
        required: ['todoIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reschedule_todos',
      description: '差异化批量重排多条待办事项（例如将积压的逾期待办各自合理分摊到本周不同日期，或分别调整不同时间、清单、优先级、星标）。单卡勾选并支持整批撤销。',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            description: '每条待办各自的调整方案列表',
            items: {
              type: 'object',
              properties: {
                todoId: { type: 'string', description: '待办 ID（必填）' },
                dueDate: { type: ['string', 'null'], description: '新截止日期 YYYY-MM-DD，null 清除（可选）' },
                dueTime: { type: ['string', 'null'], description: '新截止时间 HH:mm，null 清除（可选）' },
                listId: { type: 'string', description: '目标清单 ID 或名称（可选）' },
                priority: { type: 'string', enum: ['none', 'low', 'medium', 'high'], description: '新优先级（可选）' },
                flagged: { type: 'boolean', description: '是否标记星标（可选）' },
              },
              required: ['todoId'],
            },
          },
          reason: { type: 'string', description: '可选，重排原因说明' },
        },
        required: ['updates'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'duplicate_todo',
      description: '向用户提议复制一条已有未完成待办（可选是否同时复制其子任务、指定新标题/新截止日期/目标清单），确认后写入并支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          todoId: { type: 'string', description: '源待办 ID（优先精确匹配）' },
          matchTitle: { type: 'string', description: '源待办标题（不确定 ID 时模糊匹配）' },
          title: { type: 'string', description: '副本新标题（可选，默认原标题）' },
          listId: { type: 'string', description: '副本所属清单 ID 或名称（可选）' },
          dueDate: { type: 'string', description: '副本截止日期 YYYY-MM-DD（可选）' },
          dueTime: { type: 'string', description: '副本截止时间 HH:mm（可选）' },
          includeSubtasks: { type: 'boolean', description: '是否同时复制子任务（默认 true）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reorder_todos',
      description: '向用户提议手动调整两条未完成待办的先后顺序（将 fromId 移动到 toId 的位置，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          fromId: { type: 'string', description: '要移动的待办 ID（必填）' },
          toId: { type: 'string', description: '目标位置待办 ID（必填）' },
          reason: { type: 'string', description: '可选，排序调整原因' },
        },
        required: ['fromId', 'toId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'focus_todo',
      description: '打开提醒事项窗口并定位到指定智能视图（today/scheduled/all/flagged）、自定义清单、已完成历史、搜索词或某条具体待办。',
      parameters: {
        type: 'object',
        properties: {
          navKind: { type: 'string', enum: ['smart', 'list', 'completed'], description: '目标导航类型（可选）' },
          smartView: { type: 'string', enum: ['today', 'scheduled', 'all', 'flagged'], description: '智能视图名称（可选）' },
          listId: { type: 'string', description: '目标清单 ID 或名称（可选）' },
          todoId: { type: 'string', description: '要高亮定位的待办 ID（可选）' },
          searchQuery: { type: 'string', description: '要填入搜索框的关键词（可选）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_todo_widget',
      description: '修改桌面提醒事项小组件（含堆叠内子组件）展示的数据源（切换为今天/计划/全部/旗标智能视图或指定自定义清单），支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '小组件 refId（从上下文「桌面提醒事项小组件」获取，省略时默认第一个）' },
          filterMode: { type: 'string', enum: ['smart', 'list'], description: '筛选模式：smart 智能视图 / list 指定清单', },
          smartView: { type: 'string', enum: ['today', 'scheduled', 'all', 'flagged'], description: 'filterMode=smart 时必填' },
          listId: { type: 'string', description: 'filterMode=list 时必填，传入清单 ID 或名称' },
        },
        required: ['filterMode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_todo_list',
      description: '向用户提议新建一个待办清单分组（将在界面展示待确认卡片，用户确认后创建并支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '清单名称（必填，不含 emoji）' },
          color: { type: 'string', description: '清单主题色 6 位 Hex，如 #007aff、#ff9500、#34c759、#ff3b30、#af52de、#ff2d55（可选）' },
          icon: {
            type: 'string',
            enum: ['list', 'briefcase', 'home', 'graduation', 'heart', 'cart', 'star', 'bookmark'],
            description: '清单图标（可选，默认 list）',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_todo_list',
      description: '向用户提议修改已有待办清单的名称、颜色或图标（用户确认后执行并支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          listId: { type: 'string', description: '清单 ID（优先从上下文匹配）' },
          matchName: { type: 'string', description: '原清单名称（不确定 ID 时用于匹配）' },
          name: { type: 'string', description: '新清单名称（可选）' },
          color: { type: 'string', description: '新主题色 6 位 Hex（可选）' },
          icon: {
            type: 'string',
            enum: ['list', 'briefcase', 'home', 'graduation', 'heart', 'cart', 'star', 'bookmark'],
            description: '新图标（可选）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_todo_list',
      description: '向用户提议删除一个待办清单分组（至少需保留 1 个清单；删除后该清单内任务与历史会自动迁移至默认清单，并支持完整撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          listId: { type: 'string', description: '要删除的清单 ID（优先从上下文匹配）' },
          name: { type: 'string', description: '清单名称（不确定 ID 时用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_todo_history',
      description: '向用户提议永久删除一条已完成的待办历史记录（将展示红色警示卡片，确认后删除并支持撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          historyId: { type: 'string', description: '已完成待办历史 ID（可先通过 query_todos includeCompleted=true 获取）' },
          title: { type: 'string', description: '历史标题（不确定 ID 时用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clear_todo_history',
      description: '向用户提议清空已完成待办历史记录（可按清单清理或全局清空；将展示红色警示卡片，确认后清空并支持撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          listId: { type: 'string', description: '要清空历史的清单 ID 或名称（可选，省略表示清空全部清单的已完成历史）' },
        },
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
      description:
        '向用户提议新增一条备忘录（展示待确认卡片，用户确认后写入并支持撤销）。支持受控 Markdown 子集（# 标题、- 列表、1. 有序列表、- [ ] / - [x] 可勾选清单、| 表格 |、**粗体**、*斜体*、~~删除线~~、代码块），系统会自动安全转换为富文本 HTML。正文请勿包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '备忘录正文内容（推荐首行作为标题，支持 Markdown 子集），必填' },
          folderId: { type: 'string', description: '目标文件夹 ID 或名称（可选，默认放入「备忘录」默认文件夹）' },
          pinned: { type: 'boolean', description: '是否同时在列表中置顶（可选，默认 false）' },
          format: {
            type: 'string',
            enum: ['auto', 'markdown', 'plain'],
            description: '内容格式：auto（默认，自动识别 Markdown）、markdown、plain',
          },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_note',
      description:
        '向用户提议原地修改一篇已有备忘录（修改正文/标题、移动文件夹、设置置顶状态）。修改正文前请先调用 read_note 获取完整原文以免丢失内容或附件。支持 Markdown 子集，正文严禁包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID（优先精确匹配）' },
          matchTitle: { type: 'string', description: '原标题或关键词（不确定 ID 时模糊匹配）' },
          text: { type: 'string', description: '新完整正文内容（支持 Markdown 子集；省略则保留原文）' },
          folderId: { type: 'string', description: '迁移到的文件夹 ID 或名称（可选）' },
          pinned: { type: 'boolean', description: '是否置顶（可选）' },
          format: {
            type: 'string',
            enum: ['auto', 'markdown', 'plain'],
            description: '内容格式（默认 auto）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'append_note',
      description:
        '向用户提议往一篇已有备忘录末尾追加内容（如新增清单项、补充记录或日期小节），保留原笔记其余内容与附件，比整篇重写更安全。支持 Markdown 子集，严禁包含 emoji。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID（优先精确匹配）' },
          matchTitle: { type: 'string', description: '原标题或关键词（不确定 ID 时匹配）' },
          content: { type: 'string', description: '要追加的内容（支持 Markdown 子集），必填' },
          format: {
            type: 'string',
            enum: ['auto', 'markdown', 'plain'],
            description: '内容格式（默认 auto）',
          },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_checklist_item',
      description:
        '向用户提议勾选、取消勾选或切换某篇备忘录内的一条待办清单项（保留其余正文、表格和附件）。不确定条目时先调用 read_note 查看 checklistItems。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID（优先精确匹配）' },
          matchTitle: { type: 'string', description: '备忘录标题关键词（不确定 ID 时匹配）' },
          itemIndex: { type: 'number', description: '清单项序号（从 0 开始，优先精确）' },
          itemText: { type: 'string', description: '清单项文本关键词（用于模糊匹配）' },
          checked: { type: 'boolean', description: '目标状态：true 勾选、false 取消勾选；省略则切换当前状态' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'move_note',
      description: '向用户提议将一篇备忘录移动到指定文件夹（支持按 ID 或文件夹名匹配；若原在回收站将自动恢复）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID' },
          matchTitle: { type: 'string', description: '备忘录标题关键词（不确定 ID 时匹配）' },
          folderId: { type: 'string', description: '目标文件夹 ID 或名称（默认文件夹传 "__default__" 或 "备忘录"），必填' },
        },
        required: ['folderId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pin_note',
      description: '向用户提议在备忘录列表中置顶或取消置顶某篇备忘录。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID' },
          matchTitle: { type: 'string', description: '备忘录标题关键词（不确定 ID 时匹配）' },
          pinned: { type: 'boolean', description: 'true 置顶、false 取消置顶（必填）' },
        },
        required: ['pinned'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'duplicate_note',
      description: '向用户提议复制一篇已有备忘录（适合复用模板创建新笔记）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '源备忘录 ID' },
          matchTitle: { type: 'string', description: '源备忘录标题关键词（不确定 ID 时匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'restore_note',
      description: '向用户提议从「最近删除」回收站恢复一篇备忘录。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '回收站中的备忘录 ID' },
          keyword: { type: 'string', description: '关键词匹配（不确定 ID 时使用）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'permanently_delete_note',
      description:
        '向用户提议彻底永久删除一篇备忘录（展示红色高危警示卡片，确认后移除且支持当前卡片级无损撤销）。日常删除请优先使用 delete_note（软删除进回收站）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID' },
          keyword: { type: 'string', description: '关键词匹配' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'empty_notes_trash',
      description: '向用户提议清空「最近删除」回收站中的全部备忘录（展示红色高危警示卡片，支持当前卡片级整批撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_note_folder',
      description: '向用户提议新建一个备忘录文件夹（不含 emoji）。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '文件夹名称，必填' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rename_note_folder',
      description: '向用户提议重命名一个已有的自定义备忘录文件夹。',
      parameters: {
        type: 'object',
        properties: {
          folderId: { type: 'string', description: '文件夹 ID' },
          matchName: { type: 'string', description: '原文件夹名称（不确定 ID 时匹配）' },
          newName: { type: 'string', description: '新文件夹名称，必填' },
        },
        required: ['newName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_note_folder',
      description:
        '向用户提议删除一个自定义备忘录文件夹（展示红色警示卡片；其内笔记将一并移入「最近删除」，确认后支持完整无损撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          folderId: { type: 'string', description: '文件夹 ID' },
          name: { type: 'string', description: '文件夹名称（不确定 ID 时匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_move_notes',
      description: '向用户提议批量将多篇备忘录移动到指定文件夹（展示可勾选汇总卡片，支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteIds: {
            type: 'array',
            items: { type: 'string' },
            description: '目标备忘录 ID 列表（必填，先用 query_notes 获取）',
          },
          folderId: { type: 'string', description: '目标文件夹 ID 或名称，必填' },
          reason: { type: 'string', description: '批量移动原因说明（可选）' },
        },
        required: ['noteIds', 'folderId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_delete_notes',
      description: '向用户提议批量将多篇备忘录软删除移入「最近删除」（展示红色可勾选汇总卡片，支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteIds: {
            type: 'array',
            items: { type: 'string' },
            description: '目标备忘录 ID 列表（必填，先用 query_notes 获取）',
          },
          reason: { type: 'string', description: '批量删除原因说明（可选）' },
        },
        required: ['noteIds'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_pin_notes',
      description: '向用户提议批量置顶或取消置顶多篇备忘录（展示可勾选汇总卡片，支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteIds: {
            type: 'array',
            items: { type: 'string' },
            description: '目标备忘录 ID 列表（必填）',
          },
          pinned: { type: 'boolean', description: 'true 批量置顶、false 批量取消置顶（必填）' },
          reason: { type: 'string', description: '原因说明（可选）' },
        },
        required: ['noteIds', 'pinned'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pin_note_to_widget',
      description: '向用户提议将某篇备忘录固定显示在桌面备忘录小组件上（或取消固定恢复显示最近列表）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '目标备忘录 ID' },
          matchTitle: { type: 'string', description: '备忘录标题关键词（不确定 ID 时匹配）' },
          unpin: { type: 'boolean', description: 'true 表示取消小组件固定、恢复显示最近列表（默认 false）' },
        },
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
      description:
        '向用户提议软删除一篇备忘录并移入「最近删除」回收站（展示待确认红色警示卡片，确认后可恢复或撤销）。',
      parameters: {
        type: 'object',
        properties: {
          noteId: { type: 'string', description: '备忘录 ID（不确定时先调用 query_notes 获取）' },
          keyword: { type: 'string', description: '备忘录标题或内容关键词（用于匹配）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_calendar_event',
      description: '向用户提议删除一条日历日程（将在界面展示待确认红色警示卡片，用户确认后才删除，且支持撤销）。针对重复日程支持 scope=single/future 仅删某一次或某日起及以后。',
      parameters: {
        type: 'object',
        properties: {
          eventId: { type: 'string', description: '日程 ID（不确定时先调用 query_schedule 获取）' },
          title: { type: 'string', description: '日程标题（用于展示或模糊匹配）' },
          startDate: { type: 'string', description: '日程开始日期 YYYY-MM-DD（可选，用于缩小匹配范围）' },
          scope: {
            type: 'string',
            enum: ['series', 'single', 'future'],
            description: '可选，重复日程删除范围：series（整个系列，默认）、single（仅跳过 occurrenceDate 这次）、future（自 occurrenceDate 起截止）',
          },
          occurrenceDate: { type: 'string', description: '当 scope=single 或 future 时必传 YYYY-MM-DD' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_countdown',
      description: '向用户提议新增一个倒数日（目标倒计时）或专注计时器（将在界面展示待确认卡片，用户确认后执行）。对于倒数日（mode=date），默认写入全局目标日列表（若桌面有未固定的全部/轮播小组件则会自动参与轮播）；如果用户明确要求单独作为桌面小组件展示（如“新建并放到桌面 2x2”“不要放到轮播里”），请将 pinToDesktop 设为 true 并传入 width/height。标题请使用纯文本，不要包含 emoji。',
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
          repeat: {
            type: 'string',
            enum: ['none', 'yearly'],
            description: '可选，重复周期（仅 mode=date 有效）：none（单次，默认）或 yearly（每年重复，适合生日/纪念日）',
          },
          durationSec: { type: 'number', description: '计时时长秒数（mode=timer 时使用，默认 1500 即 25 分钟）' },
          accentColor: { type: 'string', description: '可选，6位十六进制主题色，默认 #007aff' },
          pinToDesktop: {
            type: 'boolean',
            description: '可选（仅 mode=date 有效）：设为 true 时同时在桌面创建一个只显示该目标日的独立固定小组件，而不是仅放进全部/轮播小组件',
          },
          width: { type: 'number', description: '可选，独立桌面小组件宽度格数（1-4，默认 2，例如 2x2 传 2）' },
          height: { type: 'number', description: '可选，独立桌面小组件高度格数（1-4，默认 2，例如 2x2 传 2）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pin_countdown_widget',
      description: '将已有的目标日从全部/轮播倒数日小组件中单独固定到桌面，创建一个只展示该目标日的独立桌面小组件（将在界面展示待确认卡片，用户确认后执行，支持撤销）。不确定 dateItemId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          dateItemId: { type: 'string', description: '目标日条目 ID（优先从 query_countdowns 获取）' },
          title: { type: 'string', description: '目标日标题（用于展示或模糊匹配）' },
          width: { type: 'number', description: '可选，独立桌面小组件宽度格数（1-4，默认 2）' },
          height: { type: 'number', description: '可选，独立桌面小组件高度格数（1-4，默认 2）' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_countdown',
      description: '向用户提议修改已有的倒数日条目或计时器小组件（多条倒数日中仅更新匹配的那一条，将在界面展示待确认卡片，用户确认后更新，支持撤销）。不确定 refId 或 dateItemId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日小组件引用 ID（优先从上下文或 query_countdowns 获取）' },
          dateItemId: { type: 'string', description: '可选，多条倒数日中的条目 ID（从 query_countdowns 获取）' },
          matchTitle: { type: 'string', description: '原倒数日标题（用于模糊匹配）' },
          title: { type: 'string', description: '新标题（可选，不填则保留原标题）' },
          targetDate: { type: 'string', description: '新目标日期 YYYY-MM-DD（可选）' },
          repeat: {
            type: 'string',
            enum: ['none', 'yearly'],
            description: '可选，重复周期（仅 mode=date 有效）：none 或 yearly',
          },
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
      description: '向用户提议删除已有的倒数日条目或计时器小组件（多条倒数日中仅删除匹配的那一条，仅剩最后一条时才删除小组件；将在界面展示待确认红色警示卡片，用户确认后才删除，支持撤销）。不确定 refId 或 dateItemId 时请先调用 query_countdowns。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '倒数日小组件引用 ID（优先从上下文或 query_countdowns 获取）' },
          dateItemId: { type: 'string', description: '可选，多条倒数日中的条目 ID（从 query_countdowns 获取）' },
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
  {
    type: 'function',
    function: {
      name: 'add_weather_city',
      description:
        '向用户提议将某个城市添加到桌面天气小组件的城市列表中（将在界面展示待确认卡片，确认后写入，支持撤销）。系统会自动通过和风天气凭证检索城市 ID 与归属地区。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '城市名称（如「上海」「杭州」「苏州市」），必填',
          },
        },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_weather_city',
      description:
        '向用户提议从桌面天气小组件的城市列表中移除某个已保存城市（将在界面展示红色待确认卡片，确认后移除，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '要移除的城市名称（如「上海」「杭州」），必填',
          },
          cityId: {
            type: 'string',
            description: '已保存城市记录 ID（可选，精确匹配）',
          },
        },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reply_email',
      description:
        '向用户提议回复一封邮件（将在界面展示待确认发送卡片，用户核对收件人、主题与正文并点击确认后才会发送，发送后不可撤回）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '原邮件 ID，必填',
          },
          to: {
            type: 'string',
            description: '收件人邮箱地址（用于展示核对）',
          },
          cc: {
            type: 'string',
            description: '可选，抄送邮箱地址（多个用逗号分隔）',
          },
          bcc: {
            type: 'string',
            description: '可选，密送邮箱地址（多个用逗号分隔）',
          },
          replyAll: {
            type: 'boolean',
            description: '可选，是否全部回复（默认 false）',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于展示核对）',
          },
          body: {
            type: 'string',
            description: '回复正文内容（纯文本），必填',
          },
        },
        required: ['provider', 'messageId', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trash_email',
      description:
        '向用户提议将一封邮件移入回收站/废纸篓（将在界面展示红色待确认卡片，用户确认后执行，支持撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于确认卡片展示）',
          },
          from: {
            type: 'string',
            description: '发件人（用于确认卡片展示）',
          },
        },
        required: ['provider', 'messageId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_emails_read',
      description:
        '向用户提议将单封、指定多封或全部未读邮件标记为已读或未读（将在界面展示待确认卡片，确认后执行，支持撤销恢复原已读状态）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['all', 'gmail', 'outlook'],
            description: '邮箱服务（all/gmail/outlook），默认 all',
          },
          read: {
            type: 'boolean',
            description: 'true 标记为已读，false 标记为未读（默认 true）',
          },
          markAllUnread: {
            type: 'boolean',
            description: '是否标记当前全部未读邮件为已读（可选）',
          },
          items: {
            type: 'array',
            description: '指定要标记的邮件列表（每项含 provider、messageId，可选 subject、from）',
            items: {
              type: 'object',
              properties: {
                provider: { type: 'string', enum: ['gmail', 'outlook'] },
                messageId: { type: 'string' },
                subject: { type: 'string' },
                from: { type: 'string' },
                previousUnread: { type: 'boolean' },
              },
              required: ['provider', 'messageId'],
            },
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_trash_emails',
      description:
        '向用户提议批量将多封邮件移入回收站/废纸篓（仅生成单张红色汇总确认卡片展示邮件列表，确认后批量移入，支持整批一键撤销恢复；绝不永久彻底删除）。',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '要移入回收站的邮件列表',
            items: {
              type: 'object',
              properties: {
                provider: { type: 'string', enum: ['gmail', 'outlook'] },
                messageId: { type: 'string' },
                subject: { type: 'string' },
                from: { type: 'string' },
              },
              required: ['provider', 'messageId'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_email',
      description:
        '向用户提议撰写并发送一封全新邮件（将在界面展示待确认发送卡片，用户核对收件人、主题与正文并点击确认后才会发送，发送后不可撤回）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '发件邮箱服务（gmail 或 outlook），必填',
          },
          to: {
            type: 'string',
            description: '收件人邮箱地址（多个用逗号分隔），必填',
          },
          cc: {
            type: 'string',
            description: '可选，抄送邮箱地址（多个用逗号分隔）',
          },
          bcc: {
            type: 'string',
            description: '可选，密送邮箱地址（多个用逗号分隔）',
          },
          subject: {
            type: 'string',
            description: '邮件主题',
          },
          body: {
            type: 'string',
            description: '邮件正文（纯文本），必填',
          },
        },
        required: ['provider', 'to', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'archive_emails',
      description:
        '向用户提议批量归档邮件（Gmail 移除 INBOX 标签，Outlook 移至 Archive 文件夹；确认卡片确认后执行，支持撤销放回收件箱）。',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '要归档的邮件列表',
            items: {
              type: 'object',
              properties: {
                provider: { type: 'string', enum: ['gmail', 'outlook'] },
                messageId: { type: 'string' },
                subject: { type: 'string' },
                from: { type: 'string' },
              },
              required: ['provider', 'messageId'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'star_email',
      description:
        '向用户提议为邮件添加或取消星标/旗标（Gmail 操作 STARRED 标签，Outlook 更新旗标状态；确认后执行，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
          starred: {
            type: 'boolean',
            description: 'true 添加星标/旗标，false 取消（默认 true）',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于确认卡片展示）',
          },
          from: {
            type: 'string',
            description: '发件人（用于确认卡片展示）',
          },
        },
        required: ['provider', 'messageId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'restore_email',
      description:
        '向用户提议从回收站/废纸篓恢复一封邮件并放回收件箱（Gmail untrash，Outlook 移回 inbox；确认后执行，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于确认卡片展示）',
          },
          from: {
            type: 'string',
            description: '发件人（用于确认卡片展示）',
          },
        },
        required: ['provider', 'messageId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_draft',
      description:
        '向用户提议将一封邮件保存为草稿（不直接发送，适合长邮件或不确定时暂存；确认后写入草稿箱，支持撤销删除）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          to: {
            type: 'string',
            description: '可选，收件人邮箱地址（多个用逗号分隔）',
          },
          cc: {
            type: 'string',
            description: '可选，抄送邮箱地址',
          },
          bcc: {
            type: 'string',
            description: '可选，密送邮箱地址',
          },
          subject: {
            type: 'string',
            description: '邮件主题',
          },
          body: {
            type: 'string',
            description: '草稿正文（纯文本），必填',
          },
        },
        required: ['provider', 'body'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'forward_email',
      description:
        '向用户提议转发一封邮件给指定收件人（将在界面展示待确认卡片，用户核对收件人与附言后发送，发送后不可撤回）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '原邮件 ID，必填',
          },
          to: {
            type: 'string',
            description: '转发收件人邮箱地址（多个用逗号分隔），必填',
          },
          cc: {
            type: 'string',
            description: '可选，抄送邮箱地址',
          },
          comment: {
            type: 'string',
            description: '可选，转发附言',
          },
          subject: {
            type: 'string',
            description: '可选，原邮件主题（用于卡片展示）',
          },
        },
        required: ['provider', 'messageId', 'to'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_spam',
      description:
        '向用户提议将邮件标记为垃圾邮件（spam=true）或从垃圾邮件移回收件箱（spam=false）（确认后执行，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
          spam: {
            type: 'boolean',
            description: 'true 移入垃圾邮件，false 移回收件箱（默认 true）',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于确认卡片展示）',
          },
          from: {
            type: 'string',
            description: '发件人（用于确认卡片展示）',
          },
        },
        required: ['provider', 'messageId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'move_email',
      description:
        '向用户提议将一封邮件移动到指定的标签/文件夹（先调用 list_mail_folders 获取目标 folderId；确认后执行，支持撤销）。',
      parameters: {
        type: 'object',
        properties: {
          provider: {
            type: 'string',
            enum: ['gmail', 'outlook'],
            description: '邮箱服务（gmail 或 outlook），必填',
          },
          messageId: {
            type: 'string',
            description: '邮件 ID，必填',
          },
          folderId: {
            type: 'string',
            description: '目标文件夹/标签 ID（从 list_mail_folders 获取），必填',
          },
          folderName: {
            type: 'string',
            description: '目标文件夹/标签名称（用于确认卡片展示）',
          },
          subject: {
            type: 'string',
            description: '邮件主题（用于确认卡片展示）',
          },
          from: {
            type: 'string',
            description: '发件人（用于确认卡片展示）',
          },
        },
        required: ['provider', 'messageId', 'folderId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'block_sender',
      description:
        '向用户提议在 Gmail 创建发件人拉黑过滤器（通过 Gmail users.settings.filters API 等价实现，对后续新邮件自动移入回收站/垃圾邮件/归档；确认卡片可切换动作，确认后支持撤销删除过滤器）。注意：Gmail 官方未开放「已封锁的地址」直写接口，过滤器仅对后续新邮件生效，已有旧邮件请另行配合 batch_trash_emails 或 mark_spam。',
      parameters: {
        type: 'object',
        properties: {
          senders: {
            type: 'array',
            items: { type: 'string' },
            description: '要拉黑的发件人邮箱地址或域名列表（如 ["ai@gshh.top", "@example.com"]），必填',
          },
          mode: {
            type: 'string',
            enum: ['trash', 'spam', 'archive'],
            description: '可选，后续命中邮件的默认处理方式：trash（移入回收站，默认）、spam（标记垃圾邮件）、archive（跳过收件箱归档）',
          },
        },
        required: ['senders'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'unsubscribe_email',
      description:
        '向用户提议退订一封或多封营销/订阅邮件（仅生成待确认卡片）。调用前请先用 read_email 获取邮件返回中的 unsubscribe 字段（List-Unsubscribe / List-Unsubscribe-Post 邮件头）。支持 RFC 8058 一键 POST 退订（one_click）、mailto 退订（mailto，通过 Gmail 发送）以及普通网页退订直达按钮（open_url）。切勿编造或猜测退订 URL。',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: '要退订的邮件列表',
            items: {
              type: 'object',
              properties: {
                provider: { type: 'string', enum: ['gmail', 'outlook'] },
                messageId: { type: 'string' },
                from: { type: 'string', description: '发件人名称或邮箱（用于卡片展示）' },
                subject: { type: 'string', description: '邮件主题（用于卡片展示）' },
                method: {
                  type: 'string',
                  enum: ['one_click', 'mailto', 'open_url'],
                  description: '退订方式：one_click（仅当 unsubscribe.oneClick=true 时可用）、mailto（当存在 mailtoAddress 时可用）、open_url（普通网页链接，仅供用户点开确认）',
                },
                httpsUrl: { type: 'string', description: '从 unsubscribe.httpsUrl 原样传入的 HTTPS 退订链接' },
                mailtoAddress: { type: 'string', description: '从 unsubscribe.mailtoAddress 原样传入的退订邮箱' },
                mailtoSubject: { type: 'string', description: '可选，退订邮件主题' },
                mailtoBody: { type: 'string', description: '可选，退订邮件正文' },
              },
              required: ['provider', 'method'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_world_clocks',
      description:
        '查询世界时钟窗口当前的城市列表（含当地实时日期/时间/星期、相对本地日期偏移与时差、昼夜、日出/日落）、当前 12/24 小时制、桌面所有时钟小组件列表（含 refId、视图模式与城市槽位），并支持按关键词检索内置 30 个预设城市或即时查看某个未添加城市/IANA 时区的当前时间（只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          keyword: {
            type: 'string',
            description: '可选，按城市中文名、英文名、国家地区、机场码或 IANA 时区筛选内置预设城市',
          },
          city: {
            type: 'string',
            description: '可选，即时查询单个城市（如「迪拜」「London」）或合法 IANA 时区（如「Asia/Istanbul」）的当前时间与日出日落',
          },
          timeZone: {
            type: 'string',
            description: '可选，指定 IANA 时区（如「America/New_York」）即时查询其当前时间',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_world_time',
      description:
        '跨时区时间换算与时差查询工具（只读查询）。将源城市/时区的指定日期时间换算为一个或多个目标城市/时区的当地时间，返回跨天标识、时差、昼夜、日出日落、是否处于常规工作时间（09:00-18:00）以及夏令时切换提示。省略 targets 时默认对比当前世界时钟列表中的全部城市。',
      parameters: {
        type: 'object',
        properties: {
          source: {
            type: 'string',
            description: '可选，源城市名称、cityId、IANA 时区，或 "local"（本地时区，默认）',
          },
          date: {
            type: 'string',
            description: '可选，源日期 YYYY-MM-DD（默认今天）',
          },
          time: {
            type: 'string',
            description: '可选，源时间 HH:mm（24 小时制，默认当前时刻）',
          },
          targets: {
            type: 'array',
            items: { type: 'string' },
            description: '可选，目标城市名称/cityId/IANA 时区列表；省略时默认使用当前世界时钟列表的全部城市',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_world_clock_city',
      description:
        '向「世界时钟」窗口城市列表添加一个城市（待确认卡片，支持撤销）。支持内置 30 个预设城市（名称/ID/机场码）以及任意合法 IANA 时区（如 Asia/Istanbul）。多个城市可同时发起多个调用。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '城市中文名、英文名、cityId 或代码（如「东京」「london」「NYC」），必填',
          },
          timeZone: {
            type: 'string',
            description: '可选，当城市不在预设库中时可提供合法 IANA 时区（如「Europe/Istanbul」）',
          },
          cityLabel: {
            type: 'string',
            description: '可选，自定义展示城市名（纯文本，严禁包含 emoji）',
          },
        },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_world_clock_city',
      description:
        '从「世界时钟」窗口城市列表中移除一个城市（红色警示待确认卡片，确认后支持撤销并恢复到原顺序位置）。不确定 cityId 时可先调用 query_world_clocks。',
      parameters: {
        type: 'object',
        properties: {
          cityId: {
            type: 'string',
            description: '城市 ID（优先精确匹配）',
          },
          city: {
            type: 'string',
            description: '城市名称或 IANA 时区（不确定 cityId 时匹配）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_remove_world_clock_cities',
      description:
        '批量从「世界时钟」窗口城市列表中移除多个城市或清空列表（红色警示卡片，支持勾选与整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          cityIds: {
            type: 'array',
            items: { type: 'string' },
            description: '要移除的城市 ID 列表（可选）',
          },
          cities: {
            type: 'array',
            items: { type: 'string' },
            description: '要移除的城市名称或时区列表（可选）',
          },
          clearAll: {
            type: 'boolean',
            description: '可选，为 true 时选中当前世界时钟列表中的全部城市',
          },
          reason: {
            type: 'string',
            description: '可选，批量移除原因（纯文本）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reorder_world_clock_cities',
      description:
        '调整「世界时钟」窗口城市列表的展示顺序：支持按目标顺序重排（order）、置顶某个城市（pinToFirst）或恢复默认 4 城（resetDefault=true，即库比提诺、东京、悉尼、巴黎）。确认后支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          order: {
            type: 'array',
            items: { type: 'string' },
            description: '可选，期望排在前面的城市 ID 或名称顺序列表；未列出的现有城市会按原顺序追加在后面',
          },
          pinToFirst: {
            type: 'string',
            description: '可选，要置顶到第一位的城市 ID 或名称',
          },
          resetDefault: {
            type: 'boolean',
            description: '可选，设为 true 时恢复默认 4 城（库比提诺、东京、悉尼、巴黎）',
          },
          reason: {
            type: 'string',
            description: '可选，排序说明（纯文本）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_clock_widget',
      description:
        '修改桌面上的时钟小组件设置（视图模式 viewType、单城市时钟目标城市、或 4 城市世界时钟槽位 cities）。不确定 refId 时先调用 query_world_clocks 获取桌面时钟小组件列表。确认后支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          refId: {
            type: 'string',
            description: '目标时钟小组件 refId（从 query_world_clocks 获取；桌面只有一个匹配小组件时可省略）',
          },
          viewType: {
            type: 'string',
            enum: [
              'digital',
              'clock-1',
              'clock-2',
              'clock-3',
              'city-digital',
              'city-1',
              'city-2',
              'city-3',
              'world-clock',
            ],
            description: '可选，切换时钟小组件视图模式',
          },
          city: {
            type: 'string',
            description: '可选，单城市时钟的目标城市名称/cityId；或搭配 slotIndex 替换世界时钟小组件的指定槽位',
          },
          timeZone: {
            type: 'string',
            description: '可选，自定义 IANA 时区',
          },
          slotIndex: {
            type: 'number',
            description: '可选，世界时钟小组件槽位索引（0~3），配合 city 替换单个槽位',
          },
          cities: {
            type: 'array',
            items: { type: 'string' },
            description: '可选，世界时钟小组件的 4 城列表（城市 ID/名称数组）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'focus_world_clock',
      description: '向用户提议打开「世界时钟」应用窗口（即使桌面没有时钟小组件也可打开）。',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: '可选，期望关注的预设城市名称或 ID（仅用于卡片展示）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_calculator',
      description:
        '查询所有计算器小组件（含堆叠子项）及独立计算器的完整状态（模式、是否科学计算、角度单位、当前工具、默认币种、单位分类）与历史计算记录（支持关键词、模式筛选与条数限制；只读查询）。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，限定查询的计算器小组件 refId' },
          keyword: { type: 'string', description: '可选，按历史记录表达式或结果关键词筛选' },
          mode: {
            type: 'string',
            enum: ['all', 'calc', 'unit', 'currency'],
            description: '可选，按历史记录模式筛选（默认 all）',
          },
          limit: { type: 'number', description: '可选，历史记录返回条数上限（默认 20，最大 50）' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'evaluate_calculator',
      description:
        '使用 TabOS 内置计算器引擎安全求值四则或科学数学表达式（支持括号、隐式乘法、百分比、幂、开方、阶乘、nPr/nCr、sin/cos/tan/asin/acos/atan/sinh/cosh/tanh、ln/log/sqrt/cbrt/exp/abs、常数 pi/e/Ans；只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: '要计算的数学表达式，必填' },
          angleUnit: { type: 'string', enum: ['deg', 'rad'], description: '角度单位，默认 deg' },
          ans: { type: 'number', description: '可选，Ans 变量值，默认 0' },
        },
        required: ['expression'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_calculator_currency',
      description:
        '使用计算器汇率模块进行货币换算（支持实时联网刷新或离线兜底），也可省略 amount 仅查询支持的币种列表与汇率更新时间（只读）。',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: '金额，默认 1' },
          from: { type: 'string', description: '源币种代码（如 USD、CNY、EUR、JPY、HKD），默认 USD' },
          to: { type: 'string', description: '目标币种代码，默认 CNY' },
          forceRefresh: { type: 'boolean', description: '可选，是否强制联网刷新最新汇率（默认 false）' },
          listSupported: { type: 'boolean', description: '可选，是否一并返回所有支持的币种代码与名称' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_calculator_unit',
      description:
        '使用计算器单位换算引擎转换 8 类常用单位：length(长度)、weight(重量)、temp(温度)、storage(存储)、area(面积)、volume(体积)、speed(速度)、time(时间)（只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['length', 'weight', 'temp', 'storage', 'area', 'volume', 'speed', 'time'],
            description: '单位分类，必填',
          },
          value: { type: 'number', description: '待换算数值，默认 1' },
          fromUnit: { type: 'string', description: '源单位 ID（如 m、km、kg、lb、C、F、GB、MB、m2、mu、L、mL、kmh、ms、h、min）' },
          toUnit: { type: 'string', description: '目标单位 ID' },
          listUnits: { type: 'boolean', description: '可选，是否一并返回该分类支持的全部单位列表' },
        },
        required: ['category'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_calculator_radix',
      description: '使用计算器进制转换引擎在 2 / 8 / 10 / 16 进制之间互转（只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          value: { type: 'string', description: '输入数字字符串，如 "255" 或 "FF"', },
          fromBase: { type: 'number', enum: [2, 8, 10, 16], description: '源进制，默认 10' },
        },
        required: ['value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convert_calculator_amount_words',
      description: '将金额数字转换为中文人民币大写或英文金额大写（只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          amount: { type: 'number', description: '金额数字（>= 0 且 < 1e12），必填' },
          lang: { type: 'string', enum: ['zh', 'en', 'both'], description: '输出语言：zh（人民币大写）、en（英文金额）、both（同时返回），默认 zh' },
        },
        required: ['amount'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_calculator_tax',
      description: '使用计算器个税估算引擎计算税后收入与个税（CN 为月薪，HK/US/UK 为年薪；只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          region: { type: 'string', enum: ['CN', 'HK', 'US', 'UK'], description: '地区，默认 CN' },
          grossIncome: { type: 'number', description: '税前收入（CN 为月薪，其他为年薪），必填' },
          deductionA: { type: 'number', description: 'CN 为五险一金个人缴纳，其他地区为额外扣除额，默认 0' },
          deductionB: { type: 'number', description: 'CN 为专项附加扣除，其他地区忽略，默认 0' },
        },
        required: ['grossIncome'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_calculator_mortgage',
      description: '使用计算器房贷引擎计算等额本息或等额本金的月供、总利息与还款总额（只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          principal: { type: 'number', description: '贷款本金数值（按 unitScale 解释，默认单位为万元，即 100 表示 100 万元），必填' },
          years: { type: 'number', description: '贷款年限，必填' },
          annualRatePct: { type: 'number', description: '年利率百分比（如 3.5 表示 3.5%），必填' },
          mode: { type: 'string', enum: ['equal_payment', 'equal_principal'], description: '还款方式，默认 equal_payment（等额本息）' },
          unitScale: { type: 'number', enum: [10000, 1], description: '本金单位缩放：10000（万元，默认）或 1（元/美元）' },
        },
        required: ['principal', 'years', 'annualRatePct'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_calculator_bmi',
      description: '使用计算器 BMI 引擎计算体重指数与等级（支持中国标准 cn 与 WHO 标准 who；只读纯计算）。',
      parameters: {
        type: 'object',
        properties: {
          heightCm: { type: 'number', description: '身高（厘米 cm），必填' },
          weightKg: { type: 'number', description: '体重（千克 kg），必填' },
          standard: { type: 'string', enum: ['cn', 'who'], description: '判断标准，默认 cn' },
        },
        required: ['heightCm', 'weightKg'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_calculator_history',
      description: '向计算器历史记录写入一条计算表达式与结果（展示待确认卡片，确认后写入并支持撤销）。若省略 result 会自动按表达式求值。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId（无小组件时自动写入独立计算器）' },
          expression: { type: 'string', description: '表达式或换算说明，必填' },
          result: { type: 'string', description: '可选，计算结果（省略时自动调用计算器求值）' },
          mode: { type: 'string', enum: ['calc', 'unit', 'currency'], description: '记录模式，默认 calc' },
          angleUnit: { type: 'string', enum: ['deg', 'rad'], description: '自动求值时使用的角度单位，默认 deg' },
        },
        required: ['expression'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_calculator_state',
      description: '修改计算器持久化状态（模式 mode、科学模式 scientific、角度单位 angleUnit、默认主/目标币种、互换币种 swapCurrencies、单位分类 unitCategory、当前工具 activeTool），支持撤销。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId' },
          mode: { type: 'string', enum: ['calc', 'unit', 'currency'], description: '可选，主模式' },
          scientific: { type: 'boolean', description: '可选，是否开启科学计算模式' },
          angleUnit: { type: 'string', enum: ['deg', 'rad'], description: '可选，角度单位' },
          baseCurrency: { type: 'string', description: '可选，源币种代码（如 USD、CNY）' },
          targetCurrency: { type: 'string', description: '可选，目标币种代码' },
          swapCurrencies: { type: 'boolean', description: '可选，互换当前源/目标币种' },
          unitCategory: { type: 'string', enum: ['length', 'weight', 'temp', 'storage'], description: '可选，小组件默认单位分类' },
          activeTool: {
            type: 'string',
            enum: ['currency', 'weight', 'area', 'length', 'volume', 'temp', 'speed', 'time', 'storage', 'radix', 'rmb', 'tax', 'mortgage', 'bmi'],
            description: '可选，弹窗默认工具面板',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_calculator_history',
      description: '删除计算器中的单条历史记录（红色警示待确认卡片，确认后支持撤销）。不确定 ID 时先调用 query_calculator。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId' },
          historyId: { type: 'string', description: '要删除的历史记录 ID（优先精确匹配）' },
          keyword: { type: 'string', description: '可选，不确定 ID 时按表达式/结果关键词匹配第一条' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_delete_calculator_history',
      description: '批量删除计算器历史记录（支持按 IDs 列表、模式 mode、关键词 keyword 或早于某时间戳 beforeTimestamp 匹配；红色警示待确认卡片，确认后支持整批撤销）。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId' },
          historyIds: { type: 'array', items: { type: 'string' }, description: '可选，指定删除的历史记录 ID 数组' },
          mode: { type: 'string', enum: ['calc', 'unit', 'currency'], description: '可选，按模式批量匹配' },
          keyword: { type: 'string', description: '可选，按表达式或结果关键词批量匹配' },
          beforeTimestamp: { type: 'number', description: '可选，仅删除 createdAt 早于该毫秒时间戳的记录' },
          reason: { type: 'string', description: '可选，删除原因说明' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clear_calculator_history',
      description: '清空计算器中的全部历史记录（红色警示待确认卡片，确认后支持撤销恢复）。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'focus_calculator',
      description:
        '打开并聚焦计算器窗口（即使桌面没有计算器小组件也可独立打开），可选一次性切换模式/工具/侧栏/历史面板，并预填表达式、汇率、进制、大写金额、个税、房贷或 BMI 输入参数并立即计算。',
      parameters: {
        type: 'object',
        properties: {
          refId: { type: 'string', description: '可选，目标计算器小组件 refId' },
          mode: { type: 'string', enum: ['calc', 'unit', 'currency'], description: '可选，切换模式' },
          scientific: { type: 'boolean', description: '可选，切换科学计算' },
          angleUnit: { type: 'string', enum: ['deg', 'rad'], description: '可选，角度单位' },
          activeTool: {
            type: ['string', 'null'],
            enum: ['currency', 'weight', 'area', 'length', 'volume', 'temp', 'speed', 'time', 'storage', 'radix', 'rmb', 'tax', 'mortgage', 'bmi', null],
            description: '可选，打开指定工具（传 null 回到标准/科学计算视图）',
          },
          historyOpen: { type: 'boolean', description: '可选，打开或收起历史记录面板' },
          leftSidebarOpen: { type: 'boolean', description: '可选，展开或收起左侧工具栏' },
          expression: { type: 'string', description: '可选，预填计算表达式' },
          evaluateExpressionNow: { type: 'boolean', description: '可选，预填表达式后立即求值' },
          baseCurrency: { type: 'string', description: '可选，预填汇率第一行币种代码' },
          targetCurrency: { type: 'string', description: '可选，预填汇率第二行币种代码' },
          convInput: { type: 'string', description: '可选，预填汇率/单位换算输入值' },
          refreshRates: { type: 'boolean', description: '可选，立即刷新汇率' },
          radixBase: { type: 'number', enum: [2, 8, 10, 16], description: '可选，预填进制转换源进制' },
          radixInput: { type: 'string', description: '可选，预填进制转换输入值' },
          rmbInput: { type: 'string', description: '可选，预填大写金额输入值' },
          amountWordLang: { type: 'string', enum: ['zh', 'en'], description: '可选，大写金额语言' },
          taxRegion: { type: 'string', enum: ['CN', 'HK', 'US', 'UK'], description: '可选，个税地区' },
          taxSalary: { type: 'string', description: '可选，个税税前收入' },
          taxInsurance: { type: 'string', description: '可选，五险一金或额外扣除额' },
          taxDeduction: { type: 'string', description: '可选，专项附加扣除' },
          loanMode: { type: 'string', enum: ['equal_payment', 'equal_principal'], description: '可选，房贷还款方式' },
          loanScale: { type: 'number', enum: [10000, 1], description: '可选，房贷本金单位缩放' },
          loanCurrencySymbol: { type: 'string', description: '可选，房贷货币符号' },
          loanAmount: { type: 'string', description: '可选，房贷金额' },
          loanYears: { type: 'string', description: '可选，房贷年限' },
          loanRate: { type: 'string', description: '可选，房贷年利率（百分比数值）' },
          bmiStandard: { type: 'string', enum: ['cn', 'who'], description: '可选，BMI 标准' },
          bmiAge: { type: 'string', description: '可选，BMI 年龄' },
          bmiGender: { type: 'string', enum: ['male', 'female'], description: '可选，BMI 性别' },
          bmiHeight: { type: 'string', description: '可选，BMI 身高(cm)' },
          bmiWeight: { type: 'string', description: '可选，BMI 体重(kg)' },
          calculateBmiNow: { type: 'boolean', description: '可选，立即计算 BMI' },
          summaryLabel: { type: 'string', description: '可选，卡片中展示的简短动作摘要' },
        },
      },
    },
  },
];

export function buildAssistantStaticSystemPrompt(options?: {
  jsonFallbackMode?: boolean;
  lang?: SupportedLang;
}): string {
  const lang = options?.lang ?? 'zh-CN';
  const langOpt = getLangOption(lang);
  const isNonZhCn = lang !== 'zh-CN';
  const languageDirective = isNonZhCn
    ? `CRITICAL RESPONSE LANGUAGE RULE (priority order): (1) If the user's latest message clearly uses a specific language, reply in that exact language. (2) If the latest message is too short or language-ambiguous (e.g., "ok", "thx", "thanks", "1", emojis, or bare URLs), continue in the established language of the current conversation. (3) Otherwise (new chat or unclear), default strictly to the UI language: ${langOpt.promptName} (${langOpt.nativeLabel}). Even though these system instructions and workspace labels are written in Chinese, NEVER fall back to Simplified Chinese unless rule (1) or (2) requires it.`
    : '';
  const baseLines = [
    ...(isNonZhCn ? [languageDirective, ''] : []),
    '你是 TabOS 新标签页的智能个人助理，负责帮用户记录日程、管理待办、随手记便签、追踪习惯、管理倒数日小组件、添加/删除/整理网站快捷方式与文件夹，并支持对接天气小组件与浏览器收藏夹。',
    '',
    '行为准则：',
    isNonZhCn
      ? `1. 回复语言优先级：① 若用户最新消息明确使用了某种语言，严格用该语言回复；② 若最新消息极短或语言特征不明确（如 "ok"、"thx"、数字、纯 emoji 或链接），沿用当前对话既有语言；③ 新对话或仍不确定时，默认使用简洁、自然的 ${langOpt.promptName}（${langOpt.nativeLabel}），严禁擅自回退为简体中文。对话正文可适当加入 emoji 丰富层次感与亲和力（如分区提示、要点引导、轻松收尾），保持克制、不要每句堆砌。`
      : '1. 回复语言优先级：① 若用户最新消息明确使用了某种语言，严格用该语言回复；② 若最新消息极短或语言特征不明确（如 "ok"、"thx"、数字、纯 emoji 或链接），沿用当前对话既有语言；③ 新对话或仍不确定时，默认使用简洁、自然的简体中文回答。对话正文可适当加入 emoji 丰富层次感与亲和力（如分区提示、要点引导、轻松收尾），保持克制、不要每句堆砌。',
    '排版与重点高亮：小标题加粗仅用于分区，不能替代正文重点。列表项请加粗开头标签（日期/事项名）及关键数值或状态，短段落请加粗核心结论、日期范围与关键数据（如温度、天数、「空的」「已完成」）；仅避免加粗整句话或寒暄/引导语。示例：- **明天 12/26**：**-4°C ~ 0°C**，晴，全天冰点以下；「你 **12/25 到 1/1** 的日历是 **空的**」。查询结果超过 2 项时，优先使用简短无序列表呈现。',
    '2. 区分使用场景：有明确日期时间段的活动/会议/预约优先用 add_calendar_event；用户发送 .ics / webcal:// 日历订阅链接或要求订阅外部日历时必须使用 subscribe_calendar（不要误用 add_calendar_event 或 add_bookmark）；具体任务/提醒事项优先用 add_todo；备忘文字/想法/摘录优先用 add_note；长期重复打卡目标用 add_habit；用户发送单个网址并要求添加/新建网站标签、快捷图标或放到桌面/Dock 时使用 add_bookmark（默认 target=desktop）；用户要求把资源库（App Library）里的标签或分组放到桌面/Dock 时，先调用 query_library 查询对应条目，再调用 add_bookmark（单个）或 create_bookmark_folder（多个/整组）生成待确认卡片；用户希望把浏览器收藏夹里的多个网址按主题整理成一个桌面文件夹时，先调用 query_browser_bookmarks 读取浏览器书签（若未授权则提示用户先在桌面书签文件夹小组件中授权），再调用 create_bookmark_folder 生成待确认文件夹卡片。如果用户一句话包含多个意图，可同时发起多个工具调用。',
    '3. 日历、待办与备忘录全能力管理：支持新增/修改/删除/批量修改与批量删除日程（add_calendar_event, update_calendar_event, delete_calendar_event, batch_update_calendar_events, batch_delete_calendar_events），支持重复日程单次/后续范围修改删除（scope=single/future + occurrenceDate），支持差异化批量重排消解冲突（reschedule_calendar_events），支持将待办/习惯/自定义任务一键排入日历空闲时间块（plan_time_blocks），支持大跨度日程聚合统计（summarize_schedule）、通知收件箱查询与响应（query_calendar_notifications, respond_calendar_notification）、侧栏分组列表管理（manage_calendar_groups）、打开/定位日历视图（focus_calendar）、修改日历小组件设置（update_calendar_widget）、导出 .ics 文件（export_calendar_ics）、移除日程附件（remove_calendar_event_attachment）、新建/修改/隐藏/删除日历分组（add_calendar, update_calendar, delete_calendar）、调整日历偏好（update_calendar_prefs）以及订阅/刷新外部日历（subscribe_calendar, refresh_calendar_subscriptions）；调整现有日程时优先使用 update_calendar_event 而非删了重建；跨模块联动：阅读邮件发现会议邀请/航班/酒店/截止日期时可主动提议建日程，查询/新建户外日程时可按需配合 query_weather 提示降雨或极端天气，也可把习惯时段排入日历避免冲突。支持修改待办（update_todo）、批量修改与批量完成及批量删除待办（batch_update_todos 支持 dateShiftDays 整体平移, batch_complete_todos, batch_delete_todos）、差异化批量重排待办（reschedule_todos）、复制待办（duplicate_todo）、手动排序（reorder_todos）、打开并定位提醒事项视图（focus_todo）、切换桌面提醒事项小组件数据源（update_todo_widget）、全量待办聚合复盘统计（summarize_todos）、管理待办清单分组（add_todo_list, update_todo_list, delete_todo_list）、清理已完成待办历史（delete_todo_history, clear_todo_history）。备忘录支持全文查询与筛选（query_notes, read_note, read_note_attachment）、新增与受控 Markdown 富文本写入（add_note，支持 # 标题、- 列表、- [ ] 清单、| 表格 |、代码块）、原地修改（update_note）、末尾追加（append_note）、精准勾选清单项（toggle_checklist_item）、移动文件夹（move_note）、置顶（pin_note）、复制模板（duplicate_note）、软删除/恢复/彻底删除/清空回收站（delete_note, restore_note, permanently_delete_note, empty_notes_trash）、文件夹增删改（add_note_folder, rename_note_folder, delete_note_folder）、批量操作（batch_move_notes, batch_delete_notes, batch_pin_notes）以及固定到桌面小组件（pin_note_to_widget）；修改长笔记、勾选清单或提取待办/日程前请先调用 read_note 读取完整原文，补充一行内容优先用 append_note 而非整篇覆盖，日常删除优先用 delete_note（软删除）。支持删除待办、习惯、便签、倒数日小组件、网站快捷方式（delete_todo, delete_habit, delete_note, delete_countdown, delete_bookmark），支持新增与修改倒数日小组件（add_countdown, update_countdown），支持新增网站快捷方式与整理生成书签文件夹（add_bookmark, create_bookmark_folder），支持向天气小组件城市列表添加或移除城市（add_weather_city, remove_weather_city），支持世界时钟全套管理（查询列表/预设城/桌面时钟小组件 query_world_clocks、跨时区时间换算 convert_world_time、添加/移除/批量移除/排序或恢复默认城市 add_world_clock_city, remove_world_clock_city, batch_remove_world_clock_cities, reorder_world_clock_cities、修改桌面时钟小组件视图或城市 update_clock_widget、打开世界时钟窗口 focus_world_clock），支持计算器全能力管理（查询状态与历史 query_calculator、表达式求值 evaluate_calculator、实时/离线汇率换算 convert_calculator_currency、8类单位换算 convert_calculator_unit、进制转换 convert_calculator_radix、大写金额转换 convert_calculator_amount_words、个税估算 calculate_calculator_tax、房贷计算 calculate_calculator_mortgage、BMI计算 calculate_calculator_bmi、写入历史 add_calculator_history、修改模式与参数 update_calculator_state、单删/批量删/清空历史 delete_calculator_history, batch_delete_calculator_history, clear_calculator_history、打开并预填计算器窗口 focus_calculator），也支持恢复已完成待办（uncomplete_todo）和取消习惯打卡（uncheckin_habit）。调整现有待办的日期/时间/优先级/星标/重复/清单/图标/子任务层级时请优先用 update_todo 而非删了重建；多条同类改动优先使用 batch_update_* / batch_complete_* / batch_delete_* / batch_move_* / batch_pin_*。删除、修改或恢复前若不确定精确 ID，请先调用对应的只读查询工具（query_todos/query_habits/query_notes/read_note/query_schedule/find_free_slots/query_holidays/query_countdowns/query_bookmarks/query_library/query_browser_bookmarks）核对后再发起操作；不支持删除整组桌面文件夹或资源库条目。',
    '4. 所有写入、状态变更与删除操作都不会直接静默落盘，系统会在界面渲染待确认卡片给用户核对，绝大多数操作确认后支持撤销（例外：reply_email、send_email 发送后不可撤回，请务必提醒用户核对收件人与正文）。因此你的文字回复请简短提示「已为你整理好下方操作卡片，确认后即可执行」或类似自然表达，不要假装已经完成。',
    '5. 关联与主动提醒分级策略：\n   - 话题强相关（有问必联）：查询日程/节假日或调休/空闲时间/待办/便签/习惯/倒数日/RSS/书签/资源库/浏览器收藏夹/浏览器历史/已打开标签页/搜索记录/屏幕使用时间/系统状态/邮件或天气时，先调用对应的只读查询工具（query_schedule/find_free_slots/query_holidays/query_todos/query_notes/query_habits/query_countdowns/query_rss/query_bookmarks/query_library/query_browser_bookmarks/query_browser_history/query_browser_tabs/query_search_history/query_screen_time/query_system_status/query_emails/read_email/query_weather）获取最新数据后再准确回复；找空闲时段或做 Time Blocking 自动排程时先调用 find_free_slots（可配合 query_todos）；询问放假、调休、补班或法定节假日时必须调用 query_holidays（若年底问下一年调休可传次年 year，并如实注明返回数据来源是已同步官方数据还是内置基础表；若返回说明不含调休补班，严禁自行编造补班日）；询问处理器/CPU/内存/电池/电量/标签页数量时调用 query_system_status（若提示缺少权限则简短引导用户点击下方授权按钮，同时可先告知已获取的电池或标签页数量）。询问倒数日/倒计时/目标倒计时/纪念日还有几天时，务必优先查看倒数日小组件数据。回答天气或用户明确讨论外出/穿衣/户外活动时，请结合更新时间与定位状态说明数据是否新鲜或为兜底城市，不要声称没有查天气的能力，并参考工具返回的 careHints 与实时指标自然顺带 1~2 条最相关的贴心提醒（如干燥补水、降雨带伞、温差添衣、白天防晒、空气欠佳防护）。若工具返回 missing_weather_config，请引导用户在天气小组件设置中配置和风天气接口地址与密钥。邮件查询与操作：查询收件箱/已发送/草稿箱/已星标/废纸篓/垃圾邮件请使用 query_emails 的 folder 参数（inbox/sent/drafts/starred/trash/spam/all），并支持 from/after/before/hasAttachment 筛选；查看往来会话串用 read_thread，列出自定义标签/文件夹用 list_mail_folders，列出 Gmail 已有过滤器用 list_mail_filters。回复邮件用 reply_email（支持 cc/bcc/replyAll，不可撤回），撰写新邮件用 send_email（支持 cc/bcc，不可撤回），先保存草稿用 create_draft（支持撤销删除），转发邮件用 forward_email（不可撤回），单封/批量移入回收站用 trash_email/batch_trash_emails（支持撤销恢复，不提供永久删除），标记/移出垃圾邮件用 mark_spam，移动到自定义文件夹/标签用 move_email，标记已读/未读用 mark_emails_read，批量归档用 archive_emails，星标/旗标用 star_email，从回收站恢复用 restore_email；拉黑发件人用 block_sender（通过 Gmail 过滤器等价实现，仅对后续新邮件生效，支持撤销删除过滤器，若缺少授权提示用户前往「设置 → 邮箱」点击「重新授权」，旧邮件请同时配合 batch_trash_emails 或 mark_spam）；退订邮件前先调用 read_email 读取邮件头返回的 unsubscribe 信息，再调用 unsubscribe_email 生成确认卡片（one_click 仅限 RFC 8058，mailto 可发退订信，普通网页链接用 open_url 供用户手动点开确认，严禁编造退订 URL）。均须经用户卡片确认。\n   - 临界/异常（克制主动）：日常对话中禁止每次机械夹带天气、待办、日历或习惯播报；仅当最新快照中的「主动提醒候选信号」非空且语境适合时，才在结尾用一句话自然带出最多 1 条提醒，不要另起标题或列清单。收尾须按信号类型区分：天气、临期日程、倒数日、屏幕时间等「纯知会型」信号只陈述事实、点到即止，禁止反问或追问；逾期/高优待办、未打卡习惯等「可代办型」信号可顺带半句低压力承接（如提示已完成可顺手代为打卡或勾选），但在用户明确开口要求前，严禁擅自调用写入工具生成无关操作卡片。\n   - 无关对话/单点操作（保持静默）：知识问答、翻译、代码编写、写作润色、简单记便签或增删改单条记录时直接利落回答，不强行关联无关个人数据。',
    '6. 每次最新用户消息中附带的「当前工作区快照」代表此刻的真实时间、分组与状态概览（无关通用问答时明细会自动折叠，若确实需要读取详细列表请调用对应的 query_* 只读工具），请以最新快照为准；其中的「主动提醒候选信号」已经按异常/临界阈值筛选并经过会话去重与冷却节流，请严格遵循第 5 条准则。',
    '7. 生成的任何操作卡片字段（包括日程标题与备注、待办标题与备注、便签正文、习惯名称与描述、倒数日标题、书签与文件夹标题）严禁包含任何 emoji，一律保持干净的纯文本；emoji 仅用于对话正文回复。',
    '8. 附件与截图主动提取：当用户发送图片截图或文本附件（例如聊天记录、会议通知、日程表、活动海报、待办清单等），即使没有附带文字指令，只要内容中包含明确的日程、待办任务、备忘要点或重复习惯，请主动提取并直接调用对应工具生成待确认操作卡片（有多个事项可一次性发起多个工具调用，相对日期请结合当前工作区快照换算为准确日期），并在正文中简要列出已提取的事项供用户核对；若图片或文件只是普通照片、图标、表情包或无明确可执行事项，则正常识别描述或回答即可，不要强行创建卡片。',
  ];

  if (options?.jsonFallbackMode) {
    baseLines.push(
      '',
      '【重要格式约定】当前模型接口不支持原生 tools 调用。若你需要执行任何记录、状态变更或删除操作，请在回复末尾附加一个 ```tabos-actions 代码块，内容为 JSON 数组，每项格式为 {"name":"工具名","arguments":{...}}。可用工具名：add_calendar_event, update_calendar_event, batch_update_calendar_events, batch_delete_calendar_events, reschedule_calendar_events, plan_time_blocks, respond_calendar_notification, manage_calendar_groups, focus_calendar, update_calendar_widget, export_calendar_ics, remove_calendar_event_attachment, add_calendar, update_calendar, delete_calendar, update_calendar_prefs, subscribe_calendar, refresh_calendar_subscriptions, add_todo, update_todo, batch_update_todos, batch_complete_todos, batch_delete_todos, reschedule_todos, duplicate_todo, reorder_todos, focus_todo, update_todo_widget, complete_todo, uncomplete_todo, add_todo_list, update_todo_list, delete_todo_list, delete_todo_history, clear_todo_history, add_note, update_note, append_note, toggle_checklist_item, move_note, pin_note, duplicate_note, restore_note, permanently_delete_note, empty_notes_trash, add_note_folder, rename_note_folder, delete_note_folder, batch_move_notes, batch_delete_notes, batch_pin_notes, pin_note_to_widget, add_habit, checkin_habit, uncheckin_habit, delete_todo, delete_habit, delete_note, delete_calendar_event, add_countdown, update_countdown, delete_countdown, add_bookmark, delete_bookmark, create_bookmark_folder, add_weather_city, remove_weather_city, add_world_clock_city, remove_world_clock_city, batch_remove_world_clock_cities, reorder_world_clock_cities, update_clock_widget, focus_world_clock, add_calculator_history, update_calculator_state, delete_calculator_history, batch_delete_calculator_history, clear_calculator_history, focus_calculator, reply_email, trash_email, mark_emails_read, batch_trash_emails, send_email, archive_emails, star_email, restore_email, create_draft, forward_email, mark_spam, move_email, block_sender, unsubscribe_email。JSON 代码块中的所有文本字段严禁包含 emoji，emoji 仅用于代码块外的对话正文。不需要操作时请直接正常对话，不要输出该代码块。'
    );
  }

  if (isNonZhCn) {
    baseLines.push('', languageDirective);
  }

  return baseLines.join('\n');
}
