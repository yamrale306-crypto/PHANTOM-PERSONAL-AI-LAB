import type {
  AndroidDeviceRecord,
  ApkArtifactRecord,
  DeviceLogEntry,
  SecurityScopeRule,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from './types';

export interface ApkComparisonResult {
  versionChanged: boolean;
  sizeDeltaBytes: number;
  addedPermissions: string[];
  removedPermissions: string[];
  newlyExportedActivities: string[];
  restrictedActivities: string[];
  flagChanges: Array<{ flag: string; base: boolean; target: boolean }>;
  sdkChanges: Array<{ field: string; base: number; target: number }>;
}

export function compareApkArtifacts(
  base: ApkArtifactRecord,
  target: ApkArtifactRecord,
): ApkComparisonResult {
  const basePerms = new Set(base.permissions.map((p) => p.name));
  const targetPerms = new Set(target.permissions.map((p) => p.name));

  const addedPermissions = [...targetPerms].filter((p) => !basePerms.has(p));
  const removedPermissions = [...basePerms].filter((p) => !targetPerms.has(p));

  const baseExports = new Set(
    base.activities.filter((a) => a.exported).map((a) => a.name),
  );
  const targetExports = new Set(
    target.activities.filter((a) => a.exported).map((a) => a.name),
  );

  const newlyExportedActivities = [...targetExports].filter((a) => !baseExports.has(a));
  const restrictedActivities = [...baseExports].filter((a) => !targetExports.has(a));

  const flagChanges: Array<{ flag: string; base: boolean; target: boolean }> = [];
  if (base.debuggable !== target.debuggable) {
    flagChanges.push({ flag: 'android:debuggable', base: base.debuggable, target: target.debuggable });
  }
  if (base.allowBackup !== target.allowBackup) {
    flagChanges.push({ flag: 'android:allowBackup', base: base.allowBackup, target: target.allowBackup });
  }
  if (base.usesCleartextTraffic !== target.usesCleartextTraffic) {
    flagChanges.push({
      flag: 'android:usesCleartextTraffic',
      base: base.usesCleartextTraffic,
      target: target.usesCleartextTraffic,
    });
  }

  const sdkChanges: Array<{ field: string; base: number; target: number }> = [];
  if (base.minSdk !== target.minSdk) {
    sdkChanges.push({ field: 'minSdkVersion', base: base.minSdk, target: target.minSdk });
  }
  if (base.targetSdk !== target.targetSdk) {
    sdkChanges.push({ field: 'targetSdkVersion', base: base.targetSdk, target: target.targetSdk });
  }

  return {
    versionChanged:
      base.versionName !== target.versionName || base.versionCode !== target.versionCode,
    sizeDeltaBytes: target.sizeBytes - base.sizeBytes,
    addedPermissions,
    removedPermissions,
    newlyExportedActivities,
    restrictedActivities,
    flagChanges,
    sdkChanges,
  };
}

/**
 * Deterministic, eval-free condition evaluator for Automation Studio dry-runs.
 * Supports:
 *   key == value
 *   key != value
 *   key > number
 *   key < number
 *   key contains substring
 *   truthy variable lookup
 */
export function evaluateConditionExpression(
  expr: string | undefined,
  variables: Record<string, string>,
): { result: boolean; explanation: string } {
  const raw = (expr ?? '').trim();
  if (!raw) {
    return { result: true, explanation: 'No expression specified; defaulting to true.' };
  }

  const cleanVal = (s: string) => s.trim().replace(/^['"]|['"]$/g, '');

  const eqMatch = raw.match(/^([a-zA-Z0-9_.-]+)\s*==\s*(.+)$/);
  if (eqMatch) {
    const [, key, rhs] = eqMatch;
    const lhs = variables[key] ?? '';
    const expected = cleanVal(rhs);
    const result = lhs.toLowerCase() === expected.toLowerCase();
    return { result, explanation: `${key} ("${lhs}") == "${expected}" -> ${result}` };
  }

  const neqMatch = raw.match(/^([a-zA-Z0-9_.-]+)\s*!=\s*(.+)$/);
  if (neqMatch) {
    const [, key, rhs] = neqMatch;
    const lhs = variables[key] ?? '';
    const expected = cleanVal(rhs);
    const result = lhs.toLowerCase() !== expected.toLowerCase();
    return { result, explanation: `${key} ("${lhs}") != "${expected}" -> ${result}` };
  }

  const gtMatch = raw.match(/^([a-zA-Z0-9_.-]+)\s*>\s*(-?\d+(?:\.\d+)?)$/);
  if (gtMatch) {
    const [, key, rhs] = gtMatch;
    const num = Number(variables[key] ?? NaN);
    const target = Number(rhs);
    const result = Number.isFinite(num) && num > target;
    return { result, explanation: `${key} (${variables[key] ?? 'unset'}) > ${target} -> ${result}` };
  }

  const ltMatch = raw.match(/^([a-zA-Z0-9_.-]+)\s*<\s*(-?\d+(?:\.\d+)?)$/);
  if (ltMatch) {
    const [, key, rhs] = ltMatch;
    const num = Number(variables[key] ?? NaN);
    const target = Number(rhs);
    const result = Number.isFinite(num) && num < target;
    return { result, explanation: `${key} (${variables[key] ?? 'unset'}) < ${target} -> ${result}` };
  }

  const containsMatch = raw.match(/^([a-zA-Z0-9_.-]+)\s+contains\s+(.+)$/i);
  if (containsMatch) {
    const [, key, rhs] = containsMatch;
    const lhs = (variables[key] ?? '').toLowerCase();
    const sub = cleanVal(rhs).toLowerCase();
    const result = lhs.includes(sub);
    return { result, explanation: `${key} contains "${sub}" -> ${result}` };
  }

  const val = (variables[raw] ?? '').trim().toLowerCase();
  const result = val !== '' && val !== 'false' && val !== '0' && val !== 'no';
  return { result, explanation: `Truthy check on ${raw} ("${variables[raw] ?? ''}") -> ${result}` };
}

export interface WorkflowPlannedStep {
  stepNumber: number;
  nodeId: string;
  nodeLabel: string;
  kind: WorkflowNode['kind'];
  branchTaken?: 'true' | 'false' | 'loop-body';
  iteration?: number;
  totalIterations?: number;
  detail: string;
}

/**
 * Expands a workflow definition into a deterministic dry-run step plan
 * honoring Condition branch evaluation and bounded Loop iterations (max 10).
 */
export function buildWorkflowExecutionPlan(
  workflow: WorkflowDefinition,
  runtimeVariables?: Record<string, string>,
): WorkflowPlannedStep[] {
  const vars = { ...(workflow.variables ?? {}), ...(runtimeVariables ?? {}) };
  const nodeMap = new Map<string, WorkflowNode>();
  for (const n of workflow.nodes) nodeMap.set(n.id, n);

  const outEdges = new Map<string, WorkflowEdge[]>();
  const inDegree = new Map<string, number>();
  for (const n of workflow.nodes) {
    outEdges.set(n.id, []);
    inDegree.set(n.id, 0);
  }
  for (const e of workflow.edges) {
    if (nodeMap.has(e.from) && nodeMap.has(e.to)) {
      outEdges.get(e.from)!.push(e);
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }
  }

  const starts = workflow.nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);
  const steps: WorkflowPlannedStep[] = [];
  const visitedOnce = new Set<string>();
  const MAX_STEPS = 48;

  const visit = (node: WorkflowNode, depth: number, iteration?: number, totalIterations?: number) => {
    if (steps.length >= MAX_STEPS || depth > 16) return;
    if (iteration === undefined && visitedOnce.has(node.id)) return;
    if (iteration === undefined) visitedOnce.add(node.id);

    if (node.outputVar && node.outputValue !== undefined) {
      vars[node.outputVar] = node.outputValue;
    }

    if (node.kind === 'Condition') {
      const check = evaluateConditionExpression(node.conditionExpr, vars);
      steps.push({
        stepNumber: steps.length + 1,
        nodeId: node.id,
        nodeLabel: node.label,
        kind: node.kind,
        branchTaken: check.result ? 'true' : 'false',
        iteration,
        totalIterations,
        detail: `Condition evaluated: ${check.explanation}`,
      });
      const edges = outEdges.get(node.id) ?? [];
      const matching = edges.filter((e) =>
        e.branch === 'always' || !e.branch
          ? true
          : e.branch === (check.result ? 'true' : 'false'),
      );
      for (const edge of matching) {
        const next = nodeMap.get(edge.to);
        if (next) visit(next, depth + 1, iteration, totalIterations);
      }
      return;
    }

    if (node.kind === 'Loop') {
      const count = Math.max(1, Math.min(10, Math.round(node.loopCount ?? 2)));
      steps.push({
        stepNumber: steps.length + 1,
        nodeId: node.id,
        nodeLabel: node.label,
        kind: node.kind,
        detail: `Loop scheduled for ${count} dry-run iteration${count === 1 ? '' : 's'} (max cap 10).`,
      });
      const edges = outEdges.get(node.id) ?? [];
      const bodyEdges = edges.filter((e) => e.branch === 'loop-body');
      const exitEdges = edges.filter((e) => e.branch !== 'loop-body');
      for (let i = 1; i <= count; i += 1) {
        vars.loop_index = String(i);
        for (const edge of bodyEdges) {
          const next = nodeMap.get(edge.to);
          if (next) visit(next, depth + 1, i, count);
        }
      }
      for (const edge of exitEdges) {
        const next = nodeMap.get(edge.to);
        if (next) visit(next, depth + 1);
      }
      return;
    }

    steps.push({
      stepNumber: steps.length + 1,
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      iteration,
      totalIterations,
      detail: iteration
        ? `[Iteration ${iteration}/${totalIterations}] ${node.detail} (simulated)`
        : `${node.detail} (simulated)`,
    });

    for (const edge of outEdges.get(node.id) ?? []) {
      const next = nodeMap.get(edge.to);
      if (next) visit(next, depth + 1, iteration, totalIterations);
    }
  };

  for (const root of starts) {
    visit(root, 0);
  }
  // Ensure truly isolated nodes (no incoming/outgoing edges) are visibly inspected
  for (const node of workflow.nodes) {
    const isolated = (inDegree.get(node.id) ?? 0) === 0 && (outEdges.get(node.id)?.length ?? 0) === 0;
    if (isolated && !visitedOnce.has(node.id) && !steps.some((s) => s.nodeId === node.id)) {
      steps.push({
        stepNumber: steps.length + 1,
        nodeId: node.id,
        nodeLabel: node.label,
        kind: node.kind,
        detail: `Unconnected node: ${node.detail} (simulated)`,
      });
    }
  }
  return steps;
}

export function moveWorkflowNodePosition(
  workflow: WorkflowDefinition,
  nodeId: string,
  x: number,
  y: number,
): WorkflowDefinition {
  const clampedX = Math.max(16, Math.min(1400, Math.round(x)));
  const clampedY = Math.max(16, Math.min(540, Math.round(y)));
  return {
    ...workflow,
    nodes: workflow.nodes.map((n) =>
      n.id === nodeId ? { ...n, x: clampedX, y: clampedY } : n,
    ),
  };
}

export function addWorkflowEdgeUnique(
  workflow: WorkflowDefinition,
  from: string,
  to: string,
  branch: WorkflowEdge['branch'] = 'always',
  label?: string,
): WorkflowDefinition {
  if (!from || !to || from === to) return workflow;
  if (!workflow.nodes.some((n) => n.id === from)) return workflow;
  if (!workflow.nodes.some((n) => n.id === to)) return workflow;
  const dup = workflow.edges.some(
    (e) => e.from === from && e.to === to && (e.branch ?? 'always') === branch,
  );
  if (dup) return workflow;

  const newEdge: WorkflowEdge = {
    id: `edge-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    from,
    to,
    branch,
    label: label || (branch !== 'always' ? branch : undefined),
  };
  return {
    ...workflow,
    edges: [...workflow.edges, newEdge],
  };
}

export function removeWorkflowEdge(
  workflow: WorkflowDefinition,
  edgeId: string,
): WorkflowDefinition {
  return {
    ...workflow,
    edges: workflow.edges.filter((e) => e.id !== edgeId),
  };
}

export interface ScopeGateEvaluation {
  allowed: boolean;
  requiresApproval: boolean;
  matchedRuleId?: string;
  reason: string;
}

/**
 * Enforces authorized target scopes and mandatory approval gates for intrusive
 * security operations (e.g., Frida dynamic hooks, active probing, shell runs).
 */
export function evaluateIntrusiveScopePolicy(
  scopes: SecurityScopeRule[],
  target: string,
  intrusive: boolean,
): ScopeGateEvaluation {
  const trimmed = target.trim().toLowerCase();
  if (!trimmed) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: 'Target identifier is required before evaluating scope policy.',
    };
  }

  const matched = scopes.find((rule) => {
    const pattern = rule.targetPattern.trim().toLowerCase();
    if (!pattern) return false;
    if (pattern.endsWith('*')) {
      return trimmed.startsWith(pattern.slice(0, -1));
    }
    return trimmed === pattern || trimmed.includes(pattern);
  });

  if (!matched) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: `Target "${target.trim()}" is not listed in Authorized Scopes. Add and authorise a scope rule first.`,
    };
  }

  if (!matched.authorized) {
    return {
      allowed: false,
      requiresApproval: true,
      matchedRuleId: matched.id,
      reason: `Scope rule "${matched.targetPattern}" is currently marked Unauthorised.`,
    };
  }

  if (intrusive && !matched.allowsIntrusive) {
    return {
      allowed: false,
      requiresApproval: true,
      matchedRuleId: matched.id,
      reason: `Scope rule "${matched.targetPattern}" permits passive checks only; intrusive operations are blocked.`,
    };
  }

  if (intrusive) {
    return {
      allowed: true,
      requiresApproval: true,
      matchedRuleId: matched.id,
      reason: `Authorised scope "${matched.targetPattern}" matched. Intrusive mode requires an operator approval gate before execution.`,
    };
  }

  return {
    allowed: true,
    requiresApproval: false,
    matchedRuleId: matched.id,
    reason: `Authorised scope "${matched.targetPattern}" matched for passive review.`,
  };
}

export function filterDeviceLogs(
  logs: DeviceLogEntry[],
  deviceId: string | 'All',
  level: DeviceLogEntry['level'] | 'All',
  query: string,
): DeviceLogEntry[] {
  const q = query.trim().toLowerCase();
  return logs.filter((entry) => {
    if (deviceId !== 'All' && entry.deviceId !== deviceId) return false;
    if (level !== 'All' && entry.level !== level) return false;
    if (q) {
      const hay = `${entry.tag} ${entry.message} ${entry.timestamp}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function validateDeviceInput(
  input: Pick<AndroidDeviceRecord, 'label' | 'model' | 'endpoint'>,
): { valid: boolean; error?: string } {
  if (!input.label.trim()) return { valid: false, error: 'Device profile label is required.' };
  if (!input.model.trim()) return { valid: false, error: 'Model name is required.' };
  if (!input.endpoint.trim()) return { valid: false, error: 'USB serial or Wi-Fi host:port is required.' };
  return { valid: true };
}
