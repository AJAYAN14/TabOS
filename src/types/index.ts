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
  | 'calendar';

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

export type ClockViewType = 'analog' | 'analog-1' | 'analog-2' | 'digital-1' | 'flip';

export interface ClockData {
  type: 'clock';
  viewType: ClockViewType;
}

export type SearchEngine = 'google' | 'bing' | 'baidu';
export type SearchCategory = 'web' | 'images' | 'news' | 'videos';

export interface SearchData {
  type: 'search';
  searchEngine: SearchEngine;
  searchCategory: SearchCategory;
}

export interface TodoWidgetData {
  type: 'todo';
  name?: 'glass';
}

export interface NotepadWidgetData {
  type: 'notepad';
  viewType: 'open' | 'closed';
  previewData?: string;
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

export type CountdownMode = 'date' | 'timer';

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

export interface WeatherSnapshot {
  location: string;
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
  updatedAt: number;
}

export interface WeatherWidgetData {
  type: 'weather';
  locationMode: 'auto' | 'custom';
  customLocationId?: string;
  customLocationName?: string;
  apiHost?: string;
  apiKey?: string;
  cached?: WeatherSnapshot | null;
}

export type CalendarAppearance = 'light' | 'dark';

export interface CalendarWidgetData {
  type: 'calendar';
  appearance?: CalendarAppearance;
  weekStartsOn?: 0 | 1;
}

export type WidgetData =
  | BookmarkData
  | FolderData
  | ClockData
  | SearchData
  | TodoWidgetData
  | NotepadWidgetData
  | HabitsWidgetData
  | ImageWidgetData
  | CountdownWidgetData
  | WeatherWidgetData
  | CalendarWidgetData;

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
  dateAdded: number;
  dateCompleted?: number;
}

export interface NoteItem {
  id: string;
  text: string;
  dateAdded: number | null;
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
  changeLogChecked: boolean;
  screenSaver: {
    enabled: boolean;
    delaySec: number;
    style: ScreenSaverStyle;
    fontColor: string;
  };
}

export interface PersistedState {
  version: number;
  screens: Screen[];
  activeScreenId: string;
  dock: DockItem[];
  todos: TodoItem[];
  todosHistory: TodoItem[];
  notes: NoteItem[];
  habits: HabitItem[];
  loadedImages: LoadedCustomImage[];
  settings: AppSettings;
}
