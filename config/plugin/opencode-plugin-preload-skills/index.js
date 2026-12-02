import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, dirname, extname } from 'path';
import { homedir } from 'os';

var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}
function matchGlobPattern(filePath, pattern) {
  let regexPattern = pattern.replace(/\*\*\//g, "\0DOUBLESTARSLASH\0").replace(/\*\*/g, "\0DOUBLESTAR\0").replace(/\*/g, "\0SINGLESTAR\0").replace(/\?/g, "\0QUESTION\0");
  regexPattern = regexPattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  regexPattern = regexPattern.replace(/\x00DOUBLESTARSLASH\x00/g, "(?:[^/]+/)*").replace(/\x00DOUBLESTAR\x00/g, ".*").replace(/\x00SINGLESTAR\x00/g, "[^/]*").replace(/\x00QUESTION\x00/g, "[^/]");
  const regex = new RegExp(`^${regexPattern}$`);
  return regex.test(filePath);
}
function checkCondition(condition, projectDir) {
  if (condition.fileExists) {
    const fullPath = join(projectDir, condition.fileExists);
    if (!existsSync(fullPath)) return false;
  }
  if (condition.packageHasDependency) {
    const packageJsonPath = join(projectDir, "package.json");
    if (!existsSync(packageJsonPath)) return false;
    try {
      const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf-8"));
      const deps = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies,
        ...packageJson.peerDependencies
      };
      if (!deps[condition.packageHasDependency]) return false;
    } catch {
      return false;
    }
  }
  if (condition.envVar) {
    if (!process.env[condition.envVar]) return false;
  }
  return true;
}
function textContainsKeyword(text, keywords) {
  const lowerText = text.toLowerCase();
  return keywords.some((kw) => lowerText.includes(kw.toLowerCase()));
}
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function stripIgnoredTags(text, tags) {
  if (!tags || tags.length === 0) return text;
  let result = text;
  for (const tag of tags) {
    if (typeof tag !== "string" || tag.length === 0) continue;
    const escaped = escapeRegex(tag);
    const pattern = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${escaped}>`,
      "g"
    );
    result = result.replace(pattern, "");
  }
  return result;
}
function minifyContent(text) {
  return text.replace(/<!--[\s\S]*?-->/g, "").replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").replace(/^\n+/, "").replace(/\n+$/, "");
}
function minifyContentAggressive(text) {
  let result = text.replace(/<!--[\s\S]*?-->/g, "").replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "");
  result = result.replace(/^(#{1,6})\s+(.+)$/gm, (_, _hashes, title) => `[${title.toUpperCase()}]`);
  result = result.replace(/\*\*([^*]+)\*\*/g, "$1");
  result = result.replace(/\*([^*]+)\*/g, "$1");
  result = result.replace(/__([^_]+)__/g, "$1");
  result = result.replace(/(?<=\s|^)_([^_\s]+)_(?=\s|$|[.,;:!?])/gm, "$1");
  result = result.replace(/```\w*\n([\s\S]*?)```/g, (_, code) => {
    return code.split("\n").map((line) => line.trim()).filter((line) => line.length > 0).join("|");
  });
  result = result.replace(/^[-*+]\s+(.+)$/gm, "|$1");
  result = result.replace(/^\d+\.\s+(.+)$/gm, "|$1");
  result = result.replace(/(\|\S[^|]*)\n(\|)/g, "$1$2");
  result = result.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  result = result.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n").replace(/[ \t]{2,}/g, " ").replace(/^\n+/, "").replace(/\n+$/, "");
  result = result.replace(
    /\b(MANDATORY|FORBIDDEN|CRITICAL|NEVER|ALWAYS|MUST|REQUIRED)\b/g,
    ">>>$1<<<"
  );
  return result;
}
var init_utils = __esm({
  "src/utils.ts"() {
  }
});

// src/skills/loader.ts
var loader_exports = {};
__export(loader_exports, {
  calculateTotalTokens: () => calculateTotalTokens,
  filterSkillsByTokenBudget: () => filterSkillsByTokenBudget,
  formatSkillsForInjection: () => formatSkillsForInjection,
  loadSkill: () => loadSkill,
  loadSkills: () => loadSkills
});
function findSkillFile(skillName, projectDir) {
  for (const getPath of SKILL_SEARCH_PATHS) {
    const skillDir = getPath(projectDir);
    const skillPath = join(skillDir, skillName, SKILL_FILENAME);
    if (existsSync(skillPath)) {
      return skillPath;
    }
  }
  return null;
}
function parseFrontmatter(content) {
  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!frontmatterMatch?.[1]) {
    return {};
  }
  const frontmatter = frontmatterMatch[1];
  const result = {};
  const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
  if (nameMatch?.[1]) {
    result.name = nameMatch[1].trim();
  }
  const descMatch = frontmatter.match(/^description:\s*(.+)$/m);
  if (descMatch?.[1]) {
    result.description = descMatch[1].trim();
  }
  const summaryMatch = frontmatter.match(/^summary:\s*(.+)$/m);
  if (summaryMatch?.[1]) {
    result.summary = summaryMatch[1].trim();
  }
  return result;
}
function extractAutoSummary(content, maxLength = 500) {
  const withoutFrontmatter = content.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "");
  const firstSection = withoutFrontmatter.split(/\n##\s/)[0] ?? "";
  const cleaned = firstSection.replace(/^#\s+.+\n?/, "").replace(/\n+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).replace(/\s+\S*$/, "") + "...";
}
function loadSkill(skillName, projectDir) {
  const filePath = findSkillFile(skillName, projectDir);
  if (!filePath) {
    return null;
  }
  try {
    const content = readFileSync(filePath, "utf-8");
    const { name, description, summary } = parseFrontmatter(content);
    return {
      name: name ?? skillName,
      description: description ?? "",
      summary: summary ?? extractAutoSummary(content),
      content,
      filePath,
      tokenCount: estimateTokens(content)
    };
  } catch {
    return null;
  }
}
function loadSkills(skillNames, projectDir) {
  if (!Array.isArray(skillNames)) {
    return [];
  }
  const skills = [];
  for (const name of skillNames) {
    const skill = loadSkill(name, projectDir);
    if (skill) {
      skills.push(skill);
    }
  }
  return skills;
}
function applyMinification(content, level) {
  if (!level) return content;
  if (level === "aggressive") return minifyContentAggressive(content);
  return minifyContent(content);
}
function formatSkillsForInjection(skills, options = false) {
  if (!Array.isArray(skills) || skills.length === 0) {
    return "";
  }
  const opts = typeof options === "boolean" ? { useSummaries: options } : options;
  const globalUseSummaries = opts.useSummaries ?? false;
  const minificationLevel = opts.useMinification ?? false;
  const skillSettings = opts.skillSettings ?? {};
  const isAggressive = minificationLevel === "aggressive";
  const parts = skills.map((skill) => {
    const perSkillSetting = skillSettings[skill.name]?.useSummary;
    const shouldUseSummary = perSkillSetting ?? globalUseSummaries;
    let content = shouldUseSummary && skill.summary ? skill.summary : skill.content;
    content = applyMinification(content, minificationLevel);
    if (isAggressive) {
      return `[SKILL:${skill.name}]|${content.replace(/\n/g, "|")}`;
    }
    return `<preloaded-skill name="${skill.name}">
${content}
</preloaded-skill>`;
  });
  if (isAggressive) {
    return `[SKILLS]|${parts.join("|[END]|")}`;
  }
  return `<preloaded-skills>
The following skills have been automatically loaded for this session:

${parts.join("\n\n")}
</preloaded-skills>`;
}
function calculateTotalTokens(skills) {
  return skills.reduce((sum, skill) => sum + skill.tokenCount, 0);
}
function filterSkillsByTokenBudget(skills, maxTokens) {
  const result = [];
  let totalTokens = 0;
  for (const skill of skills) {
    if (totalTokens + skill.tokenCount <= maxTokens) {
      result.push(skill);
      totalTokens += skill.tokenCount;
    }
  }
  return result;
}
var SKILL_FILENAME, SKILL_SEARCH_PATHS;
var init_loader = __esm({
  "src/skills/loader.ts"() {
    init_utils();
    SKILL_FILENAME = "SKILL.md";
    SKILL_SEARCH_PATHS = [
      (dir) => join(dir, ".opencode", "skills"),
      (dir) => join(dir, ".claude", "skills"),
      () => join(homedir(), ".config", "opencode", "skills"),
      () => join(homedir(), ".claude", "skills")
    ];
  }
});
var CONFIG_FILENAME = "preload-skills.json";
var DEFAULT_TRIGGER_IGNORE_TAGS = [
  "session-history",
  "session-history-since",
  "compartment_examples_from_other_projects",
  "compartment",
  "project-memory",
  "user-profile",
  "draft"
];
var DEFAULT_CONFIG = {
  skills: [],
  fileTypeSkills: {},
  agentSkills: {},
  pathPatterns: {},
  contentTriggers: {},
  groups: {},
  conditionalSkills: [],
  skillSettings: {},
  triggerIgnoreTags: DEFAULT_TRIGGER_IGNORE_TAGS,
  injectionMethod: "systemPrompt",
  maxTokens: void 0,
  useSummaries: false,
  useMinification: false,
  showToasts: false,
  enableTools: true,
  analytics: false,
  persistAfterCompaction: true,
  debug: false
};
function findConfigFile(projectDir) {
  const locations = [
    join(projectDir, ".opencode", CONFIG_FILENAME),
    join(projectDir, CONFIG_FILENAME),
    join(homedir(), ".config", "opencode", CONFIG_FILENAME)
  ];
  for (const path of locations) {
    if (existsSync(path)) {
      return path;
    }
  }
  return null;
}
function parseStringArray(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v) => typeof v === "string" && v.length > 0);
}
function parseStringArrayRecord(raw) {
  if (!raw || typeof raw !== "object") return {};
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) {
      result[key] = value.filter((v) => typeof v === "string");
    }
  }
  return result;
}
function parseConditionalSkills(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item) => typeof item === "object" && item !== null && typeof item.skill === "string" && typeof item.if === "object"
  );
}
function parseSkillSettings(raw) {
  if (!raw || typeof raw !== "object") return {};
  const result = {};
  for (const [skillName, settings] of Object.entries(raw)) {
    if (typeof settings === "object" && settings !== null) {
      const parsed = {};
      if ("useSummary" in settings && typeof settings.useSummary === "boolean") {
        parsed.useSummary = settings.useSummary;
      }
      if (Object.keys(parsed).length > 0) {
        result[skillName] = parsed;
      }
    }
  }
  return result;
}
function loadConfigFile(projectDir) {
  const configPath = findConfigFile(projectDir);
  if (!configPath) {
    return {};
  }
  try {
    const content = readFileSync(configPath, "utf-8");
    const parsed = JSON.parse(content);
    const config = {
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      fileTypeSkills: parseStringArrayRecord(parsed.fileTypeSkills),
      agentSkills: parseStringArrayRecord(parsed.agentSkills),
      pathPatterns: parseStringArrayRecord(parsed.pathPatterns),
      contentTriggers: parseStringArrayRecord(parsed.contentTriggers),
      groups: parseStringArrayRecord(parsed.groups),
      conditionalSkills: parseConditionalSkills(parsed.conditionalSkills),
      skillSettings: parseSkillSettings(parsed.skillSettings)
    };
    if (Array.isArray(parsed.triggerIgnoreTags)) {
      config.triggerIgnoreTags = parseStringArray(parsed.triggerIgnoreTags);
    }
    if (typeof parsed.maxTokens === "number") {
      config.maxTokens = parsed.maxTokens;
    }
    if (typeof parsed.useSummaries === "boolean") {
      config.useSummaries = parsed.useSummaries;
    }
    if (typeof parsed.useMinification === "boolean") {
      config.useMinification = parsed.useMinification;
    }
    if (typeof parsed.showToasts === "boolean") {
      config.showToasts = parsed.showToasts;
    }
    if (typeof parsed.enableTools === "boolean") {
      config.enableTools = parsed.enableTools;
    }
    if (typeof parsed.analytics === "boolean") {
      config.analytics = parsed.analytics;
    }
    if (typeof parsed.persistAfterCompaction === "boolean") {
      config.persistAfterCompaction = parsed.persistAfterCompaction;
    }
    if (typeof parsed.debug === "boolean") {
      config.debug = parsed.debug;
    }
    if (parsed.injectionMethod === "systemPrompt" || parsed.injectionMethod === "chatMessage") {
      config.injectionMethod = parsed.injectionMethod;
    }
    return config;
  } catch {
    return {};
  }
}
function loadConfig(projectDir) {
  const fileConfig = loadConfigFile(projectDir);
  return {
    ...DEFAULT_CONFIG,
    ...fileConfig
  };
}

// src/index.ts
init_loader();

// src/skills/resolver.ts
init_loader();
init_utils();
function getSkillsForExtension(ext, fileTypeSkills) {
  const skills = [];
  for (const [pattern, skillNames] of Object.entries(fileTypeSkills)) {
    const extensions = pattern.split(",").map((e) => e.trim().toLowerCase());
    if (extensions.includes(ext.toLowerCase())) {
      skills.push(...skillNames);
    }
  }
  return [...new Set(skills)];
}
function getSkillsForPath(filePath, pathPatterns) {
  const skills = [];
  for (const [pattern, skillNames] of Object.entries(pathPatterns)) {
    if (matchGlobPattern(filePath, pattern)) {
      skills.push(...skillNames);
    }
  }
  return [...new Set(skills)];
}
function resolveSkillGroups(skillNames, groups) {
  const resolved = [];
  for (const name of skillNames) {
    if (name.startsWith("@") && groups[name.slice(1)]) {
      resolved.push(...groups[name.slice(1)]);
    } else {
      resolved.push(name);
    }
  }
  return [...new Set(resolved)];
}
var SkillResolverImpl = class {
  constructor(config, projectDir) {
    this.config = config;
    this.projectDir = projectDir;
  }
  skillCache = /* @__PURE__ */ new Map();
  getSkillsForExtension(ext) {
    return getSkillsForExtension(ext, this.config.fileTypeSkills ?? {});
  }
  getSkillsForPath(filePath) {
    return getSkillsForPath(filePath, this.config.pathPatterns ?? {});
  }
  resolveGroups(skillNames) {
    return resolveSkillGroups(skillNames, this.config.groups ?? {});
  }
  loadWithBudget(skillNames, currentTokens, _sessionId, _triggerType) {
    const resolved = this.resolveGroups(skillNames);
    let skills = loadSkills(resolved, this.projectDir);
    for (const skill of skills) {
      this.skillCache.set(skill.name, skill);
    }
    if (this.config.maxTokens) {
      const remainingBudget = this.config.maxTokens - currentTokens;
      skills = filterSkillsByTokenBudget(skills, remainingBudget);
    }
    return {
      skills,
      tokensUsed: calculateTotalTokens(skills)
    };
  }
  getCachedSkill(name) {
    return this.skillCache.get(name);
  }
  cacheSkill(skill) {
    this.skillCache.set(skill.name, skill);
  }
};
var ANALYTICS_FILENAME = "preload-skills-analytics.json";
var SessionManagerImpl = class {
  constructor(config, projectDir, log, initialSkillNames, initialTokensUsed) {
    this.config = config;
    this.projectDir = projectDir;
    this.log = log;
    this.initialSkillNames = initialSkillNames;
    this.initialTokensUsed = initialTokensUsed;
  }
  sessions = /* @__PURE__ */ new Map();
  analytics = /* @__PURE__ */ new Map();
  pendingSkills = /* @__PURE__ */ new Map();
  pendingFilePaths = /* @__PURE__ */ new Map();
  skillCache = /* @__PURE__ */ new Map();
  getState(sessionId) {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        initialSkillsInjected: false,
        loadedSkills: new Set(this.initialSkillNames),
        totalTokensUsed: this.initialTokensUsed
      });
    }
    return this.sessions.get(sessionId);
  }
  queueSkills(sessionId, skills, triggerType) {
    const state = this.getState(sessionId);
    const newSkills = skills.filter((s) => !state.loadedSkills.has(s.name));
    if (newSkills.length === 0) return;
    let tokensAdded = 0;
    for (const skill of newSkills) {
      state.loadedSkills.add(skill.name);
      this.skillCache.set(skill.name, skill);
      tokensAdded += skill.tokenCount;
      this.trackUsage(sessionId, skill.name, triggerType);
    }
    state.totalTokensUsed += tokensAdded;
    const existing = this.pendingSkills.get(sessionId) ?? [];
    this.pendingSkills.set(sessionId, [...existing, ...newSkills]);
    this.log("debug", `Queued ${triggerType} skills for injection`, {
      sessionId,
      skills: newSkills.map((s) => s.name),
      tokens: tokensAdded
    });
  }
  getPendingSkills(sessionId) {
    return this.pendingSkills.get(sessionId) ?? [];
  }
  clearPendingSkills(sessionId) {
    this.pendingSkills.delete(sessionId);
  }
  getAllLoadedSkills(sessionId) {
    const state = this.sessions.get(sessionId);
    if (!state) return [];
    const skills = [];
    for (const name of state.loadedSkills) {
      const skill = this.skillCache.get(name);
      if (skill) skills.push(skill);
    }
    return skills;
  }
  getCachedSkill(name) {
    return this.skillCache.get(name);
  }
  cacheSkill(skill) {
    this.skillCache.set(skill.name, skill);
  }
  trackFilePath(callId, filePath) {
    this.pendingFilePaths.set(callId, filePath);
  }
  getFilePath(callId) {
    return this.pendingFilePaths.get(callId);
  }
  clearFilePath(callId) {
    this.pendingFilePaths.delete(callId);
  }
  cleanup(sessionId) {
    this.sessions.delete(sessionId);
    this.pendingSkills.delete(sessionId);
    this.analytics.delete(sessionId);
    this.log("debug", "Cleaned up session state", { sessionId });
    this.saveAnalytics();
  }
  trackUsage(sessionId, skillName, triggerType) {
    if (!this.config.analytics) return;
    if (!this.analytics.has(sessionId)) {
      this.analytics.set(sessionId, {
        sessionId,
        skillUsage: /* @__PURE__ */ new Map()
      });
    }
    const data = this.analytics.get(sessionId);
    const now = Date.now();
    if (data.skillUsage.has(skillName)) {
      const stats = data.skillUsage.get(skillName);
      stats.loadCount++;
      stats.lastLoaded = now;
    } else {
      data.skillUsage.set(skillName, {
        skillName,
        loadCount: 1,
        triggerType,
        firstLoaded: now,
        lastLoaded: now
      });
    }
    this.saveAnalytics();
  }
  saveAnalytics() {
    if (!this.config.analytics) return;
    try {
      const analyticsPath = join(this.projectDir, ".opencode", ANALYTICS_FILENAME);
      const dir = dirname(analyticsPath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
      const serializable = {};
      for (const [sessionId, data] of this.analytics) {
        serializable[sessionId] = {
          sessionId: data.sessionId,
          skillUsage: Object.fromEntries(data.skillUsage)
        };
      }
      writeFileSync(analyticsPath, JSON.stringify(serializable, null, 2));
    } catch {
      this.log("warn", "Failed to save analytics");
    }
  }
  markInitialSkillsInjected(sessionId) {
    const state = this.getState(sessionId);
    state.initialSkillsInjected = false;
  }
};

// src/hooks/system-prompt.ts
init_loader();
function createSystemPromptHook(ctx) {
  const { config, sessionManager, initialSkills, log, toast } = ctx;
  return async (input, output) => {
    if (!input.sessionID) return;
    const state = sessionManager.getState(input.sessionID);
    const skillsToInject = [];
    if (initialSkills.length > 0) {
      skillsToInject.push(...initialSkills);
    }
    for (const name of state.loadedSkills) {
      const skill = sessionManager.getCachedSkill(name);
      if (skill && !skillsToInject.find((s) => s.name === name)) {
        skillsToInject.push(skill);
      }
    }
    const pending = sessionManager.getPendingSkills(input.sessionID);
    if (pending && pending.length > 0) {
      for (const skill of pending) {
        if (!skillsToInject.find((s) => s.name === skill.name)) {
          skillsToInject.push(skill);
        }
      }
      sessionManager.clearPendingSkills(input.sessionID);
    }
    if (skillsToInject.length > 0) {
      const formatted = formatSkillsForInjection(skillsToInject, {
        useSummaries: config.useSummaries,
        useMinification: config.useMinification,
        skillSettings: config.skillSettings
      });
      output.system.push(formatted);
      if (!state.initialSkillsInjected && initialSkills.length > 0) {
        state.initialSkillsInjected = true;
        const names = initialSkills.map((s) => s.name);
        log("info", "Injected skills into system prompt", {
          sessionID: input.sessionID,
          skills: names
        });
        toast(`Loaded ${names.length} skill${names.length === 1 ? "" : "s"}: ${names.join(", ")}`);
      }
      if (pending && pending.length > 0) {
        const pendingNames = pending.map((s) => s.name);
        toast(`Triggered skill${pendingNames.length === 1 ? "" : "s"}: ${pendingNames.join(", ")}`);
      }
    }
  };
}

// src/hooks/chat-message.ts
init_loader();
init_utils();
function createChatMessageHook(ctx) {
  const { config, sessionManager, skillResolver, initialSkills, initialFormattedContent, log, toast } = ctx;
  const useSystemPromptInjection = config.injectionMethod === "systemPrompt";
  return async (input, output) => {
    if (!input.sessionID) return;
    const state = sessionManager.getState(input.sessionID);
    const firstTextPart = output.parts.find((p) => p.type === "text");
    if (!firstTextPart || !("text" in firstTextPart)) return;
    const messageText = stripIgnoredTags(
      firstTextPart.text,
      config.triggerIgnoreTags ?? []
    );
    if (input.agent && config.agentSkills?.[input.agent]) {
      const result = skillResolver.loadWithBudget(
        config.agentSkills[input.agent],
        state.totalTokensUsed,
        input.sessionID,
        "agent"
      );
      if (result.skills.length > 0) {
        sessionManager.queueSkills(input.sessionID, result.skills, "agent");
      }
    }
    if (config.contentTriggers) {
      for (const [keyword, skillNames] of Object.entries(config.contentTriggers)) {
        if (textContainsKeyword(messageText, [keyword])) {
          const result = skillResolver.loadWithBudget(
            skillNames,
            state.totalTokensUsed,
            input.sessionID,
            "content"
          );
          if (result.skills.length > 0) {
            sessionManager.queueSkills(input.sessionID, result.skills, "content");
          }
        }
      }
    }
    if (!useSystemPromptInjection) {
      const contentToInject = [];
      if (!state.initialSkillsInjected && initialFormattedContent) {
        contentToInject.push(initialFormattedContent);
        state.initialSkillsInjected = true;
        const names = initialSkills.map((s) => s.name);
        log("info", "Injected initial preloaded skills", {
          sessionID: input.sessionID,
          skills: names
        });
        toast(`Loaded ${names.length} skill${names.length === 1 ? "" : "s"}: ${names.join(", ")}`);
      }
      const pending = sessionManager.getPendingSkills(input.sessionID);
      if (pending && pending.length > 0) {
        const formatted = formatSkillsForInjection(pending, {
          useSummaries: config.useSummaries,
          useMinification: config.useMinification,
          skillSettings: config.skillSettings
        });
        if (formatted) {
          contentToInject.push(formatted);
          const pendingNames = pending.map((s) => s.name);
          log("info", "Injected triggered skills", {
            sessionID: input.sessionID,
            skills: pendingNames
          });
          toast(`Triggered skill${pendingNames.length === 1 ? "" : "s"}: ${pendingNames.join(", ")}`);
        }
        sessionManager.clearPendingSkills(input.sessionID);
      }
      if (contentToInject.length > 0) {
        firstTextPart.text = `${contentToInject.join("\n\n")}

---

${firstTextPart.text}`;
      }
    }
  };
}
var FILE_TOOLS = ["read", "edit", "write", "glob", "grep"];
function getFilePathFromArgs(args) {
  if (typeof args.filePath === "string") return args.filePath;
  if (typeof args.path === "string") return args.path;
  if (typeof args.file === "string") return args.file;
  return null;
}
function createToolExecuteHooks(ctx) {
  const { config, sessionManager, skillResolver, log } = ctx;
  const before = async (input, output) => {
    if (!FILE_TOOLS.includes(input.tool)) return;
    const filePath = getFilePathFromArgs(output.args);
    if (filePath) {
      sessionManager.trackFilePath(input.callID, filePath);
      log("debug", "Captured file path from tool", {
        tool: input.tool,
        callID: input.callID,
        filePath
      });
    }
  };
  const after = async (input, _output) => {
    if (!FILE_TOOLS.includes(input.tool)) return;
    if (!input.sessionID) return;
    const filePath = sessionManager.getFilePath(input.callID);
    sessionManager.clearFilePath(input.callID);
    if (!filePath) {
      log("debug", "No file path found for tool call", {
        tool: input.tool,
        callID: input.callID
      });
      return;
    }
    const state = sessionManager.getState(input.sessionID);
    const ext = extname(filePath);
    log("debug", "Processing file access", {
      tool: input.tool,
      filePath,
      extension: ext
    });
    if (ext && config.fileTypeSkills) {
      const extSkillNames = skillResolver.getSkillsForExtension(ext);
      if (extSkillNames.length > 0) {
        log("debug", "Found skills for extension", { ext, skills: extSkillNames });
        const result = skillResolver.loadWithBudget(
          extSkillNames,
          state.totalTokensUsed,
          input.sessionID,
          "fileType"
        );
        if (result.skills.length > 0) {
          sessionManager.queueSkills(input.sessionID, result.skills, "fileType");
        }
      }
    }
    if (config.pathPatterns) {
      const pathSkillNames = skillResolver.getSkillsForPath(filePath);
      if (pathSkillNames.length > 0) {
        log("debug", "Found skills for path pattern", { filePath, skills: pathSkillNames });
        const result = skillResolver.loadWithBudget(
          pathSkillNames,
          state.totalTokensUsed,
          input.sessionID,
          "path"
        );
        if (result.skills.length > 0) {
          sessionManager.queueSkills(input.sessionID, result.skills, "path");
        }
      }
    }
  };
  return { before, after };
}

// src/hooks/lifecycle.ts
init_loader();
function createLifecycleHooks(ctx) {
  const { config, sessionManager, log } = ctx;
  const compacting = async (input, output) => {
    if (!config.persistAfterCompaction) return;
    const allLoadedSkills = sessionManager.getAllLoadedSkills(input.sessionID);
    if (allLoadedSkills.length === 0) return;
    const formatted = formatSkillsForInjection(allLoadedSkills, {
      useSummaries: config.useSummaries,
      useMinification: config.useMinification,
      skillSettings: config.skillSettings
    });
    output.context.push(
      `## Preloaded Skills

The following skills were loaded during this session and should persist:

${formatted}`
    );
    sessionManager.markInitialSkillsInjected(input.sessionID);
    log("info", "Added all loaded skills to compaction context", {
      sessionID: input.sessionID,
      skillCount: allLoadedSkills.length
    });
    sessionManager.saveAnalytics();
  };
  const event = async ({ event: event2 }) => {
    if (event2.type === "session.deleted" && "sessionID" in event2.properties) {
      const sessionID = event2.properties.sessionID;
      sessionManager.cleanup(sessionID);
    }
  };
  return { compacting, event };
}

// src/tools/loaded-skills.ts
function formatSkillTable(skills) {
  const totalTokens = skills.reduce((sum, s) => sum + s.tokens, 0);
  const lines = skills.map(
    (s) => `- **${s.name}** (${s.tokens} tokens) \u2014 ${s.description}`
  );
  return [
    `**${skills.length} skill${skills.length === 1 ? "" : "s"} loaded** (${totalTokens} total tokens)`,
    "",
    ...lines
  ].join("\n");
}
function formatToast(skills, tokensUsed) {
  const lines = skills.map((s) => `\u2022 ${s.name} (${s.tokens} tok)`);
  return [
    `${skills.length} skill${skills.length === 1 ? "" : "s"} loaded (${tokensUsed} tokens):`,
    ...lines
  ].join("\n");
}
function createLoadedSkillsTool(sessionManager, toast) {
  return {
    description: "List all preloaded skills for the current session \u2014 names, descriptions, and token counts.",
    args: {},
    async execute(_args, context) {
      const state = sessionManager.getState(context.sessionID);
      const skills = sessionManager.getAllLoadedSkills(context.sessionID);
      if (skills.length === 0) {
        return "No skills currently loaded for this session.";
      }
      const skillInfos = skills.map((skill) => ({
        name: skill.name,
        description: skill.description,
        tokens: skill.tokenCount
      }));
      toast(formatToast(skillInfos, state.totalTokensUsed), "success");
      return [
        formatSkillTable(skillInfos),
        "",
        `Token budget: ${state.totalTokensUsed} used`
      ].join("\n");
    }
  };
}

// src/hooks/index.ts
function createHooks(ctx) {
  const { before, after } = createToolExecuteHooks(ctx);
  const { compacting, event } = createLifecycleHooks(ctx);
  const useSystemPromptInjection = ctx.config.injectionMethod === "systemPrompt";
  const enableTools = ctx.config.enableTools !== false;
  return {
    ...useSystemPromptInjection && {
      "experimental.chat.system.transform": createSystemPromptHook(ctx)
    },
    "chat.message": createChatMessageHook(ctx),
    "tool.execute.before": before,
    "tool.execute.after": after,
    "experimental.session.compacting": compacting,
    event,
    ...enableTools && {
      tool: {
        loaded_skills: createLoadedSkillsTool(ctx.sessionManager, ctx.toast)
      }
    }
  };
}

// src/index.ts
init_utils();
init_utils();
function resolveConditionalSkills(config, projectDir) {
  if (!config.conditionalSkills?.length) return [];
  const resolved = [];
  for (const { skill, if: condition } of config.conditionalSkills) {
    if (checkCondition(condition, projectDir)) {
      resolved.push(skill);
    }
  }
  return resolved;
}
var PreloadSkillsPlugin = async (ctx) => {
  const config = loadConfig(ctx.directory);
  const log = (level, message, extra) => {
    if (level === "debug" && !config.debug) return;
    ctx.client.app.log({
      body: {
        service: "preload-skills",
        level,
        message,
        extra
      }
    });
  };
  const allInitialSkillNames = [
    ...config.skills,
    ...resolveConditionalSkills(config, ctx.directory)
  ];
  const resolvedInitialNames = resolveSkillGroups(allInitialSkillNames, config.groups ?? {});
  let initialSkills = loadSkills(resolvedInitialNames, ctx.directory);
  let initialTokensUsed = calculateTotalTokens(initialSkills);
  if (config.maxTokens && initialTokensUsed > config.maxTokens) {
    const { filterSkillsByTokenBudget: filterSkillsByTokenBudget2 } = await Promise.resolve().then(() => (init_loader(), loader_exports));
    initialSkills = filterSkillsByTokenBudget2(initialSkills, config.maxTokens);
    initialTokensUsed = calculateTotalTokens(initialSkills);
  }
  const initialFormattedContent = formatSkillsForInjection(initialSkills, {
    useSummaries: config.useSummaries,
    useMinification: config.useMinification,
    skillSettings: config.skillSettings
  });
  if (initialSkills.length > 0) {
    const loadedNames = initialSkills.map((s) => s.name);
    const missingNames = allInitialSkillNames.filter(
      (s) => !loadedNames.includes(s) && !s.startsWith("@")
    );
    log("info", `Loaded ${initialSkills.length} initial skills`, {
      loaded: loadedNames,
      tokens: initialTokensUsed,
      missing: missingNames.length > 0 ? missingNames : void 0
    });
  }
  const hasTriggeredSkills = Object.keys(config.fileTypeSkills ?? {}).length > 0 || Object.keys(config.agentSkills ?? {}).length > 0 || Object.keys(config.pathPatterns ?? {}).length > 0 || Object.keys(config.contentTriggers ?? {}).length > 0;
  if (allInitialSkillNames.length === 0 && !hasTriggeredSkills) {
    log("warn", "No skills configured. Create .opencode/preload-skills.json");
  }
  const sessionManager = new SessionManagerImpl(
    config,
    ctx.directory,
    log,
    new Set(initialSkills.map((s) => s.name)),
    initialTokensUsed
  );
  for (const skill of initialSkills) {
    sessionManager.cacheSkill(skill);
  }
  const skillResolver = new SkillResolverImpl(config, ctx.directory);
  const toast = (message, variant = "info") => {
    if (!config.showToasts) return;
    ctx.client.tui.showToast({
      body: { message, variant, duration: 3e3 }
    });
  };
  const pluginContext = {
    config,
    projectDir: ctx.directory,
    log,
    toast,
    sessionManager,
    skillResolver,
    initialSkills,
    initialFormattedContent};
  return createHooks(pluginContext);
};
function makeV1Ctx(directory) {
  return {
    directory,
    client: {
      app: { log: async () => {} },
      tui: { showToast: async () => {} }
    }
  };
}
var pluginModule = {
  id: "preload-skills",
  async setup(ctx) {
    const hooks = await PreloadSkillsPlugin(makeV1Ctx(ctx.location.directory));

    const sysHook = hooks["experimental.chat.system.transform"];
    if (sysHook) {
      const inject = async (event) => {
        const out = { system: [] };
        await sysHook({ sessionID: event.sessionID }, out);
        for (const s of out.system) event.system.push({ type: "text", text: s });
      };
      await ctx.session.hook("context", inject);
      await ctx.session.hook("compaction", inject);
    }

    const chatHook = hooks["chat.message"];
    if (chatHook) {
      await ctx.session.hook("prompt", async (event) => {
        const out = { parts: [{ type: "text", text: event.prompt.text }] };
        await chatHook({ sessionID: event.sessionID }, out);
        const mutated = out.parts[0];
        if (mutated && typeof mutated.text === "string" && mutated.text !== event.prompt.text) {
          event.prompt.text = mutated.text;
        }
      });
    }

    const beforeHook = hooks["tool.execute.before"];
    if (beforeHook) {
      await ctx.tool.hook("execute.before", (event) =>
        beforeHook({ tool: event.tool, callID: event.id, sessionID: event.sessionID }, { args: event.input })
      );
    }

    const afterHook = hooks["tool.execute.after"];
    if (afterHook) {
      await ctx.tool.hook("execute.after", (event) =>
        afterHook({ tool: event.tool, callID: event.id, sessionID: event.sessionID }, {})
      );
    }

    const compacting = hooks["experimental.session.compacting"];
    if (compacting) {
      await ctx.session.hook("compaction", async (event) => {
        const out = { context: [] };
        await compacting({ sessionID: event.sessionID }, out);
        for (const c of out.context) event.system.push({ type: "text", text: c });
      });
    }

    const controller = new AbortController();
    if (hooks.event) {
      const lifecycle = hooks.event;
      void (async () => {
        try {
          for await (const ev of ctx.event.subscribe({ signal: controller.signal })) {
            await lifecycle({ event: { type: ev.type, properties: ev.data ?? {} } });
          }
        } catch {}
      })();
    }

    const loadedSkills = hooks.tool && hooks.tool.loaded_skills;
    if (loadedSkills) {
      await ctx.tool.transform((editor) => {
        editor.add({
          name: "loaded_skills",
          description: loadedSkills.description,
          input: { type: "object", properties: {}, additionalProperties: false },
          async execute(_args, context) {
            const result = await loadedSkills.execute({}, { sessionID: context.sessionID });
            return { content: result };
          }
        });
      });
    }

    return () => controller.abort();
  },
  server: PreloadSkillsPlugin
};
var index_default = pluginModule;

export { DEFAULT_TRIGGER_IGNORE_TAGS, PreloadSkillsPlugin, index_default as default, formatSkillsForInjection, loadSkills, stripIgnoredTags };
//# sourceMappingURL=index.js.map
//# sourceMappingURL=index.js.map