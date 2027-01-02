import type { SupportedLang } from '../i18n/types';

export type WidgetType =
  | 'bookmark'
  | 'folder'
  | 'clock'
  | 'search'
  | 'todo'
  | 'notepad'
  | 'habits'
  | 'countdown'
  | 'weather'
  | 'calendar'
  | 'calculator'
  | 'rss'
  | 'history'
  | 'bookmarks-folder'
  | 'screen-time'
  | 'system-monitor'
  | 'downloads'
  | 'translate'
  | 'mail'
  | 'ai'
  | 'ai-quota'
  | 'finance'
  | 'stack';

export interface GridPosition {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BookmarkPreviewType = 'icon' | 'text' | 'uploaded' | 'created';

export interface BookmarkData {
  type: 'bookmark';
  title: string;
  url: string;
  background: string;
  iconBg?: string;
  previewType: BookmarkPreviewType;
  icon?: string;
  iconFit?: 'cover' | 'contain';
  previewImageId?: string;
  description?: string;
}

export interface FolderItem {
  id: string;
  data: BookmarkData;
}

export interface FolderData {
  type: 'folder';
  title: string;
  background?: string;
  items: FolderItem[];
}

export interface AppLibraryGroup {
  id: string;
  title: string;
  createdAt: number;
  updatedAt?: number;
}

export interface AppLibraryItem {
  id: string;
  data: BookmarkData;
  category: string;
  createdAt: number;
  updatedAt?: number;
}

export type ThemeMode = 'auto' | 'light' | 'dark';
export type WidgetStyle = 'solid';

export type ClockViewType =
  | 'digital'
  | 'clock-1'
  | 'clock-2'
  | 'clock-3'
  | 'city-digital'
  | 'city-1'
  | 'city-2'
  | 'city-3'
  | 'world-clock'
  | 'analog'
  | 'analog-1'
  | 'analog-2'
  | 'digital-1'
  | 'digital-ticks'
  | 'flip';

export interface WorldClockSlot {
  cityId: string;
  timeZone: string;
  cityLabel: string;
}

export interface ClockData {
  type: 'clock';
  viewType: ClockViewType;
  cityLabel?: string;
  timeZone?: string;
  cities?: WorldClockSlot[];
}

export type SearchEngine = 'google' | 'bing' | 'baidu';
export type SearchCategory = 'web' | 'ai' | 'images' | 'videos' | 'news';
export type SearchWidgetStyle = 'banner' | 'poster' | 'tabs';

export interface SearchData {
  type: 'search';
  searchEngine: SearchEngine;
  searchCategory: SearchCategory;
  searchCategories?: SearchCategory[];
  style?: SearchWidgetStyle;
}

export type TodoSmartView = 'today' | 'scheduled' | 'all' | 'flagged';

export type TodoPriority = 'none' | 'low' | 'medium' | 'high';

export type TodoRepeat =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'yearly';

export type TodoListIcon =
  | 'list'
  | 'briefcase'
  | 'home'
  | 'graduation'
  | 'heart'
  | 'cart'
  | 'star'
  | 'bookmark';

export interface TodoList {
  id: string;
  name: string;
  color: string;
  icon: TodoListIcon;
  createdAt: number;
  updatedAt?: number;
}

export interface TodoWidgetData {
  type: 'todo';
  filterMode?: 'smart' | 'list';
  smartView?: TodoSmartView;
  listId?: string;
}

export interface NotepadWidgetData {
  type: 'notepad';
  viewType: 'open' | 'closed';
  previewData?: string;
  pinnedNoteId?: string;
}

export interface HabitsWidgetData {
  type: 'habits';
  name?: 'slider' | 'list';
}

export type CountdownMode = 'date' | 'timer';

export type CountdownTimerStatus = 'idle' | 'running' | 'paused' | 'done';

export type CountdownRepeat = 'none' | 'yearly';

export interface CountdownDateItem {
  id: string;
  title: string;
  targetDate: string;
  accentColor?: string;
  repeat?: CountdownRepeat;
  pinned?: boolean;
  updatedAt?: number;
}

export interface CountdownWidgetData {
  type: 'countdown';
  mode: CountdownMode;
  title: string;
  accentColor: string;
  targetDate?: string;
  repeat?: CountdownRepeat;
  dates?: CountdownDateItem[];
  pinnedDateId?: string;
  excludedDateIds?: string[];
  autoCarousel?: boolean;
  carouselIntervalSec?: number;
  durationSec?: number;
  remainingSec?: number;
  endTime?: number | null;
  status?: CountdownTimerStatus;
}

export interface WeatherHourlyItem {
  fxTime: string;
  temp: string;
  icon: string;
  text: string;
  pop?: string;
  wind360?: string;
  windDir?: string;
  windScale?: string;
  windSpeed?: string;
  humidity?: string;
  precip?: string;
  pressure?: string;
  dew?: string;
}

export interface WeatherMonthlyAverage {
  month: number;
  avgHigh: number;
  avgLow: number;
  avgPrecip: number;
}

export interface WeatherClimateAverages {
  updatedAt: number;
  dayKey: string;
  yearsSpan: string;
  todayAvgHigh: number;
  todayAvgLow: number;
  todayRangeMin: number;
  todayRangeMax: number;
  todayAvgPrecip: number;
  monthly: WeatherMonthlyAverage[];
}

export interface WeatherAlertItem {
  id: string;
  sender?: string;
  pubTime?: string;
  title: string;
  startTime?: string;
  endTime?: string;
  status?: string;
  level?: string;
  severity?: string;
  severityColor?: string;
  typeName?: string;
  text: string;
}

export interface WeatherDailyItem {
  fxDate: string;
  tempMax: string;
  tempMin: string;
  iconDay: string;
  textDay: string;
  iconNight?: string;
  textNight?: string;
  precip?: string;
  uvIndex?: string;
  sunrise?: string;
  sunset?: string;
  moonrise?: string;
  moonset?: string;
  moonPhase?: string;
  windScaleDay?: string;
}

export interface WeatherMinutelyItem {
  fxTime: string;
  precip: string;
  type?: string;
}

export interface WeatherMinutelyData {
  summary: string;
  updateTime?: string;
  items: WeatherMinutelyItem[];
}

export interface WeatherSnapshot {
  location: string;
  coord?: string;
  temp: string;
  tempMax: string;
  tempMin: string;
  text: string;
  icon: string;
  feelsLike: string;
  humidity: string;
  dew?: string;
  precip?: string;
  windDir?: string;
  windScale?: string;
  windSpeed?: string;
  wind360?: string;
  uvIndex?: string;
  vis?: string;
  pressure?: string;
  sunrise?: string;
  sunset?: string;
  moonrise?: string;
  moonset?: string;
  moonPhase?: string;
  aqi?: string;
  aqiCategory?: string;
  aqiPrimary?: string;
  aqiPollutants?: {
    pm2p5?: string;
    pm10?: string;
    no2?: string;
    so2?: string;
    co?: string;
    o3?: string;
  };
  hourly?: WeatherHourlyItem[];
  daily?: WeatherDailyItem[];
  minutely?: WeatherMinutelyData;
  alerts?: WeatherAlertItem[];
  alertFxLink?: string;
  fxLink?: string;
  climateAverages?: WeatherClimateAverages;
  utcOffset?: string;
  adm1?: string;
  adm2?: string;
  isFallbackLocation?: boolean;
  updatedAt: number;
}

export interface SavedWeatherCity {
  id: string;
  locationId: string;
  name: string;
  adm1?: string;
  adm2?: string;
  coord?: string;
  cached?: WeatherSnapshot | null;
}

export type WeatherWidgetViewMode = 'forecast' | 'sunset' | 'precip';

export type WeatherDetailSlot = 'overview' | 'metrics' | 'hourly' | 'daily' | 'sun';

export interface WeatherWidgetData {
  type: 'weather';
  viewMode?: WeatherWidgetViewMode;
  detailSlot?: WeatherDetailSlot;
  locationMode: 'auto' | 'custom';
  customLocationId?: string;
  customLocationName?: string;
  apiHost?: string;
  apiKey?: string;
  cached?: WeatherSnapshot | null;
}

export type CalendarColorId =
  | 'blue'
  | 'red'
  | 'orange'
  | 'green'
  | 'purple'
  | 'yellow'
  | 'brown';

export type CalendarRepeat =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'monthly'
  | 'yearly';

export type CalendarWidgetViewType =
  | 'date'
  | 'month'
  | 'schedule'
  | 'timeline'
  | 'list';

export interface CalendarGroup {
  id: string;
  name: string;
  color: CalendarColorId;
  visible: boolean;
  groupName?: string;
  customColorHex?: string;
  description?: string;
  ignoreAlerts?: boolean;
  isSubscription?: boolean;
  subscriptionUrl?: string;
  lastSyncedAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface CalendarAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  dataUrl?: string;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  startTime?: string;
  endTime?: string;
  repeat?: CalendarRepeat;
  repeatUntil?: string;
  excludedDates?: string[];
  sourceTodoId?: string;
  location?: string;
  url?: string;
  attachments?: CalendarAttachment[];
  travelTimeMinutes?: number;
  alertMinutes?: number | null;
  status?: 'busy' | 'free';
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export type CalendarNotificationKind = 'invitation' | 'update' | 'reminder';

export type CalendarNotificationStatus =
  | 'pending'
  | 'accepted'
  | 'tentative'
  | 'declined'
  | 'acknowledged';

export interface CalendarNotification {
  id: string;
  kind: CalendarNotificationKind;
  status: CalendarNotificationStatus;
  title: string;
  dateKey: string;
  timeText?: string;
  organizer?: string;
  message?: string;
  colorHex?: string;
  eventId?: string;
  createdAt: number;
  respondedAt?: number;
}

export type HolidayRegion = 'auto' | 'cn' | 'us' | 'uk' | 'global';

export interface CnHolidayDayEntry {
  name: string;
  date: string;
  isOffDay: boolean;
}

export interface CnHolidayYearCache {
  days: CnHolidayDayEntry[];
  fetchedAt: number;
}

export interface CalendarPrefs {
  showHolidays: boolean;
  showReminders: boolean;
  showAllDayEvents?: boolean;
  showCompletedReminders?: boolean;
  showTravelTime?: boolean;
  defaultDurationMinutes?: number;
  dayStartHour?: number;
  dayEndHour?: number;
  calendarGroups?: string[];
  notifications?: CalendarNotification[];
  holidayRegion?: HolidayRegion;
  cachedCnHolidays?: Record<string, CnHolidayYearCache>;
}

export interface CalendarWidgetData {
  type: 'calendar';
  weekStartsOn?: 0 | 1;
  viewType?: CalendarWidgetViewType;
}

export type CalculatorMode = 'calc' | 'unit' | 'currency';
export type UnitCategory = 'length' | 'weight' | 'temp' | 'storage';
export type CalculatorAngleUnit = 'deg' | 'rad';
export type CalculatorToolId =
  | 'currency'
  | 'weight'
  | 'area'
  | 'length'
  | 'volume'
  | 'temp'
  | 'speed'
  | 'time'
  | 'storage'
  | 'radix'
  | 'rmb'
  | 'tax'
  | 'mortgage'
  | 'bmi';

export interface CalculatorHistoryItem {
  id: string;
  expression: string;
  result: string;
  mode: CalculatorMode;
  createdAt: number;
}

export interface CalculatorWidgetData {
  type: 'calculator';
  mode?: CalculatorMode;
  scientific?: boolean;
  angleUnit?: CalculatorAngleUnit;
  baseCurrency?: string;
  targetCurrency?: string;
  unitCategory?: UnitCategory;
  activeTool?: CalculatorToolId;
  history?: CalculatorHistoryItem[];
}

export interface RssFeedItem {
  title: string;
  link: string;
  pubDate?: string;
  source?: string;
}

export interface RssWidgetData {
  type: 'rss';
  title?: string;
  feedUrl: string;
  cachedItems?: RssFeedItem[];
  updatedAt?: number;
}

export interface HistoryWidgetData {
  type: 'history';
  sortBy?: 'recent' | 'frequent';
  range?: 'today' | 'week' | 'all';
}

export const ALL_BOOKMARKS_FOLDER_ID = '__all__';

export interface BookmarkFolderWidgetData {
  type: 'bookmarks-folder';
  folderId?: string;
  folderTitle?: string;
  includeSubfolders?: boolean;
  sortBy?: 'default' | 'recent';
}

export interface ScreenTimeWidgetData {
  type: 'screen-time';
}

export interface SystemMonitorWidgetData {
  type: 'system-monitor';
  surfaceStyle?: 'glass' | 'solid';
  compactStyle?: 'single' | 'grid';
}

export interface DownloadsWidgetData {
  type: 'downloads';
}

export type TranslateLangCode =
  | 'auto'
  | 'zh-CN'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'fr'
  | 'de'
  | 'es'
  | 'ru';

export type TranslateTargetLang = Exclude<TranslateLangCode, 'auto'>;

export interface TranslateHistoryItem {
  id: string;
  sourceText: string;
  resultText: string;
  sourceLang: TranslateLangCode;
  targetLang: TranslateTargetLang;
  favorite?: boolean;
  createdAt: number;
}

export interface TranslateWidgetData {
  type: 'translate';
  sourceLang?: TranslateLangCode;
  targetLang?: TranslateTargetLang;
  history?: TranslateHistoryItem[];
}

export interface AiWidgetData {
  type: 'ai';
}

export type AiQuotaProviderId =
  | 'claude'
  | 'codex'
  | 'cursor'
  | 'gemini'
  | 'antigravity'
  | 'minimax'
  | 'kimi-code'
  | 'mimo'
  | 'qwen'
  | 'glm'
  | 'opencode'
  | 'deepseek'
  | 'openrouter'
  | 'kimi'
  | 'copilot'
  | 'openai-api'
  | 'alibaba-coding'
  | 'devin'
  | 'grok'
  | 'chutes'
  | 'clinepass'
  | 'factory'
  | 'warp'
  | 'devpass'
  | 'codebuff'
  | 'synthetic'
  | 'opendesign'
  | 'ibmbob'
  | 'commandcode'
  | 'custom';

export type AiQuotaAuthMode = 'browser' | 'api-key' | 'cookie';

export type AiQuotaStatus = 'ok' | 'warning' | 'exceeded' | 'auth-required' | 'error' | 'idle';

export interface AiQuotaWindow {
  id: string;
  label: string;
  percentage: number;
  resetsAt: string | null;
  used?: number;
  limit?: number;
  countLabel?: string;
}

export interface AiQuotaBalance {
  label: string;
  amount: string;
  currency?: string;
  detail?: string;
}

export interface AiQuotaSnapshot {
  accountId: string;
  providerId: AiQuotaProviderId;
  status: AiQuotaStatus;
  plan?: string;
  summary?: string;
  windows: AiQuotaWindow[];
  balances: AiQuotaBalance[];
  models?: AiQuotaWindow[];
  error?: string;
  updatedAt: number;
}

export interface AiQuotaAccountConfig {
  id: string;
  providerId: AiQuotaProviderId;
  name: string;
  authMode: AiQuotaAuthMode;
  apiKey?: string;
  cookie?: string;
  extra?: {
    workspaceId?: string;
    region?: string;
    customConfigJson?: string;
  };
  enabled: boolean;
  pinned?: boolean;
  order: number;
  createdAt: number;
  updatedAt?: number;
}

export type AiQuotaRefreshMode = 'auto' | 'manual';
export type AiQuotaPercentageDisplay = 'used' | 'remaining';

export interface AiQuotaSettings {
  refreshMode: AiQuotaRefreshMode;
  refreshIntervalMinutes: number;
  percentageDisplay: AiQuotaPercentageDisplay;
  accounts: AiQuotaAccountConfig[];
}

export type AiQuotaCacheMap = Record<string, AiQuotaSnapshot>;

export interface AiQuotaWidgetData {
  type: 'ai-quota';
  displayMode?: AiQuotaPercentageDisplay;
  pinnedAccountIds?: string[];
}

export type FinanceLoanRepayMode =
  | 'cdb_annual'
  | 'monthly_equal_installment'
  | 'monthly_equal_principal';

export type FinanceWidgetViewMode = 'annual' | 'monthly';

export interface FinanceLoanContract {
  id: string;
  name: string;
  lender: 'cdb_student' | 'custom';
  principal: number; // 本金（元）
  annualRate: number; // 年利率（%），例如 2.8
  disbursementYear: number; // 放款年份，例如 2023
  graduationYear: number; // 毕业年份，例如 2027（在校期间财政贴息）
  graceYears: number; // 还本宽限期（年），国开行通常为 5 年
  loanYears: number; // 贷款总年限（年），自放款年起算，例如 15 年
  repayMode: FinanceLoanRepayMode;
  repayMonth?: number; // 年度还款月（默认 12）
  repayDay?: number; // 年度/月度还款日（默认 20）
  finalYearRepayMonth?: number; // 最后一年结清月（国开行默认 9）
  finalYearRepayDay?: number; // 最后一年结清日（国开行默认 20）
  paidPeriodKeys: string[]; // 已还期次 key（例如 "2027-12-20"）
  note?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface FinanceWidgetData {
  type: 'finance';
  viewMode?: FinanceWidgetViewMode;
}

export type MailProvider = 'gmail' | 'outlook';

export type MailFilterMode = 'all' | 'unread';

export interface MailMessageSummary {
  id: string;
  provider: MailProvider;
  threadId?: string;
  subject: string;
  from: string;
  fromEmail?: string;
  snippet: string;
  date: string;
  timestamp: number;
  unread: boolean;
  starred?: boolean;
  webUrl: string;
}

export interface MailWidgetData {
  type: 'mail';
  provider?: MailProvider | 'all';
  filter?: MailFilterMode;
  cachedMessages?: MailMessageSummary[];
  updatedAt?: number;
}

export interface MailProviderSettings {
  clientId: string;
  enabled: boolean;
  accountEmail?: string;
}

export interface MailSettings {
  gmail: MailProviderSettings;
  outlook: MailProviderSettings;
}

export type AiPlatformId =
  | 'deepseek'
  | 'doubao'
  | 'glm'
  | 'kimi'
  | 'mimo'
  | 'qwen'
  | 'claude'
  | 'openai'
  | 'gemini'
  | 'custom';

export interface AiConfigItem {
  id: string;
  name: string;
  platform: AiPlatformId;
  baseUrl: string;
  apiKey: string;
  model: string;
  supportsVision?: boolean;
}

export interface AiPlatformConfig {
  platform_id: string;
  default_url: string;
  models: string[];
}

export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  platform?: AiPlatformId;
  configs?: AiConfigItem[];
  activeConfigId?: string;
}

export type StackChildWidgetData =
  | ClockData
  | SearchData
  | TodoWidgetData
  | NotepadWidgetData
  | HabitsWidgetData
  | CountdownWidgetData
  | WeatherWidgetData
  | CalendarWidgetData
  | CalculatorWidgetData
  | RssWidgetData
  | HistoryWidgetData
  | BookmarkFolderWidgetData
  | ScreenTimeWidgetData
  | SystemMonitorWidgetData
  | DownloadsWidgetData
  | TranslateWidgetData
  | MailWidgetData
  | AiWidgetData
  | AiQuotaWidgetData
  | FinanceWidgetData;

export interface WidgetStackData {
  type: 'stack';
  items: StackChildWidgetData[];
  activeIndex?: number;
  autoRotate?: boolean;
}

export type WidgetData =
  | BookmarkData
  | FolderData
  | StackChildWidgetData
  | WidgetStackData;

export interface ScreenItem {
  id: string;
  position: GridPosition;
  data: WidgetData;
}

export interface Screen {
  id: string;
  name: string;
  layout: ScreenItem[];
}

export interface DockItem {
  id: string;
  data: BookmarkData | FolderData;
}

export interface TodoItem {
  id: string;
  title: string;
  text?: string;
  listId?: string;
  parentId?: string;
  icon?: TodoListIcon;
  color?: string;
  dueDate?: string;
  dueTime?: string;
  flagged?: boolean;
  priority?: TodoPriority;
  repeat?: TodoRepeat;
  repeatAnchorDay?: number;
  dateAdded: number;
  dateCompleted?: number;
  updatedAt?: number;
}

export interface NoteFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt?: number;
}

export interface NoteAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
  viewSize?: 'small' | 'large';
}

export interface NoteItem {
  id: string;
  text: string;
  dateAdded: number | null;
  dateModified?: number | null;
  folderId?: string;
  pinned?: boolean;
  deletedAt?: number | null;
  bodyHtml?: string;
  attachments?: NoteAttachment[];
}

export type HabitTimeframe = 'day' | 'week' | 'month';

export interface HabitReminder {
  id: string;
  hours: number; // 0..23
  minutes: number; // 0..59
  lastShow?: number;
}

export interface HabitItem {
  id: string;
  title: string;
  description: string;
  icon: string; // "./static/images/habit-icons/1.png" ... "63.png"
  color: string;
  timeframe: HabitTimeframe;
  dayPeriod: number; // every N days (default 1)
  repeatFrom?: number; // timestamp anchor for dayPeriod > 1
  weekDays: number[]; // 0 (Mon) - 6 (Sun)
  monthDays: number[]; // 1 - 31
  reminders: HabitReminder[];
  completedDates?: string[];
  createdAt: number;
  updatedAt?: number;
}

export type UnsplashChangeMode = 'static' | 'newtab' | 'day';

export interface UnsplashPhotoMeta {
  id: string;
  rawUrl: string;
  thumbUrl: string;
  color?: string;
  alt?: string;
  photographerName: string;
  photographerUrl: string;
  photoUrl: string;
  downloadLocation: string;
}

export interface BingPhotoMeta {
  id: string;
  startdate: string;
  title: string;
  copyright: string;
  copyrightLink: string;
  urlBase: string;
  host: string;
}

export type IconStyle = 'default' | 'dark';

export type ShortcutActionId =
  | 'toggleAi'
  | 'openDesktopSearch'
  | 'undo'
  | 'prevScreen'
  | 'nextScreen'
  | 'openSettings'
  | 'openShortcutHelp'
  | 'toggleEditMode'
  | 'openAddLibrary'
  | 'nextWallpaper';

export type ShortcutsSettings = Partial<Record<ShortcutActionId, string>>;

export interface AppSettings {
  background: {
    type: 'preset' | 'custom' | 'unsplash' | 'bing';
    src: string;
    unsplashMeta?: UnsplashPhotoMeta;
    unsplashChangeMode?: UnsplashChangeMode;
    unsplashLastChangedAt?: number;
    unsplashQuery?: string;
    unsplashAccessKey?: string;
    bingMeta?: BingPhotoMeta;
    bingChangeMode?: UnsplashChangeMode;
    bingLastChangedAt?: number;
  };
  backgroundBlur: number; // 0 - 50
  fontColor: string;
  clockWidgetFontColor: string;
  timeFormat: 12 | 24;
  openCase: 'current' | 'newTab';
  lang: SupportedLang;
  theme: ThemeMode;
  widgetStyle?: WidgetStyle;
  iconStyle?: IconStyle;
  showIconLabels?: boolean;
  changeLogChecked: boolean;
  ai?: AiSettings;
  mail?: MailSettings;
  aiPetEnabled?: boolean;
  aiPetSize?: number;
  aiPetColor?: string;
  aiPetRoamPaused?: boolean;
  aiPetPosition?: { x: number; y: number } | null;
  aiPetName?: string;
  aiPetUserCallName?: string;
  calendarAiAutoApproveSafe?: boolean;
  todoAiAutoApproveSafe?: boolean;
  holidayEffectsEnabled?: boolean;
  onboardingCompleted?: boolean;
  shortcuts?: ShortcutsSettings;
}

export interface UsageStatEntry {
  count: number;
  lastUsedAt: number;
  hourBuckets?: Record<string, number>;
}

export type UsageStatsMap = Record<string, UsageStatEntry>;

export interface PersistedState {
  version: number;
  screens: Screen[];
  activeScreenId: string;
  dock: DockItem[];
  todos: TodoItem[];
  todosHistory: TodoItem[];
  todoLists?: TodoList[];
  notes: NoteItem[];
  noteFolders?: NoteFolder[];
  habits: HabitItem[];
  countdownItems?: CountdownDateItem[];
  financeLoans?: FinanceLoanContract[];
  aiQuota?: AiQuotaSettings;
  calendars?: CalendarGroup[];
  calendarEvents?: CalendarEvent[];
  calendarPrefs?: CalendarPrefs;
  searchHistory?: string[];
  usageStats?: UsageStatsMap;
  weatherCities?: SavedWeatherCity[];
  worldClockCities?: WorldClockSlot[];
  libraryItems?: AppLibraryItem[];
  libraryGroups?: AppLibraryGroup[];
  settings: AppSettings;
}
