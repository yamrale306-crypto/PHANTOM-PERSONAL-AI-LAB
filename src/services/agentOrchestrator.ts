import type {
  AgentOrchestratorAdapter,
  DelegationDispatchRequest,
  DelegationDispatchResult,
  SpecialistSuggestion,
} from './contracts';

const SPECIALTY_KEYWORDS: Array<{ keywords: string[]; weight: number; label: string }> = [
  { keywords: ['apk', 'manifest', 'jadx', 'apktool', 'dex', 'frida', 'binary', 'decompile', 'reverse', 'exported', 'smali'], weight: 3, label: 'binary/APK analysis' },
  { keywords: ['security', 'owasp', 'masvs', 'vulnerability', 'threat', 'audit', 'cve', 'tls', 'pinning', 'permission', 'hardening', 'verify'], weight: 3, label: 'security verification' },
  { keywords: ['adb', 'scrcpy', 'appium', 'device', 'oppo', 'usb', 'workflow', 'automation', 'udev', 'fedora', 'wayland', 'script'], weight: 3, label: 'device & workflow automation' },
  { keywords: ['react', 'typescript', 'express', 'rust', 'api', 'component', 'ui', 'build', 'implement', 'refactor', 'test', 'endpoint'], weight: 3, label: 'engineering implementation' },
  { keywords: ['architecture', 'protocol', 'contract', 'ipc', 'tauri', 'design', 'plan', 'boundary', 'schema', 'spec'], weight: 3, label: 'architecture & planning' },
];

/**
 * Browser sandbox demo orchestrator adapter.
 *
 * Replaceable boundary: when running inside the Fedora-native Tauri 2 shell
 * or connected to a server-side multi-agent coordinator, swap this adapter in
 * `src/services/runtime.ts` without modifying React view components.
 *
 * This adapter NEVER invokes a local or cloud LLM and never fabricates AI output.
 */
export const demoAgentOrchestratorAdapter: AgentOrchestratorAdapter = {
  mode: 'demo-sandbox',
  label: 'Demo Orchestrator Adapter (No live AI)',
  isLiveAi: false,

  suggestSpecialist(objective, candidates): SpecialistSuggestion | null {
    const eligible = candidates.filter((c) => c.status !== 'Disabled');
    if (eligible.length === 0) return null;

    const text = objective.toLowerCase();
    let best: { candidate: (typeof eligible)[number]; score: number; matched: string[]; areas: string[] } | null = null;

    for (const candidate of eligible) {
      const profileText = `${candidate.name} ${candidate.role} ${candidate.specialty} ${candidate.skillNames.join(' ')}`.toLowerCase();
      let score = 0;
      const matched = new Set<string>();
      const areas = new Set<string>();

      // Direct token match against role, specialty, and assigned skills
      const words = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
      for (const word of words) {
        if (profileText.includes(word)) {
          score += 2;
          matched.add(word);
        }
      }

      // Weighted domain keyword check
      for (const group of SPECIALTY_KEYWORDS) {
        const objectiveHits = group.keywords.filter((kw) => text.includes(kw));
        if (objectiveHits.length === 0) continue;
        const profileSupports = group.keywords.some((kw) => profileText.includes(kw));
        if (profileSupports) {
          score += objectiveHits.length * group.weight;
          for (const kw of objectiveHits) matched.add(kw);
          areas.add(group.label);
        }
      }

      // Light preference for Active agents over Idle agents on ties
      if (candidate.status === 'Active') {
        score += 0.5;
      }

      if (!best || score > best.score) {
        best = {
          candidate,
          score,
          matched: [...matched].slice(0, 5),
          areas: [...areas],
        };
      }
    }

    if (!best) return null;

    const confidence: SpecialistSuggestion['confidence'] =
      best.score >= 6 ? 'High' : best.score >= 2.5 ? 'Medium' : 'Low';

    const rationale =
      best.matched.length > 0
        ? `Matched ${best.areas.length > 0 ? best.areas.join(' and ') : 'specialist profile'} keywords (${best.matched.join(', ')}) via deterministic demo routing.`
        : `No specific domain keywords matched; defaulting to ${best.candidate.name} (${best.candidate.status}).`;

    return {
      agentId: best.candidate.id,
      agentName: best.candidate.name,
      confidence,
      rationale,
      matchedKeywords: best.matched,
    };
  },

  async dispatchDelegation(request: DelegationDispatchRequest): Promise<DelegationDispatchResult> {
    const dispatchedAt = new Date().toISOString();
    const skillNote =
      request.skills.length > 0
        ? `Snapshot skills: ${request.skills.join(', ')}`
        : 'Snapshot skills: none assigned';
    const mcpNote =
      request.mcpTools.length > 0
        ? `Snapshot MCP tools: ${request.mcpTools.join(', ')}`
        : 'Snapshot MCP tools: none assigned';

    return {
      executionMode: 'demo-simulated',
      adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
      outcome: 'Simulated',
      duration: '0.1s',
      summary: `Dry-run delegation recorded for ${request.targetAgentName} on ${request.projectName}. No cloud LLM or native tool was executed.`,
      traceSteps: [
        `[${request.delegationId}] Validated target specialist ${request.targetAgentName} (${request.permissionScope}).`,
        `Recorded model slot assignment: ${request.model}.`,
        skillNote,
        mcpNote,
        'Stopped at browser sandbox boundary — awaiting live cloud or Tauri 2 orchestrator adapter.',
      ],
      dispatchedAt,
    };
  },

  async cancelDelegation(delegationId: string): Promise<{ cancelled: boolean; note: string }> {
    return {
      cancelled: true,
      note: `Delegation ${delegationId} cancelled inside local demo orchestrator queue.`,
    };
  },
};
