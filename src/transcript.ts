import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { createHash } from 'node:crypto';
import { createDebug } from './debug.ts';
import type { AgentEntry, OpenTask, SessionTokenUsage, TodoItem, ToolEntry, TranscriptData } from './types.ts';
import { displayLabel, sanitizeDisplayText } from './utils/sanitize.ts';
import { truncateString } from './utils/truncate.ts';
import { sanitizeTranscriptModel } from './model-source.ts';

const debug = createDebug('transcript');

const TOOLS_KEPT = 20;
const AGENTS_KEPT = 10;
// Bounds for the running agent and workflow counts, so the saved state stays small.
const OPEN_TASKS_TRACKED = 256;
const PENDING_STOPS_TRACKED = 64;
// Tools are tracked beyond those shown so an MCP call's late error still counts, but
// bounded so the saved parser state stays small however long the session runs.
const TOOLS_TRACKED = 256;
const NAME_MAX_LEN = 64;
const ADVISOR_MODEL_MAX_LEN = 64;
const MESSAGE_ID_MAX_LEN = 128;
const MESSAGE_IDS_MAX = 4096;
const MCP_ERRORS_MAX = 64;
const MCP_TOOL = /^mcp__(.+?)__(.+)$/;
// Claude Code's /effort output; anchored so prose quoting it can't flip ultracode.
const EFFORT_COMMAND = /^<local-command-stdout>Set effort level to (\w+)/;

interface Usage {
  input_tokens?: unknown;
  output_tokens?: unknown;
  cache_creation_input_tokens?: unknown;
  cache_read_input_tokens?: unknown;
}

interface Block {
  type?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  is_error?: boolean;
}

interface Entry {
  type?: string;
  subtype?: string;
  operation?: string;
  content?: unknown;
  timestamp?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  advisorModel?: unknown;
  message?: { id?: unknown; model?: unknown; content?: Block[] | string; usage?: Usage };
  toolUseResult?: { resolvedModel?: unknown; isAsync?: unknown; status?: unknown; agentId?: unknown; taskId?: unknown };
  compactMetadata?: { postTokens?: unknown };
  attachment?: { type?: string; prompt?: unknown };
  origin?: { kind?: unknown };
}

const emptyTranscript = (): TranscriptData => ({ tools: [], skills: [], mcpServers: [], mcpErrors: [], agents: [], todos: [] });

const ZERO_USAGE: SessionTokenUsage = { inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0 };
const USAGE_FIELDS = Object.keys(ZERO_USAGE) as (keyof SessionTokenUsage)[];

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;

function addUsage(total: SessionTokenUsage, usage: SessionTokenUsage): void {
  for (const field of USAGE_FIELDS) total[field] += usage[field];
}

// A main-conversation user turn starts a new turn, unless it is a tool result, a compaction's
// summary, or a background task's notification: those continue the turn already running.
const isPrompt = (entry: Entry): boolean =>
  entry.type === 'user' && entry.isSidechain !== true && entry.isMeta !== true
  && entry.isCompactSummary !== true && entry.origin?.kind !== 'task-notification'
  && (typeof entry.message?.content === 'string'
    || (Array.isArray(entry.message?.content) && !entry.message.content.some((block) => block?.type === 'tool_result')));

const name = (value: unknown): string | undefined => displayLabel(value, NAME_MAX_LEN, '…') || undefined;

const mcpServer = (toolName: string): string | undefined => name(MCP_TOOL.exec(toolName)?.[1]);

// Tool inputs are written by the model, so their text is untrusted terminal input.
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? sanitizeDisplayText(value) || undefined : undefined;

function toolTarget(toolName: string, input: Record<string, unknown> | undefined): string | undefined {
  if (!input) return undefined;
  switch (toolName) {
    case 'Read':
    case 'Write':
    case 'Edit':
      return text(input.file_path ?? input.path);
    case 'Glob':
    case 'Grep':
      return text(input.pattern);
    case 'Skill':
      return name(input.skill);
    case 'Bash': {
      const command = text(input.command)?.replace(/\s+/g, ' ').trim();
      if (!command) return undefined;
      return command.length > 30 ? `${truncateString(command, 30, '').trimEnd()}...` : command;
    }
  }
  return undefined;
}

function taskStatus(status: unknown): TodoItem['status'] | null {
  switch (status) {
    case 'pending':
    case 'not_started':
      return 'pending';
    case 'in_progress':
    case 'running':
      return 'in_progress';
    case 'completed':
    case 'complete':
    case 'done':
      return 'completed';
    default:
      return null;
  }
}

function toTodo(value: unknown): TodoItem[] {
  const todo = value as { content?: unknown; status?: unknown } | null;
  const content = text(todo?.content);
  const status = taskStatus(todo?.status);
  return content && status ? [{ content, status }] : [];
}

class Parser {
  // Every field must round-trip through save() and load(), or a resumed read loses it.
  private tools = new Map<string, ToolEntry>();
  private agents = new Map<string, AgentEntry>();
  private skills = new Set<string>();
  private mcpServers = new Set<string>();
  private mcpErrors = new Set<string>();
  private todos: TodoItem[] = [];
  // Task id -> index in todos; -1 marks a task that was deleted or dropped by TodoWrite.
  private taskIndex = new Map<string, number>();
  // Claude Code numbers TaskCreate tasks 1, 2, 3... and never reuses a number.
  private nextTaskId = 1;
  private agentCompletions = new Map<string, Date>();
  // Some task-notifications omit <tool-use-id>, carrying only <task-id> (= the
  // launch toolUseResult's agentId). Map agentId -> toolUseId from the launch
  // result so those notifications can still resolve completion.
  private agentIdToToolUseId = new Map<string, string>();
  // Agents and workflows still running, by launch tool_use id; `start` is epoch ms. Kept apart from
  // `agents`, which drops the oldest past AGENTS_KEPT however long that one is still running.
  private openTasks = new Map<string, { kind: OpenTask['kind']; start: number; background: boolean }>();
  // A launch result's agentId or taskId -> its tool_use id: notices and TaskStop name the task id.
  private openTaskIds = new Map<string, string>();
  // A TaskStop's tool_use id -> the task id it stops, until its result says whether it did.
  private pendingStops = new Map<string, string>();
  // Claude Code logs one API response several times, sometimes non-adjacently, so usage
  // is the per-field max per message id. Ids evicted to bound memory settle into `settled`.
  private usageById = new Map<string, SessionTokenUsage>();
  private settled: SessionTokenUsage = { ...ZERO_USAGE };
  private lastIdlessUsage: string | undefined;
  // The latest turn's usage: its message ids, plus idless and evicted usage. A prompt only marks the
  // turn pending, so the previous turn's total stays shown until the new turn's first response.
  private turnIds = new Set<string>();
  private turnSettled: SessionTokenUsage = { ...ZERO_USAGE };
  private turnPending = false;
  private data: TranscriptData = { ...emptyTranscript(), compactionCount: 0 };

  line(raw: string): void {
    let entry: Entry | null = null;
    try {
      entry = raw.trim() ? JSON.parse(raw) : null;
    } catch {
      // Malformed lines are skipped.
    }
    if (!entry || typeof entry !== 'object') {
      this.lastIdlessUsage = undefined;
      return;
    }

    const time = entry.timestamp ? new Date(entry.timestamp) : null;
    const at = time && !Number.isNaN(time.getTime()) ? time : null;
    if (at && !this.data.sessionStart) this.data.sessionStart = at;

    if (entry.type === 'assistant') {
      this.assistant(entry, at);
    } else {
      this.lastIdlessUsage = undefined;
    }
    if (isPrompt(entry)) this.turnPending = true;
    if (entry.type === 'user' && typeof entry.message?.content === 'string') {
      const effort = EFFORT_COMMAND.exec(entry.message.content);
      if (effort) this.data.ultracodeActive = effort[1].toLowerCase() === 'ultracode';
    }
    if (entry.type === 'attachment') {
      if (entry.attachment?.type === 'ultra_effort_enter') this.data.ultracodeActive = true;
      if (entry.attachment?.type === 'ultra_effort_exit') this.data.ultracodeActive = false;
    }
    if (entry.type === 'system' && entry.subtype === 'compact_boundary' && at) {
      this.data.compactionCount = (this.data.compactionCount ?? 0) + 1;
      const post = entry.compactMetadata?.postTokens;
      this.data.contextTokens = typeof post === 'number' && Number.isFinite(post) && post >= 0 ? Math.trunc(post) : undefined;
    }
    // A background agent's tool_result lands at launch; its completion is this enqueue,
    // or (forked/resumed sessions) a queued_command attachment or the task-notification
    // user turn carrying the same notice. A fork can keep only that user turn (#893).
    const notice =
      entry.type === 'queue-operation' && entry.operation === 'enqueue' ? entry.content
      : entry.type === 'attachment' && entry.attachment?.type === 'queued_command' ? entry.attachment.prompt
      : entry.type === 'user' && entry.origin?.kind === 'task-notification' ? entry.message?.content
      : undefined;
    if (typeof notice === 'string' && at) {
      const taskId = /<task-id>([^<]+)<\/task-id>/.exec(notice)?.[1];
      const toolUseId =
        /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(notice)?.[1] ??
        (taskId ? this.agentIdToToolUseId.get(taskId) : undefined);
      // Both carriers can log the same notice; the earliest is when the agent finished.
      // Background Bash and Monitor tasks send the same notice; only agents' are kept.
      const prev = toolUseId && this.agentCompletions.get(toolUseId);
      if (toolUseId && taskId && this.agents.has(toolUseId) && !(prev && prev <= at)) this.agentCompletions.set(toolUseId, at);
      // The same rule ends a running agent or workflow: the notice needs a task id.
      const openId = this.openTasks.has(toolUseId ?? '') ? toolUseId : taskId ? this.openTaskIds.get(taskId) : undefined;
      if (taskId && openId && this.openTasks.get(openId)?.background) this.closeTask(openId);
    }

    // Only real turns carry activity; api-request-blob lines replay earlier messages' blocks.
    if ((entry.type === 'assistant' || entry.type === 'user') && Array.isArray(entry.message?.content)) {
      for (const block of entry.message.content) {
        if (block?.type === 'tool_use' && block.id && block.name) this.toolUse(block, at ?? new Date());
        if (block?.type === 'tool_result' && block.tool_use_id) this.toolResult(block, entry, at ?? new Date());
      }
    }
  }

  private assistant(entry: Entry, at: Date | null): void {
    if (at) this.data.lastAssistantResponseAt = at;
    if (typeof entry.advisorModel === 'string' && entry.advisorModel) {
      this.data.advisorModel = truncateString(entry.advisorModel, ADVISOR_MODEL_MAX_LEN, '');
    }
    const model = sanitizeTranscriptModel(entry.message?.model);
    // Claude Code writes '<synthetic>' on assistant records it generates locally.
    if (model && model !== '<synthetic>') this.data.lastAssistantModel = model;

    const raw = entry.message?.usage;
    if (!raw) {
      this.lastIdlessUsage = undefined;
      return;
    }
    const usage: SessionTokenUsage = {
      inputTokens: count(raw.input_tokens),
      outputTokens: count(raw.output_tokens),
      cacheCreationTokens: count(raw.cache_creation_input_tokens),
      cacheReadTokens: count(raw.cache_read_input_tokens),
    };
    if (this.turnPending) {
      this.turnPending = false;
      this.turnIds.clear();
      this.turnSettled = { ...ZERO_USAGE };
    }
    // A main-conversation request always sends some context, so zero is a placeholder: gateways that
    // write one record per content block give thinking blocks all-zero usage. Keep the last real size.
    const contextTokens = usage.inputTokens + usage.cacheCreationTokens + usage.cacheReadTokens;
    if (entry.isSidechain !== true && contextTokens > 0) {
      this.data.contextTokens = contextTokens;
    }

    const id = entry.message?.id;
    if (typeof id === 'string' && id && id.length <= MESSAGE_ID_MAX_LEN) {
      this.lastIdlessUsage = undefined;
      const previous = this.usageById.get(id);
      this.usageById.set(id, previous ? maxUsage(previous, usage) : usage);
      this.turnIds.add(id);
      if (this.usageById.size > MESSAGE_IDS_MAX) {
        const [oldestId, oldest] = this.usageById.entries().next().value as [string, SessionTokenUsage];
        this.usageById.delete(oldestId);
        addUsage(this.settled, oldest);
        if (this.turnIds.delete(oldestId)) addUsage(this.turnSettled, oldest);
      }
      return;
    }
    // Without an id, only an identical record right after the previous one is a duplicate.
    const fingerprint = JSON.stringify(usage);
    if (fingerprint !== this.lastIdlessUsage) {
      addUsage(this.settled, usage);
      addUsage(this.turnSettled, usage);
    }
    this.lastIdlessUsage = fingerprint;
  }

  private toolUse(block: Block, at: Date): void {
    const toolName = block.name as string;
    const input = block.input;
    const skill = toolName === 'Skill' ? name(input?.skill) : undefined;
    if (skill) this.skills.add(skill);
    const server = mcpServer(toolName);
    if (server) this.mcpServers.add(server);
    this.trackOpenTask(block, at);

    if (toolName === 'Task' || toolName === 'Agent') {
      this.agents.set(block.id as string, {
        id: block.id as string,
        type: (input?.subagent_type as string) ?? 'agent',
        model: sanitizeTranscriptModel(input?.model),
        description: (input?.description as string) ?? undefined,
        status: 'running',
        startTime: at,
        background: input?.run_in_background === true,
      });
      if (cap(this.agents, AGENTS_KEPT)) {
        // Completions and launch ids only matter for agents still tracked.
        for (const id of this.agentCompletions.keys()) if (!this.agents.has(id)) this.agentCompletions.delete(id);
        for (const [agentId, id] of this.agentIdToToolUseId) if (!this.agents.has(id)) this.agentIdToToolUseId.delete(agentId);
      }
    } else if (toolName === 'TodoWrite') {
      if (Array.isArray(input?.todos)) this.replaceTodos(input.todos.flatMap(toTodo));
    } else if (toolName === 'TaskCreate') {
      const content = text(input?.subject) ?? text(input?.description);
      this.todos.push({ content: content ?? 'Untitled task', status: taskStatus(input?.status) ?? 'pending' });
      const numbered = String(this.nextTaskId++);
      const explicit = typeof input?.taskId === 'string' || typeof input?.taskId === 'number' ? String(input.taskId) : null;
      for (const id of explicit ? [explicit] : [numbered, block.id]) if (id) this.taskIndex.set(id, this.todos.length - 1);
    } else if (toolName === 'TaskUpdate') {
      const index = this.findTask(input?.taskId);
      if (index === null) return;
      const todo = this.todos[index];
      if (input?.status === 'deleted') {
        // Drop the task, retire its ids, and shift later tasks' ids up one.
        this.todos.splice(index, 1);
        this.moveTasks((i) => (i === index ? -1 : i > index ? i - 1 : i));
        return;
      }
      const status = taskStatus(input?.status);
      if (status) todo.status = status;
      const content = text(input?.subject) ?? text(input?.description);
      if (content) todo.content = content;
    } else {
      this.tools.set(block.id as string, {
        id: block.id as string,
        name: toolName,
        target: toolTarget(toolName, input),
        status: 'running',
        startTime: at,
      });
      cap(this.tools, TOOLS_TRACKED);
    }
  }

  // Running counts: an Agent/Task or Workflow launch opens a task, a TaskStop waits for its result.
  private trackOpenTask(block: Block, at: Date): void {
    const id = block.id as string;
    const kind = block.name === 'Workflow' ? 'workflow' : block.name === 'Task' || block.name === 'Agent' ? 'agent' : null;
    if (kind) {
      this.openTasks.set(id, { kind, start: at.getTime(), background: block.input?.run_in_background === true });
      if (cap(this.openTasks, OPEN_TASKS_TRACKED)) {
        for (const [taskId, toolUseId] of this.openTaskIds) if (!this.openTasks.has(toolUseId)) this.openTaskIds.delete(taskId);
      }
    } else if (block.name === 'TaskStop') {
      const target = block.input?.task_id ?? block.input?.shell_id;
      if (typeof target === 'string' && this.openTaskIds.has(target)) {
        this.pendingStops.set(id, target);
        cap(this.pendingStops, PENDING_STOPS_TRACKED);
      }
    }
  }

  private openTaskResult(block: Block, entry: Entry): void {
    const id = block.tool_use_id as string;
    const open = this.openTasks.get(id);
    if (open) {
      const result = entry.toolUseResult;
      for (const taskId of [result?.agentId, result?.taskId]) {
        if (typeof taskId === 'string' && taskId) this.openTaskIds.set(taskId, id);
      }
      if (result?.isAsync === true || result?.status === 'async_launched') open.background = true;
      // A foreground task ends at its result; a launch that failed never ran.
      if (!open.background || block.is_error) this.closeTask(id);
    }
    const stopped = this.pendingStops.get(id);
    if (stopped !== undefined) {
      this.pendingStops.delete(id);
      // A stopped task sends no notice: the stop's own successful result ends it.
      const target = this.openTaskIds.get(stopped);
      if (!block.is_error && target) this.closeTask(target);
    }
  }

  private closeTask(toolUseId: string): void {
    this.openTasks.delete(toolUseId);
    for (const [taskId, id] of this.openTaskIds) if (id === toolUseId) this.openTaskIds.delete(taskId);
  }

  private toolResult(block: Block, entry: Entry, at: Date): void {
    const id = block.tool_use_id as string;
    this.openTaskResult(block, entry);
    const tool = this.tools.get(id);
    if (tool) {
      tool.status = block.is_error ? 'error' : 'completed';
      tool.endTime = at;
      const server = mcpServer(tool.name);
      // A call the user declined at the permission prompt is an error result too, but it says
      // nothing about the server, so it leaves the server's state as it was.
      const rejected = (entry.toolUseResult as unknown) === 'User rejected tool use';
      if (server && block.is_error && !rejected) {
        this.mcpErrors.add(server);
        cap(this.mcpErrors, MCP_ERRORS_MAX);
      } else if (server && !block.is_error) {
        this.mcpErrors.delete(server);
      }
    }

    const agent = this.agents.get(id);
    if (agent) {
      const agentId = (entry.toolUseResult as { agentId?: unknown } | undefined)?.agentId;
      if (typeof agentId === 'string' && agentId) {
        this.agentIdToToolUseId.set(agentId, id);
        agent.agentId = agentId;
      }
      // resolvedModel is what the subagent actually ran on, so it beats the caller's alias.
      agent.model = sanitizeTranscriptModel(entry.toolUseResult?.resolvedModel) ?? agent.model;
      if (entry.toolUseResult?.isAsync === true || entry.toolUseResult?.status === 'async_launched') {
        agent.background = true;
      }
      if (!agent.background) agent.endTime = at;
    }
  }

  // TodoWrite replaces the list. Each todo takes over the ids of the first unclaimed old todo
  // with the same content, so duplicate-content todos each keep their own; dropped todos' ids retire.
  private replaceTodos(next: TodoItem[]): void {
    const oldByContent = new Map<string, number[]>();
    this.todos.forEach((todo, index) => oldByContent.set(todo.content, [...(oldByContent.get(todo.content) ?? []), index]));
    const moved = new Map<number, number>();
    next.forEach((todo, index) => {
      const old = oldByContent.get(todo.content)?.shift();
      if (old !== undefined) moved.set(old, index);
    });
    this.todos = [...next];
    this.moveTasks((index) => moved.get(index) ?? -1);
  }

  // Points each live task id at its todo's new index, or retires it with -1 so it can't
  // fall back to whichever task now holds its old position.
  private moveTasks(to: (index: number) => number): void {
    for (const [id, index] of this.taskIndex) if (index >= 0) this.taskIndex.set(id, to(index));
  }

  // TaskUpdate names a task by the id TaskCreate returned, or by its 1-based position.
  // A retired id finds nothing rather than falling back to a position.
  private findTask(taskId: unknown): number | null {
    if (typeof taskId !== 'string' && typeof taskId !== 'number') return null;
    const key = String(taskId);
    const mapped = this.taskIndex.get(key);
    if (mapped !== undefined) return mapped >= 0 ? mapped : null;
    const position = /^\d+$/.test(key) ? Number(key) - 1 : -1;
    return position >= 0 && position < this.todos.length ? position : null;
  }

  // Maps and Sets become arrays so the state round-trips through JSON.
  save() {
    return {
      tools: [...this.tools],
      agents: [...this.agents],
      skills: [...this.skills],
      mcpServers: [...this.mcpServers],
      mcpErrors: [...this.mcpErrors],
      todos: this.todos,
      taskIndex: [...this.taskIndex],
      nextTaskId: this.nextTaskId,
      agentCompletions: [...this.agentCompletions],
      agentIdToToolUseId: [...this.agentIdToToolUseId],
      openTasks: [...this.openTasks],
      openTaskIds: [...this.openTaskIds],
      pendingStops: [...this.pendingStops],
      usageById: [...this.usageById],
      settled: this.settled,
      lastIdlessUsage: this.lastIdlessUsage,
      turnIds: [...this.turnIds],
      turnSettled: this.turnSettled,
      turnPending: this.turnPending,
      data: this.data,
    };
  }

  // `s` comes from JSON read with reviveDates; Map entries are [key, value] pairs the
  // reviver can't see, so their Dates are rebuilt here.
  static load(s: SavedState): Parser {
    const parser = new Parser();
    parser.tools = new Map(s.tools);
    parser.agents = new Map(s.agents);
    parser.skills = new Set(s.skills);
    parser.mcpServers = new Set(s.mcpServers);
    parser.mcpErrors = new Set(s.mcpErrors);
    parser.todos = s.todos;
    parser.taskIndex = new Map(s.taskIndex);
    parser.nextTaskId = s.nextTaskId;
    parser.agentCompletions = new Map(s.agentCompletions.map(([id, at]) => [id, new Date(at)]));
    parser.agentIdToToolUseId = new Map(s.agentIdToToolUseId);
    // Absent from state saved before the counts existed.
    parser.openTasks = new Map(s.openTasks ?? []);
    parser.openTaskIds = new Map(s.openTaskIds ?? []);
    parser.pendingStops = new Map(s.pendingStops ?? []);
    parser.usageById = new Map(s.usageById);
    parser.settled = s.settled;
    parser.lastIdlessUsage = s.lastIdlessUsage;
    parser.turnIds = new Set(s.turnIds);
    parser.turnSettled = s.turnSettled;
    parser.turnPending = s.turnPending;
    parser.data = s.data;
    return parser;
  }

  finish(): TranscriptData {
    for (const [id, endTime] of this.agentCompletions) {
      const agent = this.agents.get(id);
      if (agent?.background) agent.endTime = endTime;
    }
    for (const agent of this.agents.values()) {
      if (agent.endTime) agent.status = 'completed';
    }
    const sessionTokens = { ...this.settled };
    for (const usage of this.usageById.values()) addUsage(sessionTokens, usage);
    const lastTurnTokens = { ...this.turnSettled };
    for (const id of this.turnIds) {
      const usage = this.usageById.get(id);
      if (usage) addUsage(lastTurnTokens, usage);
    }
    return {
      ...this.data,
      tools: [...this.tools.values()].slice(-TOOLS_KEPT),
      agents: [...this.agents.values()],
      openTasks: [...this.openTasks.values()].map(({ kind, start }) => ({ kind, startTime: new Date(start) })),
      skills: [...this.skills],
      mcpServers: [...this.mcpServers],
      mcpErrors: [...this.mcpErrors],
      todos: this.todos,
      sessionTokens,
      lastTurnTokens,
    };
  }
}

// The Date fields of ToolEntry, AgentEntry, and TranscriptData.
const DATE_KEYS = new Set(['startTime', 'endTime', 'sessionStart', 'lastAssistantResponseAt']);
type SavedState = ReturnType<Parser['save']>;
const reviveDates = (key: string, value: unknown): unknown =>
  DATE_KEYS.has(key) && typeof value === 'string' ? new Date(value) : value;

/** Drops the oldest entries past `max`, returning whether any went. */
function cap<K>(collection: Map<K, unknown> | Set<K>, max: number): boolean {
  const over = collection.size > max;
  for (const key of collection.keys()) {
    if (collection.size <= max) break;
    collection.delete(key);
  }
  return over;
}

function maxUsage(a: SessionTokenUsage, b: SessionTokenUsage): SessionTokenUsage {
  return {
    inputTokens: Math.max(a.inputTokens, b.inputTokens),
    outputTokens: Math.max(a.outputTokens, b.outputTokens),
    cacheCreationTokens: Math.max(a.cacheCreationTokens, b.cacheCreationTokens),
    cacheReadTokens: Math.max(a.cacheReadTokens, b.cacheReadTokens),
  };
}

// A transcript only grows, and a long session's runs to hundreds of MB, so each run
// resumes from the last one's saved parser state instead of rereading the file (#816).
interface Cursor {
  version: string;
  ino: number;
  // Byte offset just past the last complete line the saved state has seen.
  offset: number;
  state: SavedState;
}

const CURSORS_KEPT = 32;
const CHUNK_BYTES = 1 << 20;
// A first read of a huge file can outlast Claude Code's wait, so it saves as it goes
// and the next run carries on from there.
const CHECKPOINT_BYTES = 32 << 20;
const NEWLINE = 0x0a;

// A release may parse differently, so its state starts over.
let hudVersion: string | undefined;
function getHudVersion(): string {
  if (hudVersion === undefined) {
    try {
      hudVersion = String(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    } catch {
      hudVersion = '';
    }
  }
  return hudVersion;
}

function cursorPath(dataDir: string, transcriptPath: string): string {
  const key = createHash('sha256').update(path.resolve(transcriptPath)).digest('hex');
  return path.join(dataDir, 'transcript-cursors', `${key}.json`);
}

function readCursor(file: string): Cursor | null {
  let cursor: Partial<Cursor> | null;
  try {
    cursor = JSON.parse(fs.readFileSync(file, 'utf8'), reviveDates);
  } catch {
    return null;
  }
  if (typeof cursor !== 'object' || cursor === null) return null;
  if (cursor.version !== getHudVersion() || typeof cursor.ino !== 'number') return null;
  if (typeof cursor.offset !== 'number' || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0) return null;
  return cursor as Cursor;
}

function writeCursor(file: string, cursor: Cursor): void {
  try {
    const dir = path.dirname(file);
    const isNew = !fs.existsSync(file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cursor), { mode: 0o600 });
    fs.renameSync(tmp, file);
    if (isNew) pruneCursors(dir);
  } catch (err) {
    // Without a cursor the next run just rereads the whole file.
    debug('Transcript cursor write failed:', err instanceof Error ? err.message : err);
  }
}

// Keeps the 32 most recently written files, stray temp files from a killed run included.
function pruneCursors(dir: string): void {
  const files = fs.readdirSync(dir).map((name) => path.join(dir, name));
  if (files.length <= CURSORS_KEPT) return;
  const byAge = files.map((file) => ({ file, mtime: fs.statSync(file).mtimeMs })).sort((a, b) => a.mtime - b.mtime);
  for (const { file } of byAge.slice(0, files.length - CURSORS_KEPT)) fs.rmSync(file, { force: true });
}

// The saved state still fits the file only if it is the same file, no shorter, and the
// offset still sits just past a newline (a rewritten file usually breaks that).
async function resumes(file: fs.promises.FileHandle, stat: fs.Stats, cursor: Cursor): Promise<boolean> {
  if (cursor.ino !== stat.ino || cursor.offset > stat.size) return false;
  if (cursor.offset === 0) return true;
  const { bytesRead, buffer } = await file.read(Buffer.alloc(1), 0, 1, cursor.offset - 1);
  return bytesRead === 1 && buffer[0] === NEWLINE;
}

/**
 * Feeds each complete line from `start` on, with the offset just past it. Returns the
 * offset after the last newline and the unterminated rest.
 */
async function readLines(
  file: fs.promises.FileHandle,
  start: number,
  onLine: (line: string, end: number) => void,
): Promise<{ end: number; rest: string }> {
  const buffer = Buffer.alloc(CHUNK_BYTES);
  let pending: Buffer[] = [];
  let end = start;
  let position = start;
  while (true) {
    let bytesRead: number;
    try {
      ({ bytesRead } = await file.read(buffer, 0, CHUNK_BYTES, position));
    } catch (err) {
      // A read cut short still renders, and saves, what was parsed.
      debug('Transcript read failed:', err instanceof Error ? err.message : err);
      break;
    }
    if (bytesRead === 0) break;
    const chunk = buffer.subarray(0, bytesRead);
    let from = 0;
    let newline: number;
    while ((newline = chunk.indexOf(NEWLINE, from)) !== -1) {
      const piece = chunk.subarray(from, newline);
      end = position + newline + 1;
      onLine((pending.length > 0 ? Buffer.concat([...pending, piece]) : piece).toString('utf8'), end);
      pending = [];
      from = newline + 1;
    }
    // Copied, since the buffer is reused for the next chunk.
    if (from < bytesRead) pending.push(Buffer.from(chunk.subarray(from)));
    position += bytesRead;
  }
  return { end, rest: Buffer.concat(pending).toString('utf8') };
}

/** Parses from `offset` to the end, saving the state as it goes. */
async function parseFrom(
  file: fs.promises.FileHandle,
  parser: Parser,
  offset: number,
  save: (parser: Parser, offset: number) => void,
): Promise<TranscriptData> {
  let saved = offset;
  const { end, rest } = await readLines(file, offset, (line, lineEnd) => {
    parser.line(line);
    if (lineEnd - saved >= CHECKPOINT_BYTES) {
      save(parser, lineEnd);
      saved = lineEnd;
    }
  });
  if (end > saved) save(parser, end);
  // An unterminated last line may still be being written: it counts for this
  // render but isn't saved, and the next run reads it again once it ends.
  if (rest) parser.line(rest);
  return parser.finish();
}

export async function parseTranscript(transcriptPath: string, dataDir: string): Promise<TranscriptData> {
  let file: fs.promises.FileHandle;
  try {
    // Checked before opening, which would block on a pipe.
    if (!transcriptPath || !(await fs.promises.stat(transcriptPath)).isFile()) return emptyTranscript();
    file = await fs.promises.open(transcriptPath, 'r');
  } catch {
    return emptyTranscript();
  }
  try {
    const stat = await file.stat();
    const cursorFile = cursorPath(dataDir, transcriptPath);
    const save = (parser: Parser, offset: number): void =>
      writeCursor(cursorFile, { version: getHudVersion(), ino: stat.ino, offset, state: parser.save() });
    const cursor = readCursor(cursorFile);
    if (cursor && (await resumes(file, stat, cursor))) {
      try {
        return await parseFrom(file, Parser.load(cursor.state), cursor.offset, save);
      } catch (err) {
        debug('Saved transcript state unusable, rereading:', err instanceof Error ? err.message : err);
      }
    }
    return await parseFrom(file, new Parser(), 0, save);
  } catch (err) {
    debug('Transcript read failed:', err instanceof Error ? err.message : err);
    return emptyTranscript();
  } finally {
    await file.close();
  }
}

// The id comes from the transcript and names a file, so only a plain token is used.
const AGENT_ID = /^[\w-]{1,64}$/;

/** A subagent's effort, from the first assistant record of `<session>/subagents/agent-<id>.jsonl`. */
async function subagentEffort(subagentsDir: string, agentId: string): Promise<string | undefined> {
  if (!AGENT_ID.test(agentId)) return undefined;
  const file = path.join(subagentsDir, `agent-${agentId}.jsonl`);
  try {
    // Checked before opening, which would block on a pipe.
    if (!(await fs.promises.stat(file)).isFile()) return undefined;
  } catch {
    return undefined;
  }
  // A stream rather than readLines, so the scan stops at the first reply.
  const input = fs.createReadStream(file);
  try {
    for await (const raw of readline.createInterface({ input, crlfDelay: Infinity })) {
      let entry: { type?: unknown; effort?: unknown } | null = null;
      try {
        entry = JSON.parse(raw);
      } catch {
        continue;
      }
      if (entry?.type === 'assistant') return typeof entry.effort === 'string' ? entry.effort : undefined;
    }
  } catch {
    // Gone mid-read.
  } finally {
    input.destroy();
  }
  return undefined;
}

/** Sets each agent's effort in place; agents without a known id or first reply stay without one. */
export async function addSubagentEfforts(subagentsDir: string, agents: AgentEntry[]): Promise<void> {
  await Promise.all(agents.map(async (agent) => {
    if (agent.agentId) agent.effort = await subagentEffort(subagentsDir, agent.agentId);
  }));
}
