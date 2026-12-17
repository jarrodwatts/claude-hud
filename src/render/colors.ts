import type { HudColorName, HudColorValue, HudColorOverrides, UsageValueMode } from '../config.ts';
import { isPaceAlert, type UsagePace } from '../usage-pace.ts';

export const RESET = '\x1b[0m';

const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const MAGENTA = '\x1b[35m';
const CYAN = '\x1b[36m';
const BRIGHT_BLUE = '\x1b[94m';
const BRIGHT_MAGENTA = '\x1b[95m';
const CLAUDE_ORANGE = '\x1b[38;5;208m';

const ANSI_BY_NAME: Record<HudColorName, string> = {
  dim: DIM,
  red: RED,
  green: GREEN,
  yellow: YELLOW,
  magenta: MAGENTA,
  cyan: CYAN,
  brightBlue: BRIGHT_BLUE,
  brightMagenta: BRIGHT_MAGENTA,
};

/** Convert a hex color string (#rrggbb) to a truecolor ANSI escape sequence. */
function hexToAnsi(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `\x1b[38;2;${r};${g};${b}m`;
}

/**
 * Resolve a color value to an ANSI escape sequence.
 * Accepts named presets, 256-color indices (0-255), or hex strings (#rrggbb).
 */
function resolveAnsi(value: HudColorValue | undefined, fallback: string): string {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value === 'number') {
    return `\x1b[38;5;${value}m`;
  }
  if (typeof value === 'string' && value.startsWith('#') && value.length === 7) {
    return hexToAnsi(value);
  }
  return ANSI_BY_NAME[value as HudColorName] ?? fallback;
}

function colorize(text: string, color: string): string {
  return `${color}${text}${RESET}`;
}

function withOverride(text: string, value: HudColorValue | undefined, fallback: string): string {
  return colorize(text, resolveAnsi(value, fallback));
}

export function green(text: string): string {
  return colorize(text, GREEN);
}

export function yellow(text: string): string {
  return colorize(text, YELLOW);
}

export function red(text: string): string {
  return colorize(text, RED);
}

export function cyan(text: string): string {
  return colorize(text, CYAN);
}

export function magenta(text: string): string {
  return colorize(text, MAGENTA);
}

export function dim(text: string): string {
  return colorize(text, DIM);
}

export function model(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.model, CYAN);
}

export function project(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.project, YELLOW);
}

export function git(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.git, MAGENTA);
}

export function gitBranch(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.gitBranch, CYAN);
}

export function label(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.label, DIM);
}

export function custom(text: string, colors?: Partial<HudColorOverrides>): string {
  return withOverride(text, colors?.custom, CLAUDE_ORANGE);
}

export function warning(text: string, colors?: Partial<HudColorOverrides>): string {
  return colorize(text, resolveAnsi(colors?.warning, YELLOW));
}

export function critical(text: string, colors?: Partial<HudColorOverrides>): string {
  return colorize(text, resolveAnsi(colors?.critical, RED));
}

interface ContextThresholds {
  warning?: number;
  critical?: number;
}

export function getContextColor(
  percent: number,
  colors?: Partial<HudColorOverrides>,
  thresholds?: ContextThresholds,
): string {
  const critical = thresholds?.critical ?? 85;
  const warning = thresholds?.warning ?? 70;
  if (percent >= critical) return resolveAnsi(colors?.critical, RED);
  if (percent >= warning) return resolveAnsi(colors?.warning, YELLOW);
  return resolveAnsi(colors?.context, GREEN);
}

export interface QuotaThresholds {
  // 0 or absent: no caution band.
  caution?: number;
  warning?: number;
  critical?: number;
}

/** The usage band thresholds from `display`; a critical at or below the warning leaves no warning band. */
export function quotaThresholds(
  display?: { usageCautionThreshold?: number; usageWarningThreshold?: number; usageCriticalThreshold?: number },
): QuotaThresholds {
  return { caution: display?.usageCautionThreshold, warning: display?.usageWarningThreshold, critical: display?.usageCriticalThreshold };
}

/**
 * Usage-window colour: the more severe of the used-percentage band and the
 * consumption pace (when pace is given).
 */
export function getQuotaColor(
  percent: number,
  colors?: Partial<HudColorOverrides>,
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
): string {
  const criticalAt = thresholds?.critical ?? 90;
  const warningAt = thresholds?.warning ?? 75;
  if (percent >= criticalAt || pace === 'critical') return resolveAnsi(colors?.critical, RED);
  if (percent >= warningAt || pace === 'warning') return resolveAnsi(colors?.usageWarning, BRIGHT_MAGENTA);
  const cautionAt = thresholds?.caution ?? 0;
  if (cautionAt > 0 && percent >= cautionAt) return resolveAnsi(colors?.usageCaution, YELLOW);
  return resolveAnsi(colors?.usage, BRIGHT_BLUE);
}

/**
 * A usage window's percentage (or remaining percentage) in its quota colour,
 * followed by a ▲ in the pace colour when pace is amber/red.
 */
export function formatQuotaPercent(
  percent: number | null,
  colors?: Partial<HudColorOverrides>,
  mode: UsageValueMode = 'percent',
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
): string {
  if (percent === null) {
    return label('--', colors);
  }
  const color = getQuotaColor(percent, colors, pace, thresholds);
  const displayPercent = mode === 'remaining' ? Math.max(0, 100 - percent) : percent;
  // The marker takes the pace's own colour, which the percent band may outrank.
  const marker = isPaceAlert(pace) ? ` ${colorize('▲', getQuotaColor(0, colors, pace))}` : '';
  return `${color}${displayPercent}%${RESET}${marker}`;
}

export function quotaBar(
  percent: number,
  width: number = 10,
  colors?: Partial<HudColorOverrides>,
  pace: UsagePace | null = null,
  thresholds?: QuotaThresholds,
): string {
  const safeWidth = Number.isFinite(width) ? Math.max(0, Math.round(width)) : 0;
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const filled = Math.round((safePercent / 100) * safeWidth);
  const empty = safeWidth - filled;
  const color = getQuotaColor(safePercent, colors, pace, thresholds);
  const filledChar = colors?.barFilled ?? '█';
  const emptyChar = colors?.barEmpty ?? '░';
  return `${color}${filledChar.repeat(filled)}${DIM}${emptyChar.repeat(empty)}${RESET}`;
}

export function coloredBar(
  percent: number,
  width: number = 10,
  colors?: Partial<HudColorOverrides>,
  thresholds?: ContextThresholds,
): string {
  const safeWidth = Number.isFinite(width) ? Math.max(0, Math.round(width)) : 0;
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const filled = Math.round((safePercent / 100) * safeWidth);
  const empty = safeWidth - filled;
  const color = getContextColor(safePercent, colors, thresholds);
  const filledChar = colors?.barFilled ?? '█';
  const emptyChar = colors?.barEmpty ?? '░';
  return `${color}${filledChar.repeat(filled)}${DIM}${emptyChar.repeat(empty)}${RESET}`;
}
