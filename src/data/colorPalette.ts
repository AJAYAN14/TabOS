export interface DynamicColorToken {
  readonly id: string;
  readonly name: string;
  readonly light: string;
  readonly dark: string;
}

export interface SemanticColorToken {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly light: string;
  readonly dark: string;
}

export interface StaticColorToken {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
}

export const SYSTEM_DYNAMIC_TINTS: readonly DynamicColorToken[] = [
  { id: 'systemRed', name: '系统红', light: '#FF3B30', dark: '#FF453A' },
  { id: 'systemOrange', name: '系统橙', light: '#FF9500', dark: '#FF9F0A' },
  { id: 'systemYellow', name: '系统黄', light: '#FFCC00', dark: '#FFD60A' },
  { id: 'systemGreen', name: '系统绿', light: '#34C759', dark: '#30D158' },
  { id: 'systemMint', name: '系统薄荷绿', light: '#00C7BE', dark: '#66D4CF' },
  { id: 'systemTeal', name: '系统蓝绿', light: '#30B0C7', dark: '#40C8E0' },
  { id: 'systemCyan', name: '系统青蓝', light: '#32ADE6', dark: '#64D2FF' },
  { id: 'systemBlue', name: '系统蓝', light: '#007AFF', dark: '#0A84FF' },
  { id: 'systemIndigo', name: '系统靛蓝', light: '#5856D6', dark: '#5E5CE6' },
  { id: 'systemPurple', name: '系统紫', light: '#AF52DE', dark: '#BF5AF2' },
  { id: 'systemPink', name: '系统粉', light: '#FF2D55', dark: '#FF375F' },
  { id: 'systemBrown', name: '系统棕', light: '#A2845E', dark: '#AC8E68' },
  { id: 'systemGray', name: '系统灰 1', light: '#8E8E93', dark: '#8E8E93' },
  { id: 'systemGray2', name: '系统灰 2', light: '#AEAEB2', dark: '#636366' },
  { id: 'systemGray3', name: '系统灰 3', light: '#C7C7CC', dark: '#48484A' },
  { id: 'systemGray4', name: '系统灰 4', light: '#D1D1D6', dark: '#3A3A3C' },
  { id: 'systemGray5', name: '系统灰 5', light: '#E5E5EA', dark: '#2C2C2E' },
  { id: 'systemGray6', name: '系统灰 6', light: '#F2F2F7', dark: '#1C1C1E' },
] as const;

export const SEMANTIC_UI_COLORS: readonly SemanticColorToken[] = [
  { id: 'systemBackground', name: '系统主背景', category: 'background', light: 'rgba(255, 255, 255, 1)', dark: 'rgba(0, 0, 0, 1)' },
  { id: 'secondarySystemBackground', name: '二级内容背景', category: 'background', light: 'rgba(242, 242, 247, 1)', dark: 'rgba(28, 28, 30, 1)' },
  { id: 'tertiarySystemBackground', name: '三级内容背景', category: 'background', light: 'rgba(255, 255, 255, 1)', dark: 'rgba(44, 44, 46, 1)' },
  { id: 'systemGroupedBackground', name: '分组列表背景', category: 'background', light: 'rgba(242, 242, 247, 1)', dark: 'rgba(0, 0, 0, 1)' },
  { id: 'secondarySystemGroupedBackground', name: '分组列表卡片背景', category: 'background', light: 'rgba(255, 255, 255, 1)', dark: 'rgba(28, 28, 30, 1)' },
  { id: 'tertiarySystemGroupedBackground', name: '分组列表内嵌背景', category: 'background', light: 'rgba(242, 242, 247, 1)', dark: 'rgba(44, 44, 46, 1)' },
  { id: 'label', name: '一级主文本', category: 'label', light: 'rgba(0, 0, 0, 1)', dark: 'rgba(255, 255, 255, 1)' },
  { id: 'secondaryLabel', name: '二级次文本', category: 'label', light: 'rgba(60, 60, 67, 0.6)', dark: 'rgba(235, 235, 245, 0.6)' },
  { id: 'tertiaryLabel', name: '三级弱文本', category: 'label', light: 'rgba(60, 60, 67, 0.3)', dark: 'rgba(235, 235, 245, 0.3)' },
  { id: 'quaternaryLabel', name: '四级极弱文本', category: 'label', light: 'rgba(60, 60, 67, 0.18)', dark: 'rgba(235, 235, 245, 0.18)' },
  { id: 'placeholderText', name: '占位文本', category: 'label', light: 'rgba(199, 199, 204, 1)', dark: 'rgba(122, 122, 122, 1)' },
  { id: 'systemFill', name: '一级半透明填充', category: 'fill', light: 'rgba(120, 120, 128, 0.2)', dark: 'rgba(120, 120, 128, 0.36)' },
  { id: 'secondarySystemFill', name: '二级半透明填充', category: 'fill', light: 'rgba(120, 120, 128, 0.16)', dark: 'rgba(120, 120, 128, 0.32)' },
  { id: 'tertiarySystemFill', name: '三级半透明填充', category: 'fill', light: 'rgba(120, 120, 128, 0.12)', dark: 'rgba(120, 120, 128, 0.24)' },
  { id: 'quaternarySystemFill', name: '四级半透明填充', category: 'fill', light: 'rgba(120, 120, 128, 0.08)', dark: 'rgba(120, 120, 128, 0.19)' },
  { id: 'separator', name: '半透明分割线', category: 'separator', light: 'rgba(84, 84, 86, 0.34)', dark: 'rgba(84, 84, 86, 0.6)' },
  { id: 'opaqueSeparator', name: '不透明分割线', category: 'separator', light: 'rgba(198, 198, 200, 1)', dark: 'rgba(56, 56, 58, 1)' },
  { id: 'link', name: '超链接交互色', category: 'action', light: 'rgba(0, 122, 255, 1)', dark: 'rgba(10, 132, 255, 1)' },
] as const;

export const ACCESSIBLE_COLORS: readonly DynamicColorToken[] = [
  { id: 'accessibleRed', name: '高对比红', light: '#D70015', dark: '#FF6961' },
  { id: 'accessibleOrange', name: '高对比橙', light: '#C93400', dark: '#FFB340' },
  { id: 'accessibleYellow', name: '高对比黄', light: '#B25000', dark: '#FFD426' },
  { id: 'accessibleGreen', name: '高对比绿', light: '#248A3D', dark: '#30DB5B' },
  { id: 'accessibleMint', name: '高对比薄荷绿', light: '#0C817B', dark: '#66D4CF' },
  { id: 'accessibleTeal', name: '高对比蓝绿', light: '#008299', dark: '#5DE6FF' },
  { id: 'accessibleCyan', name: '高对比青蓝', light: '#0071A4', dark: '#70D7FF' },
  { id: 'accessibleBlue', name: '高对比蓝', light: '#0040DD', dark: '#409CFF' },
  { id: 'accessibleIndigo', name: '高对比靛蓝', light: '#3634A3', dark: '#7D7AFF' },
  { id: 'accessiblePurple', name: '高对比紫', light: '#8944AB', dark: '#DA8FFF' },
  { id: 'accessiblePink', name: '高对比粉', light: '#D30F45', dark: '#FF6482' },
  { id: 'accessibleBrown', name: '高对比棕', light: '#7F6545', dark: '#B59469' },
  { id: 'accessibleGray', name: '高对比灰 1', light: '#6C6C70', dark: '#AEAEB2' },
  { id: 'accessibleGray2', name: '高对比灰 2', light: '#8E8E93', dark: '#7C7C80' },
  { id: 'accessibleGray3', name: '高对比灰 3', light: '#AEAEB2', dark: '#545456' },
  { id: 'accessibleGray4', name: '高对比灰 4', light: '#BCBCC0', dark: '#444446' },
  { id: 'accessibleGray5', name: '高对比灰 5', light: '#D8D8DC', dark: '#363638' },
  { id: 'accessibleGray6', name: '高对比灰 6', light: '#EBEBF0', dark: '#242426' },
] as const;

export const DESKTOP_COLORS: readonly DynamicColorToken[] = [
  { id: 'desktopGreen', name: '桌面标准绿', light: '#28CD41', dark: '#32D74B' },
  { id: 'desktopTeal', name: '桌面标准蓝绿', light: '#59ADC4', dark: '#6AC4DC' },
  { id: 'desktopCyan', name: '桌面标准青蓝', light: '#55BEF0', dark: '#5AC8F5' },
  { id: 'desktopGray', name: '桌面标准灰', light: '#8E8E93', dark: '#98989D' },
] as const;

export const SPATIAL_PALETTE: readonly StaticColorToken[] = [
  { id: 'spatialRed', name: '空间红', hex: '#FF453A' },
  { id: 'spatialOrange', name: '空间橙', hex: '#FF9F0A' },
  { id: 'spatialYellow', name: '空间黄', hex: '#FFD60A' },
  { id: 'spatialGreen', name: '空间绿', hex: '#32D74B' },
  { id: 'spatialMint', name: '空间薄荷绿', hex: '#66D4CF' },
  { id: 'spatialTeal', name: '空间蓝绿', hex: '#6AC4DC' },
  { id: 'spatialCyan', name: '空间青蓝', hex: '#5AC8F5' },
  { id: 'spatialBlue', name: '空间蓝', hex: '#0A84FF' },
  { id: 'spatialIndigo', name: '空间靛蓝', hex: '#5E5CE6' },
  { id: 'spatialPurple', name: '空间紫', hex: '#BF5AF2' },
  { id: 'spatialPink', name: '空间粉', hex: '#FF375F' },
  { id: 'spatialBrown', name: '空间棕', hex: '#AC8E68' },
  { id: 'spatialGray', name: '空间灰', hex: '#98989D' },
] as const;

export const CLASSIC_SWATCHES: readonly StaticColorToken[] = [
  { id: 'white', name: 'White', hex: '#FFFFFF' },
  { id: 'red', name: 'Red', hex: '#DF1125' },
  { id: 'neonPink', name: 'NeonPink', hex: '#FB212F' },
  { id: 'electricPink', name: 'ElectricPink', hex: '#FC3644' },
  { id: 'hibiscus', name: 'Hibiscus', hex: '#FB0049' },
  { id: 'pink', name: 'Pink', hex: '#FD4154' },
  { id: 'pinkCitrus', name: 'PinkCitrus', hex: '#EA383A' },
  { id: 'dragonFruit', name: 'DragonFruit', hex: '#F12E6D' },
  { id: 'pomegranate', name: 'Pomegranate', hex: '#D8034F' },
  { id: 'camellia', name: 'Camellia', hex: '#BF3138' },
  { id: 'redRose', name: 'RedRose', hex: '#AB1438' },
  { id: 'plum', name: 'Plum', hex: '#81323D' },
  { id: 'orange', name: 'Orange', hex: '#FC4E12' },
  { id: 'clementine', name: 'Clementine', hex: '#FD513B' },
  { id: 'apricot', name: 'Apricot', hex: '#FC5C42' },
  { id: 'papaya', name: 'Papaya', hex: '#FD7036' },
  { id: 'kumquat', name: 'Kumquat', hex: '#FD7447' },
  { id: 'lightOrange', name: 'LightOrange', hex: '#FD820B' },
  { id: 'peach', name: 'Peach', hex: '#E0694E' },
  { id: 'flamingo', name: 'Flamingo', hex: '#CA6F59' },
  { id: 'roseGold', name: 'RoseGold', hex: '#E99475' },
  { id: 'pinkSand', name: 'PinkSand', hex: '#FEB69C' },
  { id: 'lightPink', name: 'LightPink', hex: '#F19F9D' },
  { id: 'vintageRose', name: 'VintageRose', hex: '#F29C98' },
  { id: 'grapeFruit', name: 'GrapeFruit', hex: '#FDA27E' },
  { id: 'cream', name: 'Cream', hex: '#FFE0AB' },
  { id: 'mellowYellow', name: 'MellowYellow', hex: '#F7F6AF' },
  { id: 'canaryYellow', name: 'CanaryYellow', hex: '#FFDA3A' },
  { id: 'pollen', name: 'Pollen', hex: '#FECB4D' },
  { id: 'yellow', name: 'Yellow', hex: '#E8C511' },
  { id: 'flashLight', name: 'FlashLight', hex: '#FAED0B' },
  { id: 'lemonCream', name: 'LemonCream', hex: '#FFEB6D' },
  { id: 'flash', name: 'Flash', hex: '#DFF81E' },
  { id: 'green', name: 'Green', hex: '#80E220' },
  { id: 'spearMint', name: 'SpearMint', hex: '#77EA7E' },
  { id: 'mint', name: 'Mint', hex: '#A2EC8E' },
  { id: 'beryl', name: 'Beryl', hex: '#D0F2B1' },
  { id: 'seaFoam', name: 'SeaFoam', hex: '#CFF1D6' },
  { id: 'turquoise', name: 'Turquoise', hex: '#91CEC2' },
  { id: 'blue', name: 'Blue', hex: '#1EA5FC' },
  { id: 'lightBlue', name: 'LightBlue', hex: '#5BEAD9' },
  { id: 'cerulean', name: 'Cerulean', hex: '#87B9E7' },
  { id: 'surfBlue', name: 'SurfBlue', hex: '#1871AC' },
  { id: 'pacificGreen', name: 'PacificGreen', hex: '#0F6D8E' },
  { id: 'blueCobalt', name: 'BlueCobalt', hex: '#3A6B8E' },
  { id: 'darkTeal', name: 'DarkTeal', hex: '#2C6184' },
  { id: 'blueHorizon', name: 'BlueHorizon', hex: '#1E538F' },
  { id: 'denimBlue', name: 'DenimBlue', hex: '#4B709A' },
  { id: 'linenBlue', name: 'LinenBlue', hex: '#455785' },
  { id: 'alaskanBlue', name: 'AlaskanBlue', hex: '#525C73' },
  { id: 'deepNavy', name: 'DeepNavy', hex: '#3A4565' },
  { id: 'midnightBlue', name: 'MidnightBlue', hex: '#383B65' },
  { id: 'purple', name: 'Purple', hex: '#8962F8' },
  { id: 'ultraViolet', name: 'UltraViolet', hex: '#5F41B2' },
  { id: 'lilac', name: 'Lilac', hex: '#A990DD' },
  { id: 'oceanBlue', name: 'OceanBlue', hex: '#6273BD' },
  { id: 'delftBlue', name: 'DelftBlue', hex: '#4662B2' },
  { id: 'indigo', name: 'Indigo', hex: '#474E95' },
  { id: 'lavenderGray', name: 'LavenderGray', hex: '#757397' },
  { id: 'lavender', name: 'Lavender', hex: '#A58998' },
  { id: 'cocoa', name: 'Cocoa', hex: '#8B7D7D' },
  { id: 'stormGrey', name: 'StormGrey', hex: '#578887' },
  { id: 'cactus', name: 'Cactus', hex: '#5B7971' },
  { id: 'pineGreen', name: 'PineGreen', hex: '#4E6C54' },
  { id: 'cyprusGreen', name: 'CyprusGreen', hex: '#525D49' },
  { id: 'northernBlue', name: 'NorthernBlue', hex: '#638A8D' },
  { id: 'azure', name: 'Azure', hex: '#788991' },
  { id: 'mistBlue', name: 'MistBlue', hex: '#A7AB99' },
  { id: 'darkOlive', name: 'DarkOlive', hex: '#7C7A66' },
  { id: 'khaki', name: 'Khaki', hex: '#7A6E49' },
  { id: 'softWhite', name: 'SoftWhite', hex: '#D8C9AF' },
  { id: 'antiqueWhite', name: 'AntiqueWhite', hex: '#CDA986' },
  { id: 'yellowGold', name: 'YellowGold', hex: '#CC996D' },
  { id: 'gold', name: 'Gold', hex: '#B08053' },
  { id: 'camel', name: 'Camel', hex: '#A97D4F' },
  { id: 'walnut', name: 'Walnut', hex: '#A17455' },
  { id: 'stone', name: 'Stone', hex: '#A28872' },
  { id: 'pebble', name: 'Pebble', hex: '#9F8D7E' },
  { id: 'coastalGrey', name: 'CoastalGrey', hex: '#715D50' },
] as const;

export const SYSTEM_COLOR_MAP = {
  red: { light: '#FF3B30', dark: '#FF453A' },
  orange: { light: '#FF9500', dark: '#FF9F0A' },
  yellow: { light: '#FFCC00', dark: '#FFD60A' },
  green: { light: '#34C759', dark: '#30D158' },
  mint: { light: '#00C7BE', dark: '#66D4CF' },
  teal: { light: '#30B0C7', dark: '#40C8E0' },
  cyan: { light: '#32ADE6', dark: '#64D2FF' },
  blue: { light: '#007AFF', dark: '#0A84FF' },
  indigo: { light: '#5856D6', dark: '#5E5CE6' },
  purple: { light: '#AF52DE', dark: '#BF5AF2' },
  pink: { light: '#FF2D55', dark: '#FF375F' },
  brown: { light: '#A2845E', dark: '#AC8E68' },
  gray: { light: '#8E8E93', dark: '#8E8E93' },
  gray2: { light: '#AEAEB2', dark: '#636366' },
  gray3: { light: '#C7C7CC', dark: '#48484A' },
  gray4: { light: '#D1D1D6', dark: '#3A3A3C' },
  gray5: { light: '#E5E5EA', dark: '#2C2C2E' },
  gray6: { light: '#F2F2F7', dark: '#1C1C1E' },
  accessibleGray: { light: '#6C6C70', dark: '#AEAEB2' },
  accessibleGray6: { light: '#EBEBF0', dark: '#242426' },
  opaqueSeparator: { light: '#C6C6C8', dark: '#38383A' },
  desktopGreen: { light: '#28CD41', dark: '#32D74B' },
  desktopTeal: { light: '#59ADC4', dark: '#6AC4DC' },
  desktopCyan: { light: '#55BEF0', dark: '#5AC8F5' },
  desktopGray: { light: '#8E8E93', dark: '#98989D' },
} as const;

interface LabTuple {
  readonly hex: string;
  readonly L: number;
  readonly a: number;
  readonly b: number;
  readonly neutral: boolean;
}

function srgbToLinear(channel: number): number {
  const v = channel / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  return [
    parseInt(expanded.slice(0, 2), 16),
    parseInt(expanded.slice(2, 4), 16),
    parseInt(expanded.slice(4, 6), 16),
  ];
}

function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function isNeutralRgb(r: number, g: number, b: number): boolean {
  return Math.max(r, g, b) - Math.min(r, g, b) <= 18;
}

const ALL_PALETTE_HEX_SET = new Set<string>([
  '#000000',
  '#FFFFFF',
  '#C6C6C8',
  '#38383A',
  '#7A7A7A',
  ...SYSTEM_DYNAMIC_TINTS.flatMap((t) => [t.light, t.dark]),
  ...ACCESSIBLE_COLORS.flatMap((t) => [t.light, t.dark]),
  ...DESKTOP_COLORS.flatMap((t) => [t.light, t.dark]),
  ...SPATIAL_PALETTE.map((t) => t.hex),
  ...CLASSIC_SWATCHES.map((t) => t.hex),
]);

export const COLOR_PALETTE_HEX_LIST: readonly string[] = Array.from(ALL_PALETTE_HEX_SET);

const PALETTE_LAB_INDEX: readonly LabTuple[] = COLOR_PALETTE_HEX_LIST.map((hex) => {
  const [r, g, b] = hexToRgbTuple(hex);
  const [L, a, lb] = rgbToLab(r, g, b);
  return { hex, L, a, b: lb, neutral: isNeutralRgb(r, g, b) };
});

export function resolveNearestPaletteColor(hex: string): string {
  const trimmed = hex.trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    return SYSTEM_COLOR_MAP.blue.light;
  }
  const [r, g, b] = hexToRgbTuple(trimmed);
  const upper = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  if (ALL_PALETTE_HEX_SET.has(upper)) {
    return upper;
  }
  const [L, a, lb] = rgbToLab(r, g, b);
  const neutral = isNeutralRgb(r, g, b);
  let bestHex: string = SYSTEM_COLOR_MAP.blue.light;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const candidate of PALETTE_LAB_INDEX) {
    if (candidate.neutral !== neutral) continue;
    const dL = L - candidate.L;
    const da = a - candidate.a;
    const db = lb - candidate.b;
    const dist = dL * dL + da * da + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestHex = candidate.hex;
    }
  }
  return bestHex;
}
