/**
 * Phantom Tool Types — shared type definitions for the Nemotron tool-calling
 * engine. These types are used by the tool registry, executor, permission
 * engine, and frontend contracts.
 */

export type JsonSchema = Record<string, unknown>;

/**
 * Result of validating tool arguments against a schema.
 */
export interface ToolValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Result of evaluating a tool invocation through the permission engine.
 */
export interface ToolPermissionDecision {
  allowed: boolean;
  requiresApproval: boolean;
  code: 'ALLOWED' | 'APPROVAL_REQUIRED' | 'PERMISSION_DENIED' | 'TOOL_UNKNOWN';
  reason: string;
}

/**
 * Result of executing a tool.
 */
export interface ToolExecutionResult {
  toolName: string;
  arguments: Record<string, unknown>;
  success: boolean;
  output: Record<string, unknown>;
  error?: string;
  latencyMs: number;
  timestamp: string;
  correlationId: string;
}

/**
 * Request to execute a tool through the tool-calling engine.
 */
export interface ToolExecutionRequest {
  toolName: string;
  arguments: Record<string, unknown>;
  projectId: string;
  deviceSerial?: string;
  operatorId: string;
  correlationId?: string;
}

/**
 * Approval request for a tool that requires operator consent.
 */
export interface ToolApprovalRequest {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
  projectId: string;
  deviceSerial?: string;
  operatorId: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

/**
 * Evidence record stored in project memory after tool execution.
 */
export interface ToolExecutionEvidence {
  id: string;
  projectId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  result: ToolExecutionResult;
  correlationId: string;
  storedAt: string;
}

/**
 * NVIDIA-compatible tool call from the model response.
 */
export interface NvidiaToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

/**
 * NVIDIA-compatible tool call result to send back to the model.
 */
export interface NvidiaToolMessage {
  role: 'tool';
  tool_call_id: string;
  content: string;
}
