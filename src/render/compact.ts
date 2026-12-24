import { DEFAULT_PROJECT_LINE_ORDER } from '../config.ts';
import { t } from '../i18n/index.ts';
import type { Frame } from './frame.ts';
import { activityLine, type ActivityElement } from './activity.ts';
import { separatorLine, visibleWidth } from './ansi.ts';
import { contextBarAndValue, tokenBreakdown } from './context.ts';
import { cacheHitRateLine, promptCacheLine, sessionTimeLine } from './lines.ts';
import { orderParts } from './order.ts';
import {
  advisorPart, agentCountPart, authPart, compactionsPart, configCountParts, costPart, customLinePart, durationPart, extraPart, workflowCountPart,
  modelBadge, peerNamePart, projectParts, sessionNamePart, sessionTokensSummary, speedPart, versionPart, type Part,
} from './parts.ts';
import { usageParts } from './usage.ts';

const ACTIVITY: ActivityElement[] = ['tools', 'skills', 'mcp', 'agents', 'todos'];

// The context bar rides with the model badge, so the cluster moves as the 'model' segment.
function modelCluster(f: Frame): string {
  const display = f.config?.display;
  const { bar, value } = contextBarAndValue(f);
  return [display?.showModel !== false ? modelBadge(f) : null, bar, value].filter(Boolean).join(' ');
}

function sessionLine(f: Frame): string {
  const parts: Part[] = [];
  const add = (text: string | null, key: Part['key'] = null): void => {
    if (text) parts.push({ key, text });
  };
  add(customLinePart(f, 'first'));
  add(modelCluster(f), 'model');
  for (const part of projectParts(f, 'compact')) add(part, 'project');
  add(sessionNamePart(f), 'sessionName');
  add(peerNamePart(f), 'peerName');
  add(versionPart(f), 'version');
  configCountParts(f).forEach((part) => add(part));
  (usageParts(f, 'compact') ?? []).forEach((part) => add(part));
  add(sessionTokensSummary(f, `${t('format.tok')}:`));
  add(compactionsPart(f), 'compactions');
  add(advisorPart(f), 'advisor');
  add(durationPart(f), 'duration');
  add(sessionTimeLine(f));
  add(promptCacheLine(f));
  add(cacheHitRateLine(f));
  add(costPart(f), 'cost');
  add(speedPart(f), 'speed');
  add(extraPart(f), 'extra');
  add(agentCountPart(f), 'agentCount');
  add(workflowCountPart(f), 'workflowCount');
  add(authPart(f), 'auth');
  add(customLinePart(f, 'last'));
  const line = orderParts(parts, f.config?.projectLineOrder ?? DEFAULT_PROJECT_LINE_ORDER).join(' | ');
  return line + tokenBreakdown(f);
}

/** The compact layout: one session line, then the activity lines. */
export function compactLines(f: Frame): string[] {
  const header = sessionLine(f);
  const activity = ACTIVITY.map((element) => activityLine(f, element)).filter((line): line is string => !!line);
  const lines = [header];
  if (f.config?.showSeparators && activity.length > 0) {
    const widest = Math.max(visibleWidth(header), 20);
    lines.push(separatorLine(f.width ? Math.min(widest, f.width) : widest));
  }
  return [...lines, ...activity];
}
