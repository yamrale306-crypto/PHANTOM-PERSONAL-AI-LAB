export type ExecutionMode = 'demo-simulated' | 'cloud-assisted' | 'native-autonomous';

export interface DelegationPolicyInput {
  executionMode: ExecutionMode;
  targetProjectId: string;
  agentProjectAccessMode: 'All' | 'Restricted';
  agentAllowedProjectIds: readonly string[];
  requestedMcpTools: readonly string[];
  mcpToolPolicies: Record<string, 'Allow' | 'Ask' | 'Deny'>;
  requireApprovalForDelegation: boolean;
  enforceProjectPermissions: boolean;
  isLiveOrchestratorAvailable: boolean;
}

export interface DelegationPolicyDecision {
  allowed: boolean;
  requiresApproval: boolean;
  code:
    | 'ALLOWED'
    | 'APPROVAL_REQUIRED'
    | 'PROJECT_ACCESS_DENIED'
    | 'MCP_TOOL_DENIED'
    | 'LIVE_MODE_UNAVAILABLE';
  blockedTools: string[];
  approvalTools: string[];
  reason: string;
}

/**
 * Backend-verifiable agent delegation policy evaluator.
 * Strictly separates simulated demo orchestration from live autonomous execution
 * and enforces project and MCP tool permissions.
 */
export function evaluateDelegationPolicy(input: DelegationPolicyInput): DelegationPolicyDecision {
  if (input.executionMode === 'native-autonomous' && !input.isLiveOrchestratorAvailable) {
    return {
      allowed: false,
      requiresApproval: false,
      code: 'LIVE_MODE_UNAVAILABLE',
      blockedTools: [],
      approvalTools: [],
      reason:
        'Native autonomous execution is unavailable in the browser preview runtime. Use demo-simulated mode or attach the Fedora Tauri 2 host.',
    };
  }

  if (input.enforceProjectPermissions && input.agentProjectAccessMode !== 'All') {
    if (!input.agentAllowedProjectIds.includes(input.targetProjectId)) {
      return {
        allowed: false,
        requiresApproval: false,
        code: 'PROJECT_ACCESS_DENIED',
        blockedTools: [],
        approvalTools: [],
        reason: `Agent does not have permission to access project "${input.targetProjectId}".`,
      };
    }
  }

  const blockedTools: string[] = [];
  const approvalTools: string[] = [];
  for (const toolKey of input.requestedMcpTools) {
    const policy = input.mcpToolPolicies[toolKey] ?? 'Ask';
    if (policy === 'Deny') {
      blockedTools.push(toolKey);
    } else if (policy === 'Ask') {
      approvalTools.push(toolKey);
    }
  }

  if (blockedTools.length > 0) {
    return {
      allowed: false,
      requiresApproval: false,
      code: 'MCP_TOOL_DENIED',
      blockedTools,
      approvalTools,
      reason: `Delegation denied because MCP tool policy blocks: ${blockedTools.join(', ')}.`,
    };
  }

  if (input.requireApprovalForDelegation || approvalTools.length > 0) {
    return {
      allowed: true,
      requiresApproval: true,
      code: 'APPROVAL_REQUIRED',
      blockedTools: [],
      approvalTools,
      reason:
        approvalTools.length > 0
          ? `Approval gate required for MCP tools: ${approvalTools.join(', ')}.`
          : 'Approval gate required by Chief Agent delegation policy.',
    };
  }

  return {
    allowed: true,
    requiresApproval: false,
    code: 'ALLOWED',
    blockedTools: [],
    approvalTools: [],
    reason: 'All project and MCP tool permission checks passed.',
  };
}
