import type {
  ActivityEvent,
  AgentDelegation,
  AgentExecutionOutcome,
  AgentExecutionRecord,
  AgentPermissionScope,
  AgentProfile,
  AgentTeam,
  ChiefAgentConfig,
  DelegationStatus,
  FindingStatus,
  MemoryEntry,
  Project,
  ProjectAccessMode,
  ProjectCategory,
  ReportLogEntry,
  SecurityFinding,
  Severity,
  TaskStatus,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowNodeKind,
  WorkspaceState,
} from './types';

function prependActivity(list: ActivityEvent[], item: ActivityEvent): ActivityEvent[] {
  return [item, ...list].slice(0, 40);
}

function prependReport(list: ReportLogEntry[], item: ReportLogEntry): ReportLogEntry[] {
  return [item, ...list].slice(0, 60);
}

function prependExecution(
  list: AgentExecutionRecord[],
  item: AgentExecutionRecord,
): AgentExecutionRecord[] {
  return [item, ...list].slice(0, 80);
}

export interface CreateProjectInput {
  name: string;
  category: ProjectCategory;
  targetPlatform: string;
  description: string;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateProjectInput(input: CreateProjectInput): ValidationResult {
  if (!input.name.trim()) {
    return { valid: false, error: 'Project name is required.' };
  }
  if (input.name.trim().length < 3) {
    return { valid: false, error: 'Project name must be at least 3 characters.' };
  }
  if (!input.targetPlatform.trim()) {
    return { valid: false, error: 'Target platform is required.' };
  }
  return { valid: true };
}

export function addProject(
  state: WorkspaceState,
  input: CreateProjectInput,
  nowIso = new Date().toISOString(),
  id = `proj-${Date.now()}`,
): WorkspaceState {
  const newProject: Project = {
    id,
    name: input.name.trim(),
    category: input.category,
    targetPlatform: input.targetPlatform.trim(),
    status: 'Active',
    description: input.description.trim() || 'No project description provided yet.',
    updatedAt: nowIso,
    tasks: [],
    history: [
      {
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        summary: 'Project created in local workspace.',
        actor: state.settings.operatorName,
      },
    ],
    isDemo: false,
  };

  return {
    ...state,
    projects: [newProject, ...state.projects],
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Created project "${newProject.name}"`,
      module: 'Projects',
      outcome: 'Completed',
    }),
  };
}

export function addProjectTask(
  state: WorkspaceState,
  projectId: string,
  title: string,
  assigneeAgentId: string,
  priority: 'High' | 'Medium' | 'Low',
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const trimmed = title.trim();
  if (!trimmed) return state;

  return {
    ...state,
    projects: state.projects.map((project) => {
      if (project.id !== projectId) return project;
      const taskId = `task-${Date.now()}`;
      return {
        ...project,
        updatedAt: nowIso,
        tasks: [
          ...project.tasks,
          { id: taskId, title: trimmed, status: 'Todo', assigneeAgentId, priority },
        ],
        history: [
          {
            id: `hist-${Date.now()}`,
            timestamp: nowIso,
            summary: `Added task: ${trimmed}`,
            actor: state.settings.operatorName,
          },
          ...project.history,
        ],
      };
    }),
  };
}

export function updateProjectTaskStatus(
  state: WorkspaceState,
  projectId: string,
  taskId: string,
  status: TaskStatus,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  return {
    ...state,
    projects: state.projects.map((project) => {
      if (project.id !== projectId) return project;
      return {
        ...project,
        updatedAt: nowIso,
        tasks: project.tasks.map((task) =>
          task.id === taskId ? { ...task, status } : task,
        ),
      };
    }),
  };
}

export function deleteProject(
  state: WorkspaceState,
  projectId: string,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const target = state.projects.find((p) => p.id === projectId);
  if (!target) return state;
  return {
    ...state,
    projects: state.projects.filter((p) => p.id !== projectId),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Removed project "${target.name}"`,
      module: 'Projects',
      outcome: 'Warning',
    }),
  };
}

export function resolveApproval(
  state: WorkspaceState,
  approvalId: string,
  decision: 'Approved' | 'Rejected',
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const target = state.approvals.find((a) => a.id === approvalId);
  if (!target || target.status !== 'Pending') return state;

  return {
    ...state,
    approvals: state.approvals.map((item) =>
      item.id === approvalId ? { ...item, status: decision } : item,
    ),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `${decision} "${target.title}" (${target.agentName})`,
      module: 'Approvals',
      outcome: decision === 'Approved' ? 'Approved' : 'Rejected',
    }),
    reports: prependReport(state.reports, {
      id: `RPT-${Math.floor(300 + Math.random() * 699)}`,
      timestamp: nowIso,
      module: 'Approvals',
      summary: `${decision} action request: ${target.title}`,
      duration: '0.1s',
      status: decision === 'Approved' ? 'Passed' : 'Warning',
      environment: 'Local workspace',
    }),
  };
}

export type AgentPatch = Partial<
  Pick<
    AgentProfile,
    | 'name'
    | 'role'
    | 'specialty'
    | 'status'
    | 'model'
    | 'permissionScope'
    | 'systemPrompt'
    | 'teamId'
    | 'projectAccessMode'
    | 'allowedProjectIds'
    | 'assignedMcpServerIds'
    | 'assignedMcpTools'
  >
>;

export function updateAgent(
  state: WorkspaceState,
  agentId: string,
  patch: AgentPatch,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const existing = state.agents.find((a) => a.id === agentId);
  if (!existing) return state;

  const updatedAgent: AgentProfile = {
    ...existing,
    ...patch,
    updatedAt: nowIso,
  };

  const nextTeams =
    patch.teamId !== undefined && patch.teamId !== existing.teamId
      ? state.agentTeams.map((team) => {
          const without = team.memberAgentIds.filter((id) => id !== agentId);
          if (team.id === patch.teamId) {
            return { ...team, memberAgentIds: [...without, agentId] };
          }
          const nextLead =
            team.leadAgentId === agentId ? without[0] ?? '' : team.leadAgentId;
          return { ...team, memberAgentIds: without, leadAgentId: nextLead };
        })
      : state.agentTeams;

  const teamName =
    nextTeams.find((t) => t.id === updatedAgent.teamId)?.name ?? 'Unassigned';

  return {
    ...state,
    agents: state.agents.map((agent) =>
      agent.id === agentId ? updatedAgent : agent,
    ),
    agentTeams: nextTeams,
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Updated configuration for agent ${updatedAgent.name}`,
      module: 'Agent Teams',
      outcome: 'Completed',
    }),
    agentExecutions: prependExecution(state.agentExecutions, {
      id: `EXE-${Math.floor(400 + Math.random() * 599)}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      agentId: updatedAgent.id,
      agentName: updatedAgent.name,
      teamName,
      projectName: 'Workspace config',
      model: updatedAgent.model,
      action: `Updated configuration for ${updatedAgent.name}`,
      outcome: 'Config',
      duration: '0.0s',
      adapterLabel: 'Local Workspace Store',
      detail: `Scope: ${updatedAgent.permissionScope} · Status: ${updatedAgent.status} · Model: ${updatedAgent.model}`,
      skillsUsed: state.skills
        .filter((s) => s.assignedAgentIds.includes(updatedAgent.id))
        .map((s) => s.name),
      mcpToolsUsed: updatedAgent.assignedMcpTools ?? [],
    }),
  };
}

export function updateFindingStatus(
  state: WorkspaceState,
  findingId: string,
  status: FindingStatus,
  nowIso = new Date().toISOString(),
  verificationNote?: string,
): WorkspaceState {
  const target = state.findings.find((f) => f.id === findingId);
  if (!target) return state;
  const trimmedNote = verificationNote?.trim();
  return {
    ...state,
    findings: state.findings.map((finding) =>
      finding.id === findingId
        ? {
            ...finding,
            status,
            verificationNote: trimmedNote || finding.verificationNote,
            verifiedAt: status === 'Verified' ? nowIso : finding.verifiedAt,
          }
        : finding,
    ),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Marked ${findingId} as ${status}`,
      module: 'Security Centre',
      outcome: status === 'Verified' ? 'Completed' : 'Info',
    }),
  };
}

export function addSecurityFinding(
  state: WorkspaceState,
  input: Omit<SecurityFinding, 'id' | 'discoveredAt' | 'status'>,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  if (!input.title.trim()) return state;
  const nextNum = state.findings.length + 1;
  const id = `FND-${String(nextNum).padStart(3, '0')}`;
  const created: SecurityFinding = {
    ...input,
    id,
    title: input.title.trim(),
    component: input.component.trim() || 'Unspecified component',
    evidence: input.evidence.trim() || 'No evidence attached yet.',
    remediation: input.remediation.trim() || 'Remediation guidance pending review.',
    status: 'Open',
    dataOrigin: input.dataOrigin ?? 'operator-entered',
    discoveredAt: nowIso,
  };
  return {
    ...state,
    findings: [created, ...state.findings],
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Recorded security finding ${id}: ${created.title}`,
      module: 'Security Centre',
      outcome: created.severity === 'Critical' || created.severity === 'High' ? 'Warning' : 'Info',
    }),
  };
}

export function filterFindings(
  findings: SecurityFinding[],
  severity: Severity | 'All',
  status: FindingStatus | 'All',
  query: string,
): SecurityFinding[] {
  const q = query.trim().toLowerCase();
  return findings.filter((item) => {
    if (severity !== 'All' && item.severity !== severity) return false;
    if (status !== 'All' && item.status !== status) return false;
    if (q) {
      const hay = `${item.id} ${item.title} ${item.component} ${item.evidence}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getTopologicalNodeOrder(workflow: WorkflowDefinition): WorkflowNode[] {
  const nodeMap = new Map<string, WorkflowNode>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const node of workflow.nodes) {
    nodeMap.set(node.id, node);
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }

  for (const edge of workflow.edges) {
    if (nodeMap.has(edge.from) && nodeMap.has(edge.to)) {
      adj.get(edge.from)!.push(edge.to);
      inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const ordered: WorkflowNode[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const node = nodeMap.get(current);
    if (node) ordered.push(node);
    for (const next of adj.get(current) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  // Include any remaining nodes if a cycle exists
  if (ordered.length < workflow.nodes.length) {
    const seen = new Set(ordered.map((n) => n.id));
    for (const node of workflow.nodes) {
      if (!seen.has(node.id)) ordered.push(node);
    }
  }
  return ordered;
}

export function addWorkflowNode(
  state: WorkspaceState,
  workflowId: string,
  label: string,
  kind: WorkflowNodeKind,
  detail: string,
  connectFromId?: string,
): WorkspaceState {
  const trimmed = label.trim();
  if (!trimmed) return state;

  return {
    ...state,
    workflows: state.workflows.map((wf) => {
      if (wf.id !== workflowId) return wf;
      const newId = `node-${Date.now()}`;
      const maxX = wf.nodes.reduce((acc, n) => Math.max(acc, n.x), 40);
      const newNode: WorkflowNode = {
        id: newId,
        label: trimmed,
        kind,
        detail: detail.trim() || `${kind} step added in Automation Studio`,
        x: Math.min(maxX + 220, 1080),
        y: 120 + (wf.nodes.length % 2 === 0 ? 0 : 80),
      };
      const newEdges =
        connectFromId && wf.nodes.some((n) => n.id === connectFromId)
          ? [...wf.edges, { id: `edge-${Date.now()}`, from: connectFromId, to: newId }]
          : wf.edges;
      return {
        ...wf,
        nodes: [...wf.nodes, newNode],
        edges: newEdges,
      };
    }),
  };
}

export function appendReportLog(
  state: WorkspaceState,
  entry: Omit<ReportLogEntry, 'id' | 'timestamp'>,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const nextReport: ReportLogEntry = {
    ...entry,
    id: `RPT-${Math.floor(300 + Math.random() * 699)}`,
    timestamp: nowIso,
  };
  return {
    ...state,
    reports: prependReport(state.reports, nextReport),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: entry.summary,
      module: entry.module,
      outcome: entry.status === 'Failed' ? 'Warning' : 'Completed',
    }),
  };
}

export function addMemoryEntry(
  state: WorkspaceState,
  entry: Omit<MemoryEntry, 'id' | 'updatedAt'>,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  if (!entry.title.trim() || !entry.content.trim()) return state;
  const newMemory: MemoryEntry = {
    ...entry,
    id: `mem-${Date.now()}`,
    title: entry.title.trim(),
    content: entry.content.trim(),
    updatedAt: nowIso,
  };
  return {
    ...state,
    memories: [newMemory, ...state.memories],
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Stored ${newMemory.scope.toLowerCase()} memory "${newMemory.title}"`,
      module: 'Memory Centre',
      outcome: 'Completed',
    }),
  };
}

export interface CreateSpecialistInput {
  name: string;
  role: string;
  specialty: string;
  model: string;
  permissionScope: AgentPermissionScope;
  systemPrompt: string;
  teamId?: string;
  projectAccessMode?: ProjectAccessMode;
  allowedProjectIds?: string[];
}

export function validateSpecialistInput(
  input: CreateSpecialistInput,
  existingAgents: AgentProfile[],
): ValidationResult {
  const name = input.name.trim();
  if (!name) return { valid: false, error: 'Specialist name is required.' };
  if (name.length < 2) return { valid: false, error: 'Specialist name must be at least 2 characters.' };
  if (existingAgents.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    return { valid: false, error: `An agent named "${name}" already exists.` };
  }
  if (!input.role.trim()) return { valid: false, error: 'Role title is required.' };
  if (!input.specialty.trim()) return { valid: false, error: 'Specialty summary is required.' };
  if (!input.systemPrompt.trim()) return { valid: false, error: 'Custom system instruction is required.' };
  return { valid: true };
}

export function createSpecialistAgent(
  state: WorkspaceState,
  input: CreateSpecialistInput,
  nowIso = new Date().toISOString(),
  id = `agent-${Date.now()}`,
): WorkspaceState {
  const name = input.name.trim();
  const projectAccessMode: ProjectAccessMode = input.projectAccessMode ?? 'Restricted';
  const allowedProjectIds =
    projectAccessMode === 'All'
      ? state.projects.map((p) => p.id)
      : input.allowedProjectIds ?? [];

  const newAgent: AgentProfile = {
    id,
    name,
    role: input.role.trim(),
    specialty: input.specialty.trim(),
    status: 'Idle',
    model: input.model,
    permissionScope: input.permissionScope,
    systemPrompt: input.systemPrompt.trim(),
    assignedSkillIds: [],
    teamId: input.teamId || undefined,
    projectAccessMode,
    allowedProjectIds,
    assignedMcpServerIds: [],
    assignedMcpTools: [],
    tasksCompleted: 0,
    lastAction: 'Created in Agent Teams',
    isDemo: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextTeams = input.teamId
    ? state.agentTeams.map((team) =>
        team.id === input.teamId && !team.memberAgentIds.includes(id)
          ? { ...team, memberAgentIds: [...team.memberAgentIds, id] }
          : team,
      )
    : state.agentTeams;

  const teamName = nextTeams.find((t) => t.id === input.teamId)?.name ?? 'Unassigned';

  return {
    ...state,
    agents: [...state.agents, newAgent],
    agentTeams: nextTeams,
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Created specialist agent ${name} (${newAgent.role})`,
      module: 'Agent Teams',
      outcome: 'Completed',
    }),
    agentExecutions: prependExecution(state.agentExecutions, {
      id: `EXE-${Math.floor(400 + Math.random() * 599)}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      agentId: id,
      agentName: name,
      teamName,
      projectName: 'Workspace config',
      model: newAgent.model,
      action: `Registered specialist ${name}`,
      outcome: 'Config',
      duration: '0.0s',
      adapterLabel: 'Local Workspace Store',
      detail: `Access mode: ${projectAccessMode} (${allowedProjectIds.length} projects) · Scope: ${newAgent.permissionScope}`,
      skillsUsed: [],
      mcpToolsUsed: [],
    }),
  };
}

export function deleteSpecialistAgent(
  state: WorkspaceState,
  agentId: string,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const target = state.agents.find((a) => a.id === agentId);
  if (!target) return state;

  return {
    ...state,
    agents: state.agents.filter((a) => a.id !== agentId),
    agentTeams: state.agentTeams.map((team) => {
      const members = team.memberAgentIds.filter((id) => id !== agentId);
      return {
        ...team,
        memberAgentIds: members,
        leadAgentId: team.leadAgentId === agentId ? members[0] ?? '' : team.leadAgentId,
      };
    }),
    skills: state.skills.map((skill) => ({
      ...skill,
      assignedAgentIds: skill.assignedAgentIds.filter((id) => id !== agentId),
    })),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Removed specialist agent ${target.name}`,
      module: 'Agent Teams',
      outcome: 'Warning',
    }),
  };
}

export function updateChiefAgent(
  state: WorkspaceState,
  patch: Partial<
    Pick<
      ChiefAgentConfig,
      | 'status'
      | 'model'
      | 'routingMode'
      | 'requireApprovalForDelegation'
      | 'enforceProjectPermissions'
      | 'maxConcurrentDelegations'
      | 'systemPrompt'
    >
  >,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const nextChief: ChiefAgentConfig = {
    ...state.chiefAgent,
    ...patch,
    updatedAt: nowIso,
  };
  return {
    ...state,
    chiefAgent: nextChief,
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Updated Chief Agent policy (${nextChief.model}, ${nextChief.routingMode})`,
      module: 'Agent Teams',
      outcome: 'Completed',
    }),
  };
}

export function toggleAgentSkillSynced(
  state: WorkspaceState,
  skillId: string,
  agentId: string,
): WorkspaceState {
  const skill = state.skills.find((s) => s.id === skillId);
  if (!skill) return state;
  const currentlyAssigned = skill.assignedAgentIds.includes(agentId);

  return {
    ...state,
    skills: state.skills.map((s) =>
      s.id !== skillId
        ? s
        : {
            ...s,
            assignedAgentIds: currentlyAssigned
              ? s.assignedAgentIds.filter((id) => id !== agentId)
              : [...s.assignedAgentIds, agentId],
          },
    ),
    agents: state.agents.map((a) => {
      if (a.id !== agentId) return a;
      const list = a.assignedSkillIds ?? [];
      return {
        ...a,
        assignedSkillIds: currentlyAssigned
          ? list.filter((id) => id !== skillId)
          : [...new Set([...list, skillId])],
      };
    }),
  };
}

export function toggleAgentProjectPermission(
  state: WorkspaceState,
  agentId: string,
  projectId: string,
): WorkspaceState {
  return {
    ...state,
    agents: state.agents.map((agent) => {
      if (agent.id !== agentId) return agent;
      const current = agent.allowedProjectIds ?? [];
      const exists = current.includes(projectId);
      return {
        ...agent,
        projectAccessMode: 'Restricted',
        allowedProjectIds: exists
          ? current.filter((id) => id !== projectId)
          : [...current, projectId],
      };
    }),
  };
}

export function toggleAgentMcpToolAssignment(
  state: WorkspaceState,
  agentId: string,
  serverId: string,
  toolName: string,
): WorkspaceState {
  const toolKey = `${serverId}:${toolName}`;
  return {
    ...state,
    agents: state.agents.map((agent) => {
      if (agent.id !== agentId) return agent;
      const currentTools = agent.assignedMcpTools ?? [];
      const exists = currentTools.includes(toolKey);
      const nextTools = exists
        ? currentTools.filter((k) => k !== toolKey)
        : [...currentTools, toolKey];
      const nextServers = [...new Set(nextTools.map((k) => k.split(':')[0]))];
      return {
        ...agent,
        assignedMcpTools: nextTools,
        assignedMcpServerIds: nextServers,
      };
    }),
  };
}

export function canAgentAccessProject(
  agent: AgentProfile,
  projectId: string,
  enforceProjectPermissions: boolean,
): boolean {
  if (!enforceProjectPermissions) return true;
  if (agent.projectAccessMode === 'All') return true;
  return (agent.allowedProjectIds ?? []).includes(projectId);
}

export interface CreateTeamInput {
  name: string;
  description: string;
  leadAgentId: string;
  memberAgentIds: string[];
  defaultScope: AgentPermissionScope;
  allowedProjectIds: string[];
}

export function validateTeamInput(
  input: CreateTeamInput,
  existingTeams: AgentTeam[],
  excludeTeamId?: string,
): ValidationResult {
  const name = input.name.trim();
  if (!name) return { valid: false, error: 'Team name is required.' };
  if (name.length < 2) return { valid: false, error: 'Team name must be at least 2 characters.' };
  if (
    existingTeams.some(
      (t) => t.id !== excludeTeamId && t.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    return { valid: false, error: `A team named "${name}" already exists.` };
  }
  return { valid: true };
}

export function createAgentTeam(
  state: WorkspaceState,
  input: CreateTeamInput,
  nowIso = new Date().toISOString(),
  id = `team-${Date.now()}`,
): WorkspaceState {
  const members = input.leadAgentId
    ? [...new Set([input.leadAgentId, ...input.memberAgentIds])]
    : [...new Set(input.memberAgentIds)];

  const newTeam: AgentTeam = {
    id,
    name: input.name.trim(),
    description: input.description.trim() || 'Specialist squad configured in Agent Teams.',
    leadAgentId: input.leadAgentId || members[0] || '',
    memberAgentIds: members,
    defaultScope: input.defaultScope,
    allowedProjectIds: [...input.allowedProjectIds],
    createdAt: nowIso,
    isDemo: false,
  };

  return {
    ...state,
    agentTeams: [...state.agentTeams, newTeam],
    agents: state.agents.map((agent) =>
      members.includes(agent.id) ? { ...agent, teamId: id } : agent,
    ),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Created team "${newTeam.name}" (${members.length} members)`,
      module: 'Agent Teams',
      outcome: 'Completed',
    }),
  };
}

export function updateAgentTeam(
  state: WorkspaceState,
  teamId: string,
  patch: Partial<Omit<AgentTeam, 'id' | 'createdAt'>>,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const target = state.agentTeams.find((t) => t.id === teamId);
  if (!target) return state;

  const nextMembers = patch.memberAgentIds ?? target.memberAgentIds;
  const nextLead =
    patch.leadAgentId !== undefined
      ? patch.leadAgentId
      : target.leadAgentId && nextMembers.includes(target.leadAgentId)
        ? target.leadAgentId
        : nextMembers[0] ?? '';

  const updatedTeam: AgentTeam = {
    ...target,
    ...patch,
    memberAgentIds: nextMembers,
    leadAgentId: nextLead,
  };

  return {
    ...state,
    agentTeams: state.agentTeams.map((t) => (t.id === teamId ? updatedTeam : t)),
    agents: state.agents.map((agent) => {
      if (nextMembers.includes(agent.id)) {
        return { ...agent, teamId };
      }
      if (agent.teamId === teamId && !nextMembers.includes(agent.id)) {
        return { ...agent, teamId: undefined };
      }
      return agent;
    }),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Updated team "${updatedTeam.name}"`,
      module: 'Agent Teams',
      outcome: 'Completed',
    }),
  };
}

export function deleteAgentTeam(
  state: WorkspaceState,
  teamId: string,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const target = state.agentTeams.find((t) => t.id === teamId);
  if (!target) return state;

  return {
    ...state,
    agentTeams: state.agentTeams.filter((t) => t.id !== teamId),
    agents: state.agents.map((agent) =>
      agent.teamId === teamId ? { ...agent, teamId: undefined } : agent,
    ),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Deleted team "${target.name}"`,
      module: 'Agent Teams',
      outcome: 'Warning',
    }),
  };
}

export interface CreateDelegationInput {
  id: string;
  title: string;
  objective: string;
  requestedBy: string;
  targetAgentId: string;
  projectId: string;
  priority: 'High' | 'Medium' | 'Low';
  status: DelegationStatus;
  adapterLabel: string;
  rationale: string;
  traceSteps: string[];
  linkToProjectTask?: boolean;
  note?: string;
}

export function createDelegationRecord(
  state: WorkspaceState,
  input: CreateDelegationInput,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const agent = state.agents.find((a) => a.id === input.targetAgentId);
  const project = state.projects.find((p) => p.id === input.projectId);
  if (!agent || !project) return state;

  const teamName = state.agentTeams.find((t) => t.id === agent.teamId)?.name ?? 'Unassigned';
  const skillsSnapshot = state.skills
    .filter((s) => s.assignedAgentIds.includes(agent.id))
    .map((s) => s.name);
  const mcpToolsSnapshot = [...(agent.assignedMcpTools ?? [])];

  const linkedTaskId = input.linkToProjectTask ? `task-${Date.now()}` : undefined;

  const delegation: AgentDelegation = {
    id: input.id,
    title: input.title.trim(),
    objective: input.objective.trim(),
    requestedBy: input.requestedBy,
    targetAgentId: agent.id,
    teamId: agent.teamId,
    projectId: project.id,
    linkedTaskId,
    priority: input.priority,
    status: input.status,
    executionMode: 'demo-simulated',
    adapterLabel: input.adapterLabel,
    modelAssigned: agent.model,
    rationale: input.rationale,
    traceSteps: input.traceSteps,
    skillsSnapshot,
    mcpToolsSnapshot,
    note: input.note,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextProjects = linkedTaskId
    ? state.projects.map((p) =>
        p.id !== project.id
          ? p
          : {
              ...p,
              updatedAt: nowIso,
              tasks: [
                ...p.tasks,
                {
                  id: linkedTaskId,
                  title: `[${input.id}] ${delegation.title}`,
                  status: 'Todo' as const,
                  assigneeAgentId: agent.id,
                  priority: input.priority,
                },
              ],
              history: [
                {
                  id: `hist-${Date.now()}`,
                  timestamp: nowIso,
                  summary: `Delegated to ${agent.name} via ${input.requestedBy}: ${delegation.title}`,
                  actor: input.requestedBy,
                },
                ...p.history,
              ],
            },
      )
    : state.projects;

  const execOutcome: AgentExecutionOutcome =
    input.status === 'Blocked'
      ? 'Blocked'
      : input.status === 'Queued'
        ? 'Queued'
        : input.status === 'Completed'
          ? 'Completed'
          : input.status === 'Cancelled'
            ? 'Cancelled'
            : 'Simulated';

  return {
    ...state,
    projects: nextProjects,
    delegations: [delegation, ...state.delegations],
    agents: state.agents.map((a) =>
      a.id === agent.id
        ? { ...a, lastAction: `${input.status}: ${delegation.title}`, updatedAt: nowIso }
        : a,
    ),
    agentExecutions: prependExecution(state.agentExecutions, {
      id: `EXE-${Math.floor(400 + Math.random() * 599)}`,
      delegationId: delegation.id,
      timestamp: nowIso,
      actor: input.requestedBy,
      agentId: agent.id,
      agentName: agent.name,
      teamName,
      projectName: project.name,
      model: agent.model,
      action: `${input.status} delegation: ${delegation.title}`,
      outcome: execOutcome,
      duration: '0.1s',
      adapterLabel: input.adapterLabel,
      detail: input.traceSteps.join(' '),
      skillsUsed: skillsSnapshot,
      mcpToolsUsed: mcpToolsSnapshot,
    }),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: input.requestedBy,
      action: `Delegated "${delegation.title}" to ${agent.name} (${input.status})`,
      module: 'Agent Teams',
      outcome: input.status === 'Blocked' ? 'Warning' : 'Info',
    }),
  };
}

export function transitionDelegationStatus(
  state: WorkspaceState,
  delegationId: string,
  nextStatus: DelegationStatus,
  note?: string,
  nowIso = new Date().toISOString(),
): WorkspaceState {
  const existing = state.delegations.find((d) => d.id === delegationId);
  if (!existing || existing.status === nextStatus) return state;

  const agent = state.agents.find((a) => a.id === existing.targetAgentId);
  const project = state.projects.find((p) => p.id === existing.projectId);
  const teamName = state.agentTeams.find((t) => t.id === existing.teamId)?.name ?? 'Unassigned';

  const traceEntry = note
    ? `[${nextStatus}] ${note}`
    : `[${nextStatus}] Status updated by ${state.settings.operatorName}.`;

  const updatedDelegation: AgentDelegation = {
    ...existing,
    status: nextStatus,
    note: note ?? existing.note,
    traceSteps: [...existing.traceSteps, traceEntry],
    updatedAt: nowIso,
  };

  const becameCompleted = nextStatus === 'Completed' && existing.status !== 'Completed';

  return {
    ...state,
    delegations: state.delegations.map((d) =>
      d.id === delegationId ? updatedDelegation : d,
    ),
    agents: state.agents.map((a) =>
      a.id !== existing.targetAgentId
        ? a
        : {
            ...a,
            tasksCompleted: becameCompleted ? a.tasksCompleted + 1 : a.tasksCompleted,
            lastAction: `${nextStatus}: ${existing.title}`,
            updatedAt: nowIso,
          },
    ),
    projects: existing.linkedTaskId
      ? state.projects.map((p) =>
          p.id !== existing.projectId
            ? p
            : {
                ...p,
                updatedAt: nowIso,
                tasks: p.tasks.map((task) =>
                  task.id === existing.linkedTaskId
                    ? {
                        ...task,
                        status:
                          nextStatus === 'Completed'
                            ? 'Done'
                            : nextStatus === 'Simulated' || nextStatus === 'Queued'
                              ? 'In Progress'
                              : task.status,
                      }
                    : task,
                ),
              },
        )
      : state.projects,
    agentExecutions: prependExecution(state.agentExecutions, {
      id: `EXE-${Math.floor(400 + Math.random() * 599)}`,
      delegationId: existing.id,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      agentId: existing.targetAgentId,
      agentName: agent?.name ?? 'Removed agent',
      teamName,
      projectName: project?.name ?? 'Unknown project',
      model: existing.modelAssigned,
      action: `Delegation marked ${nextStatus}: ${existing.title}`,
      outcome: nextStatus,
      duration: '0.0s',
      adapterLabel: existing.adapterLabel,
      detail: note || `Transitioned ${existing.id} from ${existing.status} to ${nextStatus}.`,
      skillsUsed: existing.skillsSnapshot,
      mcpToolsUsed: existing.mcpToolsSnapshot,
    }),
    activities: prependActivity(state.activities, {
      id: `act-${Date.now()}`,
      timestamp: nowIso,
      actor: state.settings.operatorName,
      action: `Marked delegation ${existing.id} as ${nextStatus}`,
      module: 'Agent Teams',
      outcome:
        nextStatus === 'Completed'
          ? 'Completed'
          : nextStatus === 'Blocked' || nextStatus === 'Cancelled'
            ? 'Warning'
            : 'Info',
    }),
  };
}

export function filterAgentExecutions(
  records: AgentExecutionRecord[],
  agentFilter: string,
  outcomeFilter: AgentExecutionOutcome | 'All',
  query: string,
): AgentExecutionRecord[] {
  const q = query.trim().toLowerCase();
  return records.filter((rec) => {
    if (agentFilter !== 'All' && rec.agentId !== agentFilter) return false;
    if (outcomeFilter !== 'All' && rec.outcome !== outcomeFilter) return false;
    if (q) {
      const hay = `${rec.id} ${rec.action} ${rec.agentName} ${rec.teamName} ${rec.projectName} ${rec.detail}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeAgentMetrics(state: WorkspaceState) {
  return {
    totalSpecialists: state.agents.length,
    activeSpecialists: state.agents.filter((a) => a.status === 'Active').length,
    disabledSpecialists: state.agents.filter((a) => a.status === 'Disabled').length,
    totalTeams: state.agentTeams.length,
    totalDelegations: state.delegations.length,
    openDelegations: state.delegations.filter(
      (d) => d.status === 'Queued' || d.status === 'Simulated' || d.status === 'Blocked',
    ).length,
    simulatedRuns: state.agentExecutions.filter((e) => e.outcome === 'Simulated').length,
    totalExecutions: state.agentExecutions.length,
  };
}

export function computeDashboardCounts(state: WorkspaceState) {
  return {
    activeProjects: state.projects.filter((p) => p.status === 'Active').length,
    totalProjects: state.projects.length,
    runningAgents: state.agents.filter((a) => a.status === 'Active').length,
    totalAgents: state.agents.length,
    pendingApprovals: state.approvals.filter((a) => a.status === 'Pending').length,
    openFindings: state.findings.filter((f) => f.status === 'Open').length,
    criticalOrHighOpen: state.findings.filter(
      (f) => f.status === 'Open' && (f.severity === 'Critical' || f.severity === 'High'),
    ).length,
  };
}
