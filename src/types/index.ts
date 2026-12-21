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

export type WidgetAppearance = 'auto' | 'light' | 'dark' | 'glass';

export type ClockViewType = 'analog' | 'analog-1' | 'analog-2' | 'digital-1' | 'digital-ticks' | 'flip';

export interface ClockData {
  type: 'clock';
  viewType: ClockViewType;
  appearance?: WidgetAppearance;
  cityLabel?: string;
}

export type SearchEngine = 'google' | 'bing' | 'baidu';
export type SearchCategory = 'web' | 'ai' | 'images' | 'videos' | 'news';

export interface SearchData {
  type: 'search';
  searchEngine: SearchEngine;
  searchCategory: SearchCategory;
  searchCategories?: SearchCategory[];
  appearance?: WidgetAppearance;
}

export type TodoAppearance = WidgetAppearance | 'glass';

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
  name?: 'glass';
  appearance?: TodoAppearance;
  filterMode?: 'smart' | 'list';
  smartView?: TodoSmartView;
  listId?: string;
}

export interface NotepadWidgetData {
  type: 'notepad';
  viewType: 'open' | 'closed';
  previewData?: string;
  appearance?: WidgetAppearance;
  pinnedNoteId?: string;
}

export interface HabitsWidgetData {
  type: 'habits';
  name?: 'slider' | 'list';
  appearance?: WidgetAppearance;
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

export type CountdownAppearance = WidgetAppearance | 'tinted';

export interface CountdownWidgetData {
  type: 'countdown';
  mode: CountdownMode;
  title: string;
  accentColor: string;
  appearance?: CountdownAppearance;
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
  windDir?: string;
  windScale?: string;
  uvIndex?: string;
  vis?: string;
  pressure?: string;
  sunrise?: string;
  sunset?: string;
  hourly?: WeatherHourlyItem[];
  daily?: WeatherDailyItem[];
  minutely?: WeatherMinutelyData;
  isFallbackLocation?: boolean;
  updatedAt: number;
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

export type CalendarAppearance = WidgetAppearance;

export interface CalendarWidgetData {
  type: 'calendar';
  appearance?: CalendarAppearance;
  weekStartsOn?: 0 | 1;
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
  appearance?: WidgetAppearance;
  items: ShortcutActionItem[];
}

export type NoiseSoundId = 'rain' | 'forest' | 'cafe' | 'fireplace' | 'white';

export interface AudioWidgetData {
  type: 'audio';
  soundId: NoiseSoundId;
  volume?: number;
  appearance?: WidgetAppearance;
}

export type CalculatorMode = 'calc' | 'unit' | 'currency';
export type UnitCategory = 'length' | 'weight' | 'temp' | 'storage';

export interface CalculatorWidgetData {
  type: 'calculator';
  mode?: CalculatorMode;
  appearance?: WidgetAppearance;
  baseCurrency?: string;
  targetCurrency?: string;
  unitCategory?: UnitCategory;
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
  appearance?: WidgetAppearance;
  cachedItems?: RssFeedItem[];
  updatedAt?: number;
}

export interface TabsWidgetData {
  type: 'tabs';
  scope?: 'current' | 'all';
  appearance?: WidgetAppearance;
}

export interface HistoryWidgetData {
  type: 'history';
  sortBy?: 'recent' | 'frequent';
  range?: 'today' | 'week' | 'all';
  appearance?: WidgetAppearance;
}

export interface BookmarkFolderWidgetData {
  type: 'bookmarks-folder';
  folderId?: string;
  folderTitle?: string;
  appearance?: WidgetAppearance;
}

export interface ScreenTimeWidgetData {
  type: 'screen-time';
  appearance?: WidgetAppearance;
}

export interface DownloadsWidgetData {
  type: 'downloads';
  appearance?: WidgetAppearance;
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

export interface TranslateWidgetData {
  type: 'translate';
  sourceLang?: TranslateLangCode;
  targetLang?: TranslateTargetLang;
  appearance?: WidgetAppearance;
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
  | TranslateWidgetData;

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

export type IconStyle = 'default' | 'dark' | 'clear' | 'tinted';

export interface AppSettings {
  background: {
    type: 'preset' | 'custom' | 'unsplash';
    src: string;
    unsplashMeta?: UnsplashPhotoMeta;
    unsplashChangeMode?: UnsplashChangeMode;
    unsplashLastChangedAt?: number;
    unsplashQuery?: string;
    unsplashAccessKey?: string;
  };
  backgroundBlur: number; // 0 - 50 (Tabrr RangePicker max: 50)
  fontColor: string;
  clockWidgetFontColor: string;
  timeFormat: 12 | 24;
  openCase: 'current' | 'newTab';
  lang: 'zh-CN' | 'en';
  theme: 'light' | 'dark';
  iconStyle?: IconStyle;
  iconTintColor?: string;
  dockAutoHide?: boolean;
  dockOpacity?: number;
  dockBottomOffset?: number;
  changeLogChecked: boolean;
  screenSaver: {
    enabled: boolean;
    delaySec: number;
    style: ScreenSaverStyle;
    fontColor: string;
  };
  ai?: AiSettings;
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
  loadedImages: LoadedCustomImage[];
  searchHistory?: string[];
  settings: AppSettings;
}
