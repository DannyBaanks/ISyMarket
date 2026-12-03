import { invalid } from "../core/util";

/*
 Operator-agnostic AI Provider Registry (`isymarket.ai-provider/v1`).

 Eliminates hardcoded personal accounts/CLIs from the core framework by letting any operator or
 third-party deployment declare model providers, task-role routing (`planner`, `editor_fast`,
 `image_gen`), fallback priority, and cost/usage attribution through config or code.
*/

export type ProviderKind = "fixture" | "nim" | "openai-compatible" | "anthropic" | "google-genai" | "ollama" | "custom";
export type AgentTaskRole = "planner" | "editor_fast" | "critic" | "image_gen";

export interface AIProviderDescriptor {
  id: string;
  kind: ProviderKind;
  display_name: string;
  models: readonly string[];
  roles: readonly AgentTaskRole[];
  priority: number;
  supports_tool_calling: boolean;
  supports_vision: boolean;
  supports_streaming: boolean;
  operator_only: boolean;
  configured: boolean;
  estimated_cost_tier: "free" | "low" | "medium" | "high";
}

export interface ProviderUsageEvent {
  provider_id: string;
  model: string;
  role: AgentTaskRole;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  ok: boolean;
  at: string;
}

export class AIProviderRegistry {
  private readonly providers = new Map<string, AIProviderDescriptor>();
  private readonly usageLog: ProviderUsageEvent[] = [];

  register(desc: AIProviderDescriptor): AIProviderDescriptor {
    if (!/^[a-z0-9_-]{2,40}$/.test(desc.id)) {
      throw invalid(`invalid provider id: ${desc.id}`);
    }
    if (!desc.models.length) {
      throw invalid(`provider ${desc.id} must declare at least one model`);
    }
    this.providers.set(desc.id, { ...desc });
    return desc;
  }

  unregister(id: string): boolean {
    return this.providers.delete(id);
  }

  list(opts?: { configuredOnly?: boolean; role?: AgentTaskRole; includeOperatorOnly?: boolean }): AIProviderDescriptor[] {
    let arr = [...this.providers.values()];
    if (opts?.configuredOnly) arr = arr.filter((p) => p.configured);
    if (opts?.role) arr = arr.filter((p) => p.roles.includes(opts.role!));
    if (opts?.includeOperatorOnly === false) arr = arr.filter((p) => !p.operator_only);
    return arr.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  }

  /** Resolve ordered candidate chain (primary + fallbacks) for a given agent task role. */
  resolveForRole(role: AgentTaskRole, opts?: { includeOperatorOnly?: boolean; preferredProviderId?: string }): Array<{ provider_id: string; model: string; kind: ProviderKind }> {
    const candidates = this.list({ configuredOnly: true, role, includeOperatorOnly: opts?.includeOperatorOnly ?? false });
    if (opts?.preferredProviderId) {
      candidates.sort((a, b) => (a.id === opts.preferredProviderId ? -1 : b.id === opts.preferredProviderId ? 1 : a.priority - b.priority));
    }
    return candidates.map((p) => ({ provider_id: p.id, model: p.models[0]!, kind: p.kind }));
  }

  recordUsage(ev: Omit<ProviderUsageEvent, "at">) {
    this.usageLog.push({ ...ev, at: new Date().toISOString() });
    if (this.usageLog.length > 500) this.usageLog.shift();
  }

  usageSummary() {
    const byProvider: Record<string, { calls: number; errors: number; input_tokens: number; output_tokens: number; avg_latency_ms: number }> = {};
    for (const ev of this.usageLog) {
      const cur = (byProvider[ev.provider_id] ??= { calls: 0, errors: 0, input_tokens: 0, output_tokens: 0, avg_latency_ms: 0 });
      cur.calls += 1;
      if (!ev.ok) cur.errors += 1;
      cur.input_tokens += ev.input_tokens;
      cur.output_tokens += ev.output_tokens;
      cur.avg_latency_ms = Math.round(((cur.avg_latency_ms * (cur.calls - 1)) + ev.latency_ms) / cur.calls);
    }
    return { total_calls: this.usageLog.length, by_provider: byProvider };
  }

  /** Hydrate default provider descriptors purely from standard environment variables (zero secrets stored). */
  static fromEnv(env = process.env): AIProviderRegistry {
    const reg = new AIProviderRegistry();
    reg.register({
      id: "fixture",
      kind: "fixture",
      display_name: "Demo Determinista",
      models: ["fixture-v1"],
      roles: ["planner", "editor_fast", "critic"],
      priority: 90,
      supports_tool_calling: true,
      supports_vision: false,
      supports_streaming: false,
      operator_only: false,
      configured: env.ISYMARKET_AGENT_FIXTURE === "1",
      estimated_cost_tier: "free",
    });
    const hasNim = Boolean(env.ISYMARKET_NIM_API_KEY || env.NVIDIA_API_KEY);
    reg.register({
      id: "nim",
      kind: "nim",
      display_name: "NVIDIA NIM",
      models: [
        env.ISYMARKET_NIM_MODEL || "nvidia/nemotron-3-ultra-550b-a55b",
        "minimaxai/minimax-m3.1-flash",
        "mistralai/mistral-large-4-1t-a52b",
      ],
      roles: ["planner", "editor_fast", "critic"],
      priority: 10,
      supports_tool_calling: true,
      supports_vision: true,
      supports_streaming: true,
      operator_only: false,
      configured: hasNim,
      estimated_cost_tier: "low",
    });
    reg.register({
      id: "nim-flux",
      kind: "nim",
      display_name: "NVIDIA NIM FLUX.1-schnell",
      models: ["black-forest-labs/flux.1-schnell"],
      roles: ["image_gen"],
      priority: 10,
      supports_tool_calling: false,
      supports_vision: false,
      supports_streaming: false,
      operator_only: false,
      configured: hasNim,
      estimated_cost_tier: "low",
    });
    if (env.OPENAI_BASE_URL || env.ISYMARKET_OPENAI_BASE_URL) {
      reg.register({
        id: "openai-compatible",
        kind: "openai-compatible",
        display_name: "OpenAI-Compatible Endpoint",
        models: [env.ISYMARKET_OPENAI_MODEL || "gpt-4o-mini"],
        roles: ["planner", "editor_fast"],
        priority: 20,
        supports_tool_calling: true,
        supports_vision: true,
        supports_streaming: true,
        operator_only: false,
        configured: Boolean(env.OPENAI_API_KEY || env.ISYMARKET_OPENAI_API_KEY),
        estimated_cost_tier: "medium",
      });
    }
    if (env.OLLAMA_HOST || env.ISYMARKET_OLLAMA_URL) {
      reg.register({
        id: "ollama",
        kind: "ollama",
        display_name: "Local Ollama",
        models: [env.ISYMARKET_OLLAMA_MODEL || "qwen2.5:14b"],
        roles: ["planner", "editor_fast"],
        priority: 30,
        supports_tool_calling: true,
        supports_vision: false,
        supports_streaming: true,
        operator_only: false,
        configured: true,
        estimated_cost_tier: "free",
      });
    }
    return reg;
  }
}
