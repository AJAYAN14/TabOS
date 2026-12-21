export type WidgetType =
  | 'bookmark'
  | 'folder'
  | 'clock'
  | 'search'
  | 'todo'
  | 'notepad'
  | 'habits'
  | 'image'
  | 'countdown'
  | 'weather'
  | 'calendar'
  | 'shortcuts'
  | 'audio'
  | 'calculator'
  | 'rss'
  | 'tabs'
  | 'history'
  | 'bookmarks-folder'
  | 'screen-time'
  | 'downloads'
  | 'translate'
  | 'ai'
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

export type ThemeMode = 'auto' | 'light' | 'dark';
export type WidgetStyle = 'solid' | 'glass';

export type ClockViewType = 'analog' | 'analog-1' | 'analog-2' | 'digital-1' | 'digital-ticks' | 'flip';

export interface ClockData {
  type: 'clock';
  viewType: ClockViewType;
  cityLabel?: string;
}

export type SearchEngine = 'google' | 'bing' | 'baidu';
export type SearchCategory = 'web' | 'ai' | 'images' | 'videos' | 'news';

export interface SearchData {
  type: 'search';
  searchEngine: SearchEngine;
  searchCategory: SearchCategory;
  searchCategories?: SearchCategory[];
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

export interface ImageCropData {
  x: number; // pixel or percentage x
  y: number; // pixel or percentage y
  width: number; // crop width in natural image px (or 0 for legacy)
  height: number; // crop height in natural image px
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface LoadedCustomImage {
  id: string;
  imageId: string; // URL or IndexedDB key
  cropData?: ImageCropData;
}

export type ImageChangeMode = 'static' | 'newtab' | 'day';

export interface ImageWidgetData {
  type: 'image';
  sourceType: 'preset' | 'custom';
  presetId?: string;
  loadedImageId?: string;
  imageId?: string;
  change: ImageChangeMode;
  dateUpdated?: number;
  cropData?: ImageCropData;
}

export type CountdownMode = 'date' | 'timer' | 'stopwatch';

export type CountdownTimerStatus = 'idle' | 'running' | 'paused' | 'done';

export interface CountdownWidgetData {
  type: 'countdown';
  mode: CountdownMode;
  title: string;
  accentColor: string;
  targetDate?: string;
  durationSec?: number;
  remainingSec?: number;
  endTime?: number | null;
  status?: CountdownTimerStatus;
  stopwatchElapsedMs?: number;
  stopwatchStartMs?: number | null;
  stopwatchLaps?: number[];
}

export interface WeatherHourlyItem {
  fxTime: string;
  temp: string;
  icon: string;
  text: string;
  pop?: string;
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
  hourly?: WeatherHourlyItem[];
  daily?: WeatherDailyItem[];
  minutely?: WeatherMinutelyData;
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
  createdAt: number;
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
  notes?: string;
  createdAt: number;
}

export interface CalendarPrefs {
  showHolidays: boolean;
  showReminders: boolean;
}

export interface CalendarWidgetData {
  type: 'calendar';
  weekStartsOn?: 0 | 1;
  viewType?: CalendarWidgetViewType;
}

export type ShortcutActionType =
  | 'open_urls'
  | 'toggle_theme'
  | 'open_settings'
  | 'start_screensaver';

export interface ShortcutActionItem {
  id: string;
  label: string;
  color: string;
  actionType: ShortcutActionType;
  urls?: string[];
}

export interface ShortcutsWidgetData {
  type: 'shortcuts';
  title?: string;
  items: ShortcutActionItem[];
}

export type NoiseSoundId = 'rain' | 'forest' | 'cafe' | 'fireplace' | 'white';

export interface AudioWidgetData {
  type: 'audio';
  soundId: NoiseSoundId;
  volume?: number;
}

export type CalculatorMode = 'calc' | 'unit' | 'currency';
export type UnitCategory = 'length' | 'weight' | 'temp' | 'storage';
export type CalculatorAngleUnit = 'deg' | 'rad';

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

export interface TabsWidgetData {
  type: 'tabs';
  scope?: 'current' | 'all';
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

export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export type StackChildWidgetData =
  | ClockData
  | SearchData
  | TodoWidgetData
  | NotepadWidgetData
  | HabitsWidgetData
  | ImageWidgetData
  | CountdownWidgetData
  | WeatherWidgetData
  | CalendarWidgetData
  | ShortcutsWidgetData
  | AudioWidgetData
  | CalculatorWidgetData
  | RssWidgetData
  | TabsWidgetData
  | HistoryWidgetData
  | BookmarkFolderWidgetData
  | ScreenTimeWidgetData
  | DownloadsWidgetData
  | TranslateWidgetData
  | AiWidgetData;

export interface WidgetStackData {
  type: 'stack';
  items: StackChildWidgetData[];
  activeIndex?: number;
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
  dueDate?: string;
  dueTime?: string;
  flagged?: boolean;
  priority?: TodoPriority;
  repeat?: TodoRepeat;
  repeatAnchorDay?: number;
  dateAdded: number;
  dateCompleted?: number;
}

export interface NoteItem {
  id: string;
  text: string;
  dateAdded: number | null;
  dateModified?: number | null;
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
  weekDays: number[]; // 0 (Mon) - 6 (Sun) — exact Tabrr indexing
  monthDays: number[]; // 1 - 31
  reminders: HabitReminder[];
  completedDates?: string[];
  createdAt: number;
}

export type ScreenSaverStyle = 'digital' | 'flip';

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
  backgroundBlur: number; // 0 - 50 (Tabrr RangePicker max: 50)
  fontColor: string;
  clockWidgetFontColor: string;
  timeFormat: 12 | 24;
  openCase: 'current' | 'newTab';
  lang: 'zh-CN' | 'en';
  theme: ThemeMode;
  widgetStyle?: WidgetStyle;
  iconStyle?: IconStyle;
  changeLogChecked: boolean;
  screenSaver: {
    enabled: boolean;
    delaySec: number;
    style: ScreenSaverStyle;
    fontColor: string;
  };
  ai?: AiSettings;
  aiPetEnabled?: boolean;
  aiPetSize?: number;
  aiPetColor?: string;
  aiPetRoamPaused?: boolean;
  aiPetPosition?: { x: number; y: number } | null;
}

export interface PersistedState {
  version: number;
  screens: Screen[];
  activeScreenId: string;
  dock: DockItem[];
  todos: TodoItem[];
  todosHistory: TodoItem[];
  todoLists?: TodoList[];
  notes: NoteItem[];
  habits: HabitItem[];
  calendars?: CalendarGroup[];
  calendarEvents?: CalendarEvent[];
  calendarPrefs?: CalendarPrefs;
  loadedImages: LoadedCustomImage[];
  searchHistory?: string[];
  weatherCities?: SavedWeatherCity[];
  settings: AppSettings;
}
