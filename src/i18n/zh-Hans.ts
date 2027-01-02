import type { Messages } from "./types.ts";

export const zhHans: Messages = {
  // Labels
  "label.context": "上下文",
  "label.usage": "用量",
  "label.weekly": "本周",
  "label.approxRam": "内存",
  "label.approxCpu": "CPU",
  "label.promptCache": "缓存",
  "label.cacheHitRate": "缓存命中",
  "label.rules": "规则",
  "label.hooks": "钩子",
  "label.cost": "费用",
  "label.today": "今日",
  "label.week": "本周",
  "label.tokens": "词元",
  "label.lastTurn": "上一轮",
  "label.sessionStarted": "开始",
  "label.lastReply": "上次回复",
  "label.advisor": "顾问",
  "label.compactions": "压缩次数",
  "label.agents": "代理",
  "label.workflows": "工作流",

  // Status
  "status.limitReached": "已达上限",
  "status.allTodosComplete": "全部完成",
  "status.expired": "已过期",

  // Format
  "format.resets": "重置于",
  "format.resetsIn": "重置剩余",
  "format.absoluteTime": "{time}",
  "format.untilTime": "至 {time}",
  "format.in": "输入",
  "format.cache": "缓存",
  "format.out": "输出",
  "format.tok": "词元",
  "format.tokPerSec": "tok/s",
  "format.justNow": "刚刚",
  "format.relativeTime": "{value} 前",
  "format.elapsed": "已过 {value}%",

  // Init
  "init.initializing": "[claude-hud] 正在初始化...",
  "init.macosNote":
    "[claude-hud] 注意：在 macOS 上，您可能需要重启 Claude Code 才能显示 HUD。",
};
