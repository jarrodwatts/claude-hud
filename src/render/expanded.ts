import type { HudElement } from '../config.ts';
import { DEFAULT_ELEMENT_ORDER, DEFAULT_MERGE_GROUPS, DEFAULT_PROJECT_LINE_ORDER } from '../config.ts';
import type { Frame } from './frame.ts';
import { activityLine } from './activity.ts';
import { separatorLine, visibleWidth } from './ansi.ts';
import { contextLine } from './context.ts';
import type { LabelAlign } from './labels.ts';
import { addedDirsLine, cacheHitRateLine, cpuLine, environmentLine, memoryLine, promptCacheLine, sessionTimeLine } from './lines.ts';
import { orderParts } from './order.ts';
import {
  advisorPart, agentCountPart, authPart, compactionsPart, costPart, customLinePart, durationPart, extraPart, workflowCountPart, modelBadge,
  projectParts, sessionNamePart, sessionTokensSummary, speedPart, versionPart, type Part,
} from './parts.ts';
import { usageParts } from './usage.ts';
import { gitFilesLine } from './vcs.ts';
import { t } from '../i18n/index.ts';

const ACTIVITY = new Set<HudElement>(['tools', 'skills', 'mcp', 'agents', 'todos']);

function elementOrder(f: Frame): HudElement[] {
  return f.config?.elementOrder ?? DEFAULT_ELEMENT_ORDER;
}

function projectLine(f: Frame): string | null {
  const display = f.config?.display;
  const parts: Part[] = [];
  const add = (text: string | null, key: Part['key'] = null): void => {
    if (text) parts.push({ key, text });
  };
  add(customLinePart(f, 'first'));
  if (display?.showModel !== false) add(modelBadge(f), 'model');
  for (const part of projectParts(f, 'expanded')) add(part, 'project');
  add(advisorPart(f), 'advisor');
  add(sessionNamePart(f), 'sessionName');
  add(versionPart(f), 'version');
  add(extraPart(f), 'extra');
  add(agentCountPart(f), 'agentCount');
  add(workflowCountPart(f), 'workflowCount');
  add(durationPart(f), 'duration');
  // Until cost is placed in elementOrder, it stays on the first line.
  if (!elementOrder(f).includes('cost')) add(costPart(f), 'cost');
  add(speedPart(f), 'speed');
  add(authPart(f), 'auth');
  add(customLinePart(f, 'last'));
  if (parts.length === 0) return null;
  return orderParts(parts, f.config?.projectLineOrder ?? DEFAULT_PROJECT_LINE_ORDER).join(' │ ');
}

function elementLine(f: Frame, element: HudElement, align: LabelAlign = {}): string | null {
  switch (element) {
    case 'project': return projectLine(f);
    case 'addedDirs': return addedDirsLine(f);
    case 'context': return contextLine(f, align);
    case 'usage': return usageParts(f, 'expanded', align)?.join(' | ') ?? null;
    case 'promptCache': return promptCacheLine(f);
    case 'cacheHitRate': return cacheHitRateLine(f);
    case 'memory': return memoryLine(f, align);
    case 'cpu': return cpuLine(f, align);
    case 'environment': return environmentLine(f);
    case 'sessionTime': return sessionTimeLine(f);
    case 'sessionTokens': return sessionTokensSummary(f, t('label.tokens'));
    case 'cost': return costPart(f);
    case 'compactions': return compactionsPart(f);
    default: return activityLine(f, element);
  }
}

// Pads before the first rightAlign element so the rest of the row sits flush right;
// null when nothing precedes it. Callers only align rows that fit, so the gap is at least 3.
function alignRight(entries: Array<{ element: HudElement; line: string }>, rightAlign: Set<HudElement>, width: number): string | null {
  const split = entries.findIndex(({ element }) => rightAlign.has(element));
  if (split <= 0) return null;
  const left = entries.slice(0, split).map(({ line }) => line).join(' │ ');
  const right = entries.slice(split).map(({ line }) => line).join(' │ ');
  return `${left}${' '.repeat(width - visibleWidth(left) - visibleWidth(right))}${right}`;
}

interface Row {
  line: string;
  activity: boolean;
}

/** The expanded layout: one row per element in elementOrder, merging adjacent mergeGroups members. */
export function expandedLines(f: Frame): string[] {
  const order = elementOrder(f);
  const groups = new Map<HudElement, Set<HudElement>>();
  for (const group of f.config?.display?.mergeGroups ?? DEFAULT_MERGE_GROUPS) {
    const members = new Set(group);
    for (const element of group) if (!groups.has(element)) groups.set(element, members);
  }
  const rightAlign = new Set<HudElement>(f.config?.display?.rightAlign ?? []);

  // A visible memory bar widens the label column of the other bars so they line up.
  const memoryVisible = order.includes('memory') && f.config?.display?.showMemoryUsage === true && f.memoryUsage != null;
  const cpuVisible = order.includes('cpu') && f.config?.display?.showCpu === true && f.cpuUsage != null;
  const otherBarVisible = order.includes('context') || (order.includes('usage') && usageParts(f, 'expanded') !== null);
  const separateAlign: LabelAlign = (memoryVisible || cpuVisible) && otherBarVisible ? { align: true, includeMemoryInWidth: memoryVisible || cpuVisible } : {};
  const stackedAlign: LabelAlign = { align: true, includeMemoryInWidth: memoryVisible || cpuVisible };

  const rows: Row[] = [];
  const seen = new Set<HudElement>();
  for (let index = 0; index < order.length; index += 1) {
    const element = order[index];
    if (seen.has(element)) continue;

    const group = groups.get(element);
    const sequence: HudElement[] = [];
    for (let next = index; group && next < order.length && group.has(order[next]) && !seen.has(order[next]); next += 1) {
      sequence.push(order[next]);
    }

    if (sequence.length <= 1) {
      seen.add(element);
      const line = elementLine(f, element, separateAlign);
      if (line) rows.push({ line, activity: ACTIVITY.has(element) });
      continue;
    }

    index += sequence.length - 1;
    sequence.forEach((member) => seen.add(member));
    // Memory/CPU only widens this row's labels when its own bar is on a separate row.
    const groupAlign = (memoryVisible || cpuVisible) && !sequence.includes('memory') && !sequence.includes('cpu') ? separateAlign : {};
    const entries = sequence
      .map((member) => ({ element: member, line: elementLine(f, member, groupAlign) }))
      .filter((entry): entry is { element: HudElement; line: string } => !!entry.line);

    if (entries.length === 1) {
      const [{ element: only, line }] = entries;
      rows.push({ line: elementLine(f, only, separateAlign) ?? line, activity: ACTIVITY.has(only) });
      continue;
    }
    if (entries.length === 0) continue;

    const combined = entries.map(({ line }) => line).join(' │ ');
    if (f.width === null || visibleWidth(combined) <= f.width) {
      const aligned = f.width === null ? null : alignRight(entries, rightAlign, f.width);
      rows.push({ line: aligned ?? combined, activity: entries.some(({ element: member }) => ACTIVITY.has(member)) });
    } else {
      for (const { element: member, line } of entries) {
        rows.push({ line: elementLine(f, member, stackedAlign) ?? line, activity: ACTIVITY.has(member) });
      }
    }
  }

  const lines = rows.map(({ line }) => line);
  const gitFiles = gitFilesLine(f);
  if (gitFiles) lines.push(gitFiles);
  // Until sessionTokens is placed in elementOrder, the summary keeps its own last line.
  if (!order.includes('sessionTokens')) {
    const tokens = elementLine(f, 'sessionTokens');
    if (tokens) lines.push(tokens);
  }
  // The compactions count works the same way.
  if (!order.includes('compactions')) {
    const compactions = elementLine(f, 'compactions');
    if (compactions) lines.push(compactions);
  }

  const firstActivity = rows.findIndex(({ activity }) => activity);
  if (f.config?.showSeparators && firstActivity > 0) {
    const widest = Math.max(...rows.slice(0, firstActivity).map(({ line }) => visibleWidth(line)), 20);
    lines.splice(firstActivity, 0, separatorLine(f.width ? Math.min(widest, f.width) : widest));
  }
  return lines;
}
