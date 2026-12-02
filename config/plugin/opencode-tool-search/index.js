// dist/src/plugin.js
import { tool } from "@opencode-ai/plugin";

// dist/src/bm25.js
var DEFAULT_CONFIG = {
  k1: 0.9,
  b: 0.4
};
function tokenize(text) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length > 0);
}
function buildTermFrequency(terms) {
  const tf = /* @__PURE__ */ new Map();
  for (const term of terms) {
    tf.set(term, (tf.get(term) ?? 0) + 1);
  }
  return tf;
}
function calculateIDF(documentCount, df) {
  return Math.log((documentCount - df + 0.5) / (df + 0.5) + 1);
}
function scoreDocument(doc, queryTerms, index) {
  const { k1, b } = index.config;
  let score = 0;
  for (const term of queryTerms) {
    const df = index.documentFrequency.get(term) ?? 0;
    if (df === 0)
      continue;
    const tf = doc.termFrequency.get(term) ?? 0;
    if (tf === 0)
      continue;
    const idf = calculateIDF(index.documentCount, df);
    const numerator = tf * (k1 + 1);
    const denominator = tf + k1 * (1 - b + b * (doc.length / index.averageDocumentLength));
    score += idf * (numerator / denominator);
  }
  return score;
}
function createIndex(items, getFields, config = {}) {
  const finalConfig = { ...DEFAULT_CONFIG, ...config };
  const documents = [];
  const documentFrequency = /* @__PURE__ */ new Map();
  for (const item of items) {
    const terms = getFields(item).flatMap(tokenize);
    const termFrequency = buildTermFrequency(terms);
    for (const term of termFrequency.keys()) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
    documents.push({ terms, termFrequency, length: terms.length });
  }
  const totalLength = documents.reduce((sum, d) => sum + d.length, 0);
  const averageDocumentLength = documents.length > 0 ? totalLength / documents.length : 0;
  return {
    documents,
    items,
    documentFrequency,
    averageDocumentLength,
    documentCount: documents.length,
    config: finalConfig
  };
}
function search(index, query, limit = 10) {
  if (index.documentCount === 0)
    return [];
  const queryTerms = tokenize(query);
  if (queryTerms.length === 0)
    return [];
  const results = [];
  for (let i = 0; i < index.documents.length; i++) {
    const score = scoreDocument(index.documents[i], queryTerms, index);
    if (score > 0) {
      results.push({ item: index.items[i], score });
    }
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

// dist/src/catalog.js
var Catalog = class {
  entries = /* @__PURE__ */ new Map();
  bm25Config;
  indexDirty = true;
  cachedIndex = null;
  constructor(config = {}) {
    this.bm25Config = {
      k1: config.k1 ?? 0.9,
      b: config.b ?? 0.4
    };
  }
  register(id, description, parameters) {
    const existing = this.entries.get(id);
    if (!existing || existing.description !== description) {
      this.entries.set(id, { id, description, parameters });
      this.indexDirty = true;
    }
  }
  search(query, limit) {
    const index = this.getIndex();
    return search(index, query, limit).map((r) => r.item);
  }
  searchRegex(pattern, limit) {
    const regex = new RegExp(pattern, "i");
    const items = Array.from(this.entries.values());
    return items.filter((e) => regex.test(e.id) || regex.test(e.description)).slice(0, limit);
  }
  get(id) {
    return this.entries.get(id);
  }
  get size() {
    return this.entries.size;
  }
  getIndex() {
    if (this.indexDirty || !this.cachedIndex) {
      const items = Array.from(this.entries.values());
      this.cachedIndex = createIndex(items, (entry) => [entry.id, entry.description], this.bm25Config);
      this.indexDirty = false;
    }
    return this.cachedIndex;
  }
};

// dist/src/plugin.js
var SEARCH_TOOL_IDS = /* @__PURE__ */ new Set(["tool_search", "tool_search_regex"]);
var DEFAULT_DEFER_MSG = "[d]";
function summarizeParameters(params) {
  if (!params || typeof params !== "object")
    return "(none)";
  const schema = params;
  const props = schema.properties;
  if (!props || typeof props !== "object")
    return "(none)";
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  const lines = [];
  for (const [name, def] of Object.entries(props)) {
    if (!def || typeof def !== "object")
      continue;
    const d = def;
    const type = typeof d.type === "string" ? d.type : "unknown";
    const desc = typeof d.description === "string" ? d.description : "";
    const req = required.has(name) ? " (required)" : "";
    lines.push(`  - ${name}: ${type}${req}${desc ? ` \u2014 ${desc}` : ""}`);
  }
  return lines.length > 0 ? lines.join("\n") : "(none)";
}
function showToast(ctx, title, message, variant = "info", duration = 3e3) {
  setTimeout(() => {
    ctx.client.tui.showToast({ body: { title, message, variant, duration } }).catch(() => {
    });
  }, 100);
}
var ToolSearchPlugin = async (ctx, options) => {
  const config = options ?? {};
  const alwaysLoad = /* @__PURE__ */ new Set([...SEARCH_TOOL_IDS, ...config.alwaysLoad ?? []]);
  const searchLimit = config.searchLimit ?? 5;
  const deferDescription = config.deferDescription ?? DEFAULT_DEFER_MSG;
  const catalog = new Catalog({
    k1: config.bm25?.k1,
    b: config.bm25?.b
  });
  let deferredCount = 0;
  let totalCount = 0;
  let toastShown = false;
  setTimeout(() => {
    showToast(ctx, "Tool Search", "Active \u2014 tools will be deferred on first prompt.", "info", 4e3);
  }, 3e3);
  return {
    tool: {
      tool_search: tool({
        description: [
          "Search for available tools by keyword.",
          "Use this whenever you need a capability but the tool has a [d] description.",
          "",
          "Examples:",
          '  tool_search({ query: "file" })        \u2192 tools for reading/writing files',
          '  tool_search({ query: "search code" })  \u2192 grep, ast-grep tools',
          '  tool_search({ query: "github issue" }) \u2192 GitHub issue tools',
          "",
          "Returns full descriptions and parameters of matching tools."
        ].join("\n"),
        args: {
          query: tool.schema.string().describe("Search keywords describing the capability you need")
        },
        async execute(args) {
          const results = catalog.search(args.query, searchLimit);
          if (results.length === 0) {
            return `No tools found matching "${args.query}". Try broader keywords.`;
          }
          const formatted = results.map((r) => `### ${r.id}
${r.description}

Parameters:
${summarizeParameters(r.parameters)}`).join("\n\n---\n\n");
          return `Found ${results.length} tool(s):

${formatted}`;
        }
      }),
      tool_search_regex: tool({
        description: [
          "Search for tools using a regex pattern (case-insensitive).",
          "Matches against tool names and descriptions.",
          "",
          "Examples:",
          '  tool_search_regex({ pattern: "github.*issue" }) \u2192 GitHub issue tools',
          '  tool_search_regex({ pattern: "^read" })         \u2192 tools starting with "read"',
          '  tool_search_regex({ pattern: "file|directory" }) \u2192 file/directory tools'
        ].join("\n"),
        args: {
          pattern: tool.schema.string().describe("Regex pattern to match against tool names and descriptions")
        },
        async execute(args) {
          let results;
          try {
            results = catalog.searchRegex(args.pattern, searchLimit);
          } catch {
            return `Invalid regex: "${args.pattern}". Provide a valid regex pattern.`;
          }
          if (results.length === 0) {
            return `No tools matched pattern "${args.pattern}". Try a different regex.`;
          }
          const formatted = results.map((r) => `### ${r.id}
${r.description}

Parameters:
${summarizeParameters(r.parameters)}`).join("\n\n---\n\n");
          return `Found ${results.length} tool(s):

${formatted}`;
        }
      })
    },
    "tool.definition": async (input, output) => {
      if (SEARCH_TOOL_IDS.has(input.toolID))
        return;
      catalog.register(input.toolID, output.description, output.parameters);
      if (!alwaysLoad.has(input.toolID)) {
        output.description = deferDescription;
      }
    },
    "experimental.chat.system.transform": async (input, output) => {
      totalCount = catalog.size;
      deferredCount = totalCount - (alwaysLoad.size - SEARCH_TOOL_IDS.size);
      if (deferredCount < 0)
        deferredCount = 0;
      if (deferredCount > 0) {
        const isAnthropic = input.model?.providerID === "anthropic";
        const lines = [
          `[Tool Search] You have access to ${totalCount} tools total. ${deferredCount} of them have deferred descriptions ([d]) to save context.`,
          'When you see a tool with "[d]" in its description, call tool_search("<keywords>") to discover its full capabilities before using it.',
          "Always search before concluding you lack a capability."
        ];
        if (!isAnthropic) {
          lines.push('IMPORTANT: Do NOT call any tool whose description is just "[d]". You MUST call tool_search first to get the full description and parameters, then call the tool.');
        }
        output.system.push(lines.join(" "));
        if (!toastShown) {
          toastShown = true;
          showToast(ctx, "Tool Search", `${deferredCount}/${totalCount} tools deferred.`, "info", 4e3);
        }
      }
    }
  };
};

// dist/index.js
export default {
  id: "opencode-tool-search",

  async setup(ctx) {
    const config = ctx.options ?? {};
    const alwaysLoad = new Set([...SEARCH_TOOL_IDS, ...config.alwaysLoad ?? []]);
    const searchLimit = config.searchLimit ?? 5;
    const deferDescription = config.deferDescription ?? DEFAULT_DEFER_MSG;
    const catalog = new Catalog({
      k1: config.bm25?.k1,
      b: config.bm25?.b,
    });

    await ctx.tool.transform((editor) => {
      editor.add({
        name: "tool_search",
        description: [
          "Search for available tools by keyword.",
          "Use this whenever you need a capability but the tool has a [d] description.",
          "",
          "Examples:",
          '  tool_search({ query: "file" })        → tools for reading/writing files',
          '  tool_search({ query: "search code" })  → grep, ast-grep tools',
          '  tool_search({ query: "github issue" }) → GitHub issue tools',
          "",
          "Returns full descriptions and parameters of matching tools.",
        ].join("\n"),
        input: {
          type: "object",
          properties: { query: { type: "string", description: "Search keywords describing the capability you need" } },
          required: ["query"],
          additionalProperties: false,
        },
        async execute(args) {
          const results = catalog.search(args.query, searchLimit);
          if (results.length === 0) {
            return { content: `No tools found matching "${args.query}". Try broader keywords.` };
          }
          const formatted = results.map((r) => `### ${r.id}
${r.description}

Parameters:
${summarizeParameters(r.parameters)}`).join("\n\n---\n\n");
          return { content: `Found ${results.length} tool(s):\n\n${formatted}` };
        },
      });
      editor.add({
        name: "tool_search_regex",
        description: [
          "Search for tools using a regex pattern (case-insensitive).",
          "Matches against tool names and descriptions.",
          "",
          "Examples:",
          '  tool_search_regex({ pattern: "github.*issue" }) → GitHub issue tools',
          '  tool_search_regex({ pattern: "^read" })         → tools starting with "read"',
          '  tool_search_regex({ pattern: "file|directory" }) → file/directory tools',
        ].join("\n"),
        input: {
          type: "object",
          properties: { pattern: { type: "string", description: "Regex pattern to match against tool names and descriptions" } },
          required: ["pattern"],
          additionalProperties: false,
        },
        async execute(args) {
          let results;
          try {
            results = catalog.searchRegex(args.pattern, searchLimit);
          } catch {
            return { content: `Invalid regex: "${args.pattern}". Provide a valid regex pattern.` };
          }
          if (results.length === 0) {
            return { content: `No tools matched pattern "${args.pattern}". Try a different regex.` };
          }
          const formatted = results.map((r) => `### ${r.id}
${r.description}

Parameters:
${summarizeParameters(r.parameters)}`).join("\n\n---\n\n");
          return { content: `Found ${results.length} tool(s):\n\n${formatted}` };
        },
      });

      for (const entry of editor.list()) {
        if (SEARCH_TOOL_IDS.has(entry.id)) continue;
        catalog.register(entry.id, entry.description, entry.input);
        if (!alwaysLoad.has(entry.id)) {
          editor.update(entry.id, (draft) => {
            draft.description = deferDescription;
          });
        }
      }
    });

    await ctx.session.hook("context", (event) => {
      const totalCount = catalog.size;
      let deferredCount = totalCount - (alwaysLoad.size - SEARCH_TOOL_IDS.size);
      if (deferredCount < 0) deferredCount = 0;
      if (deferredCount <= 0) return;
      const isAnthropic = event?.model?.providerID === "anthropic";
      const lines = [
        `[Tool Search] You have access to ${totalCount} tools total. ${deferredCount} of them have deferred descriptions ([d]) to save context.`,
        'When you see a tool with "[d]" in its description, call tool_search("<keywords>") to discover its full capabilities before using it.',
        "Always search before concluding you lack a capability.",
      ];
      if (!isAnthropic) {
        lines.push('IMPORTANT: Do NOT call any tool whose description is just "[d]". You MUST call tool_search first to get the full description and parameters, then call the tool.');
      }
      event.system.push({ type: "text", text: lines.join(" ") });
    });
  },

  server: ToolSearchPlugin,
};

