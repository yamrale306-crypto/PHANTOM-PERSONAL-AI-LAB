import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createInitialWorkspaceState } from './seedData';
import {
  addMemoryEntry,
  addProject,
  addProjectTask,
  addSecurityFinding,
  addWorkflowNode,
  appendReportLog,
  createAgentTeam,
  createDelegationRecord,
  createSpecialistAgent,
  deleteAgentTeam,
  deleteProject,
  deleteSpecialistAgent,
  resolveApproval,
  toggleAgentMcpToolAssignment,
  toggleAgentProjectPermission,
  toggleAgentSkillSynced,
  transitionDelegationStatus,
  updateAgent,
  updateAgentTeam,
  updateChiefAgent,
  updateFindingStatus,
  updateProjectTaskStatus,
} from './storeLogic';
import type {
  AgentPatch,
  CreateDelegationInput,
  CreateProjectInput,
  CreateSpecialistInput,
  CreateTeamInput,
} from './storeLogic';
import type {
  AgentTeam,
  AndroidDeviceRecord,
  ApkAnalysisRun,
  ApkArtifactRecord,
  ChatMessage,
  ChiefAgentConfig,
  DelegationStatus,
  DeviceLogEntry,
  FindingStatus,
  MemoryEntry,
  NavId,
  ReportLogEntry,
  SecurityAssessmentRecord,
  SecurityFinding,
  SecurityScopeRule,
  TaskStatus,
  WorkflowDefinition,
  WorkflowNodeKind,
  WorkspaceSettings,
  WorkspaceState,
} from './types';
import { browserPhantomRuntime, getPhantomRuntime } from '../services/runtime';
import type {
  AgentOrchestratorAdapter,
  CloudAiStatusResponse,
  PhantomRuntime,
} from '../services/contracts';
import type {
  AdbDiscoveryResult,
  HostCapabilities,
  HostStatus,
} from '../services/nativeBridge';

const STORAGE_KEY = 'phantom_workspace_v1';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning';
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  activeNav: NavId;
  setActiveNav: (nav: NavId) => void;
  selectedProjectId: string | null;
  setSelectedProjectId: (id: string | null) => void;
  cloudStatus: CloudAiStatusResponse | null;
  cloudStatusLoading: boolean;
  cloudStatusError: string | null;
  refreshCloudStatus: () => Promise<void>;
  orchestrator: AgentOrchestratorAdapter;
  phantomRuntime: PhantomRuntime | null;
  hostStatus: HostStatus | null;
  hostCapabilities: HostCapabilities | null;
  adbDiscovery: AdbDiscoveryResult | null;
  nativeStatusLoading: boolean;
  nativeStatusError: string | null;
  refreshNativeStatus: () => Promise<void>;
  toast: ToastMessage | null;
  notify: (text: string, tone?: 'success' | 'info' | 'warning') => void;
  dismissToast: () => void;

  // State mutators
  createProject: (input: CreateProjectInput) => void;
  removeProject: (projectId: string) => void;
  createProjectTask: (projectId: string, title: string, assigneeAgentId: string, priority: 'High' | 'Medium' | 'Low') => void;
  setTaskStatus: (projectId: string, taskId: string, status: TaskStatus) => void;
  decideApproval: (approvalId: string, decision: 'Approved' | 'Rejected') => void;
  patchAgent: (agentId: string, patch: AgentPatch) => void;
  createSpecialist: (input: CreateSpecialistInput) => string;
  removeSpecialist: (agentId: string) => void;
  patchChiefAgent: (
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
  ) => void;
  toggleAgentProjectAccess: (agentId: string, projectId: string) => void;
  toggleAgentMcpTool: (agentId: string, serverId: string, toolName: string) => void;
  createTeam: (input: CreateTeamInput) => string;
  patchTeam: (teamId: string, patch: Partial<Omit<AgentTeam, 'id' | 'createdAt'>>) => void;
  removeTeam: (teamId: string) => void;
  recordDelegation: (input: CreateDelegationInput) => void;
  setDelegationStatus: (delegationId: string, nextStatus: DelegationStatus, note?: string) => void;
  appendChatMessage: (msg: ChatMessage) => void;
  clearChat: () => void;
  setFindingStatus: (findingId: string, status: FindingStatus, verificationNote?: string) => void;
  createFinding: (input: Omit<SecurityFinding, 'id' | 'discoveredAt' | 'status'>) => void;
  addSecurityScope: (rule: Omit<SecurityScopeRule, 'id'>) => void;
  toggleSecurityScope: (ruleId: string, field: 'authorized' | 'allowsIntrusive') => void;
  removeSecurityScope: (ruleId: string) => void;
  createAssessment: (
    assessment: Omit<SecurityAssessmentRecord, 'id' | 'createdAt'>,
    queueApproval?: boolean,
  ) => void;
  importApkArtifact: (artifact: ApkArtifactRecord, run: ApkAnalysisRun) => void;
  recordApkAnalysis: (run: Omit<ApkAnalysisRun, 'id' | 'timestamp'>) => void;
  addDevice: (device: Omit<AndroidDeviceRecord, 'id'>) => void;
  updateDevice: (deviceId: string, patch: Partial<Omit<AndroidDeviceRecord, 'id'>>) => void;
  removeDevice: (deviceId: string) => void;
  addDeviceLog: (entry: Omit<DeviceLogEntry, 'id' | 'timestamp'>) => void;
  addNodeToWorkflow: (
    workflowId: string,
    label: string,
    kind: WorkflowNodeKind,
    detail: string,
    connectFromId?: string,
  ) => void;
  updateWorkflow: (workflowId: string, updater: (wf: WorkflowDefinition) => WorkflowDefinition) => void;
  updateMcpToolPermission: (serverId: string, toolName: string, permission: 'Allow' | 'Ask' | 'Deny') => void;
  toggleSkillEnabled: (skillId: string) => void;
  toggleSkillAgentAssignment: (skillId: string, agentId: string) => void;
  createMemory: (entry: Omit<MemoryEntry, 'id' | 'updatedAt'>) => void;
  removeMemory: (memoryId: string) => void;
  logReport: (entry: Omit<ReportLogEntry, 'id' | 'timestamp'>) => void;
  updateSettings: (patch: Partial<WorkspaceSettings>) => void;
  resetDemoWorkspace: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function loadPersistedState(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialWorkspaceState();
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    const seed = createInitialWorkspaceState();
    const mergedAgents = Array.isArray(parsed.agents) && parsed.agents.length > 0
      ? parsed.agents.map((agent) => {
          const seedMatch = seed.agents.find((s) => s.id === agent.id);
          return {
            ...(seedMatch ?? {}),
            ...agent,
            projectAccessMode: agent.projectAccessMode ?? seedMatch?.projectAccessMode ?? 'All',
            allowedProjectIds: agent.allowedProjectIds ?? seedMatch?.allowedProjectIds ?? seed.projects.map((p) => p.id),
            assignedMcpServerIds: agent.assignedMcpServerIds ?? seedMatch?.assignedMcpServerIds ?? [],
            assignedMcpTools: agent.assignedMcpTools ?? seedMatch?.assignedMcpTools ?? [],
          };
        })
      : seed.agents;
    const mergedWorkflows = Array.isArray(parsed.workflows) && parsed.workflows.length > 0
      ? parsed.workflows.map((wf) => ({
          ...wf,
          variables: wf.variables ?? {},
        }))
      : seed.workflows;
    return {
      ...seed,
      ...parsed,
      chiefAgent: {
        ...seed.chiefAgent,
        ...(parsed.chiefAgent ?? {}),
      },
      agents: mergedAgents,
      agentTeams: Array.isArray(parsed.agentTeams) && parsed.agentTeams.length > 0
        ? parsed.agentTeams
        : seed.agentTeams,
      delegations: Array.isArray(parsed.delegations)
        ? parsed.delegations
        : seed.delegations,
      agentExecutions: Array.isArray(parsed.agentExecutions)
        ? parsed.agentExecutions
        : seed.agentExecutions,
      apkArtifacts: Array.isArray(parsed.apkArtifacts) && parsed.apkArtifacts.length > 0
        ? parsed.apkArtifacts
        : seed.apkArtifacts,
      apkAnalysisHistory: Array.isArray(parsed.apkAnalysisHistory)
        ? parsed.apkAnalysisHistory
        : seed.apkAnalysisHistory,
      devices: Array.isArray(parsed.devices) && parsed.devices.length > 0
        ? parsed.devices
        : seed.devices,
      deviceScreenshots: Array.isArray(parsed.deviceScreenshots)
        ? parsed.deviceScreenshots
        : seed.deviceScreenshots,
      deviceLogs: Array.isArray(parsed.deviceLogs)
        ? parsed.deviceLogs
        : seed.deviceLogs,
      securityScopes: Array.isArray(parsed.securityScopes) && parsed.securityScopes.length > 0
        ? parsed.securityScopes
        : seed.securityScopes,
      securityAssessments: Array.isArray(parsed.securityAssessments)
        ? parsed.securityAssessments
        : seed.securityAssessments,
      workflows: mergedWorkflows,
      settings: {
        ...seed.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return createInitialWorkspaceState();
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(() => loadPersistedState());
  const [activeNav, setActiveNav] = useState<NavId>('home');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () => state.projects[0]?.id ?? null,
  );
  const [cloudStatus, setCloudStatus] = useState<CloudAiStatusResponse | null>(null);
  const [cloudStatusLoading, setCloudStatusLoading] = useState<boolean>(true);
  const [cloudStatusError, setCloudStatusError] = useState<string | null>(null);
  const [phantomRuntime, setPhantomRuntime] = useState<PhantomRuntime | null>(null);
  const [hostStatus, setHostStatus] = useState<HostStatus | null>(null);
  const [hostCapabilities, setHostCapabilities] = useState<HostCapabilities | null>(null);
  const [adbDiscovery, setAdbDiscovery] = useState<AdbDiscoveryResult | null>(null);
  const [nativeStatusLoading, setNativeStatusLoading] = useState<boolean>(false);
  const [nativeStatusError, setNativeStatusError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }, [state]);

  const notify = useCallback((text: string, tone: 'success' | 'info' | 'warning' = 'info') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dismissToast = useCallback(() => setToast(null), []);

  const refreshCloudStatus = useCallback(async () => {
    setCloudStatusLoading(true);
    setCloudStatusError(null);
    try {
      const runtime = phantomRuntime ?? (await getPhantomRuntime());
      if (!phantomRuntime) setPhantomRuntime(runtime);
      const data = await runtime.cloudAi.fetchStatus();
      setCloudStatus(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to reach /api/status';
      setCloudStatusError(message);
      setCloudStatus(null);
    } finally {
      setCloudStatusLoading(false);
    }
  }, [phantomRuntime]);

  const refreshNativeStatus = useCallback(async () => {
    const runtime = phantomRuntime;
    if (!runtime || runtime.host !== 'tauri-fedora') {
      setNativeStatusError(null);
      return;
    }
    setNativeStatusLoading(true);
    setNativeStatusError(null);
    try {
      const [status, capabilities, adb] = await Promise.all([
        (async () => {
          const { getHostStatus } = await import('../services/nativeBridge');
          return getHostStatus();
        })(),
        (async () => {
          const { getHostCapabilities } = await import('../services/nativeBridge');
          return getHostCapabilities();
        })(),
        (async () => {
          const { getAdbDiscovery } = await import('../services/nativeBridge');
          return getAdbDiscovery();
        })(),
      ]);
      setHostStatus(status);
      setHostCapabilities(capabilities);
      setAdbDiscovery(adb);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to read native host status';
      setNativeStatusError(message);
    } finally {
      setNativeStatusLoading(false);
    }
  }, [phantomRuntime]);

  // Load the Tauri runtime and native host status when available.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const runtime = await getPhantomRuntime();
      if (!mounted) return;
      setPhantomRuntime(runtime);
      if (runtime.host === 'tauri-fedora') {
        void refreshNativeStatus();
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    void refreshCloudStatus();
  }, [refreshCloudStatus]);

  const createProject = useCallback(
    (input: CreateProjectInput) => {
      const id = `proj-${Date.now()}`;
      setState((prev) => addProject(prev, input, new Date().toISOString(), id));
      setSelectedProjectId(id);
      notify(`Created project "${input.name.trim()}".`, 'success');
    },
    [notify],
  );

  const removeProject = useCallback(
    (projectId: string) => {
      setState((prev) => deleteProject(prev, projectId));
      setSelectedProjectId((curr) => (curr === projectId ? null : curr));
      notify('Project removed from local workspace.', 'warning');
    },
    [notify],
  );

  const createProjectTask = useCallback(
    (projectId: string, title: string, assigneeAgentId: string, priority: 'High' | 'Medium' | 'Low') => {
      setState((prev) => addProjectTask(prev, projectId, title, assigneeAgentId, priority));
      notify('Task added to project.', 'success');
    },
    [notify],
  );

  const setTaskStatus = useCallback((projectId: string, taskId: string, status: TaskStatus) => {
    setState((prev) => updateProjectTaskStatus(prev, projectId, taskId, status));
  }, []);

  const decideApproval = useCallback(
    (approvalId: string, decision: 'Approved' | 'Rejected') => {
      setState((prev) => resolveApproval(prev, approvalId, decision));
      notify(
        decision === 'Approved' ? 'Approval recorded.' : 'Request rejected and logged.',
        decision === 'Approved' ? 'success' : 'warning',
      );
    },
    [notify],
  );

  const patchAgent = useCallback(
    (agentId: string, patch: AgentPatch) => {
      setState((prev) => updateAgent(prev, agentId, patch));
      notify('Agent configuration updated.', 'success');
    },
    [notify],
  );

  const createSpecialist = useCallback(
    (input: CreateSpecialistInput) => {
      const id = `agent-${Date.now()}`;
      setState((prev) => createSpecialistAgent(prev, input, new Date().toISOString(), id));
      notify(`Created specialist "${input.name.trim()}".`, 'success');
      return id;
    },
    [notify],
  );

  const removeSpecialist = useCallback(
    (agentId: string) => {
      setState((prev) => deleteSpecialistAgent(prev, agentId));
      notify('Specialist removed from roster.', 'warning');
    },
    [notify],
  );

  const patchChiefAgent = useCallback(
    (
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
    ) => {
      setState((prev) => updateChiefAgent(prev, patch));
      notify('Chief Agent configuration saved.', 'success');
    },
    [notify],
  );

  const toggleAgentProjectAccess = useCallback((agentId: string, projectId: string) => {
    setState((prev) => toggleAgentProjectPermission(prev, agentId, projectId));
  }, []);

  const toggleAgentMcpTool = useCallback((agentId: string, serverId: string, toolName: string) => {
    setState((prev) => toggleAgentMcpToolAssignment(prev, agentId, serverId, toolName));
  }, []);

  const createTeam = useCallback(
    (input: CreateTeamInput) => {
      const id = `team-${Date.now()}`;
      setState((prev) => createAgentTeam(prev, input, new Date().toISOString(), id));
      notify(`Created team "${input.name.trim()}".`, 'success');
      return id;
    },
    [notify],
  );

  const patchTeam = useCallback(
    (teamId: string, patch: Partial<Omit<AgentTeam, 'id' | 'createdAt'>>) => {
      setState((prev) => updateAgentTeam(prev, teamId, patch));
      notify('Team configuration updated.', 'success');
    },
    [notify],
  );

  const removeTeam = useCallback(
    (teamId: string) => {
      setState((prev) => deleteAgentTeam(prev, teamId));
      notify('Team deleted; members unassigned.', 'warning');
    },
    [notify],
  );

  const recordDelegation = useCallback(
    (input: CreateDelegationInput) => {
      setState((prev) => createDelegationRecord(prev, input));
      notify(
        input.status === 'Blocked'
          ? `Delegation ${input.id} blocked by project permission policy.`
          : `Delegation ${input.id} recorded (${input.status} via demo adapter).`,
        input.status === 'Blocked' ? 'warning' : 'success',
      );
    },
    [notify],
  );

  const setDelegationStatus = useCallback(
    (delegationId: string, nextStatus: DelegationStatus, note?: string) => {
      setState((prev) => transitionDelegationStatus(prev, delegationId, nextStatus, note));
      notify(`Delegation ${delegationId} marked ${nextStatus}.`, nextStatus === 'Completed' ? 'success' : 'info');
    },
    [notify],
  );

  const appendChatMessage = useCallback((msg: ChatMessage) => {
    setState((prev) => ({
      ...prev,
      chatMessages: [...prev.chatMessages, msg],
    }));
  }, []);

  const clearChat = useCallback(() => {
    const seed = createInitialWorkspaceState();
    setState((prev) => ({
      ...prev,
      chatMessages: seed.chatMessages,
    }));
    notify('Conversation cleared.', 'info');
  }, [notify]);

  const setFindingStatus = useCallback(
    (findingId: string, status: FindingStatus, verificationNote?: string) => {
      setState((prev) =>
        updateFindingStatus(prev, findingId, status, new Date().toISOString(), verificationNote),
      );
      notify(`Finding ${findingId} marked ${status}.`, 'success');
    },
    [notify],
  );

  const createFinding = useCallback(
    (input: Omit<SecurityFinding, 'id' | 'discoveredAt' | 'status'>) => {
      setState((prev) => addSecurityFinding(prev, input));
      notify(`Recorded security finding "${input.title.trim()}".`, 'success');
    },
    [notify],
  );

  const addSecurityScope = useCallback(
    (rule: Omit<SecurityScopeRule, 'id'>) => {
      const id = `scope-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        securityScopes: [{ ...rule, id }, ...prev.securityScopes],
        activities: [
          {
            id: `act-${Date.now()}`,
            timestamp: new Date().toISOString(),
            actor: prev.settings.operatorName,
            action: `Added scope rule "${rule.targetPattern}" (${rule.authorized ? 'Authorized' : 'Unauthorized'})`,
            module: 'Security Centre',
            outcome: 'Info' as const,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
      notify(`Scope rule "${rule.targetPattern}" saved.`, 'success');
    },
    [notify],
  );

  const toggleSecurityScope = useCallback((ruleId: string, field: 'authorized' | 'allowsIntrusive') => {
    setState((prev) => ({
      ...prev,
      securityScopes: prev.securityScopes.map((rule) =>
        rule.id === ruleId ? { ...rule, [field]: !rule[field] } : rule,
      ),
    }));
  }, []);

  const removeSecurityScope = useCallback(
    (ruleId: string) => {
      setState((prev) => ({
        ...prev,
        securityScopes: prev.securityScopes.filter((rule) => rule.id !== ruleId),
      }));
      notify('Scope rule removed.', 'warning');
    },
    [notify],
  );

  const createAssessment = useCallback(
    (assessment: Omit<SecurityAssessmentRecord, 'id' | 'createdAt'>, queueApproval = false) => {
      const nowIso = new Date().toISOString();
      const id = `ASM-${Math.floor(210 + Math.random() * 780)}`;
      setState((prev) => {
        const project = prev.projects.find((p) => p.id === assessment.projectId);
        const nextApprovals = queueApproval
          ? [
              {
                id: `appr-${Date.now()}`,
                title: `Approve intrusive assessment: ${assessment.title}`,
                agentName: 'Sentinel',
                projectName: project?.name ?? 'Security Centre',
                actionType: 'Intrusive Security Gate',
                riskLevel: 'High' as const,
                requestedAt: nowIso,
                detail: `Target scope "${assessment.targetScope}" requested in Active (Intrusive) mode. Human approval required before any native host run.`,
                status: 'Pending' as const,
              },
              ...prev.approvals,
            ]
          : prev.approvals;
        return {
          ...prev,
          securityAssessments: [{ ...assessment, id, createdAt: nowIso }, ...prev.securityAssessments],
          approvals: nextApprovals,
          activities: [
            {
              id: `act-${Date.now()}`,
              timestamp: nowIso,
              actor: prev.settings.operatorName,
              action: `Logged assessment ${id} (${assessment.status}) for ${assessment.targetScope}`,
              module: 'Security Centre',
              outcome: (assessment.status === 'Blocked' ? 'Warning' : 'Info') as 'Warning' | 'Info',
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });
      notify(
        assessment.status === 'Blocked'
          ? 'Assessment blocked by scope policy.'
          : queueApproval
            ? 'Assessment queued — approval gate created.'
            : 'Assessment recorded.',
        assessment.status === 'Blocked' ? 'warning' : 'success',
      );
    },
    [notify],
  );

  const importApkArtifact = useCallback(
    (artifact: ApkArtifactRecord, run: ApkAnalysisRun) => {
      setState((prev) => ({
        ...prev,
        apkArtifacts: [artifact, ...prev.apkArtifacts],
        apkAnalysisHistory: [run, ...prev.apkAnalysisHistory].slice(0, 40),
        activities: [
          {
            id: `act-${Date.now()}`,
            timestamp: artifact.importedAt,
            actor: prev.settings.operatorName,
            action: `Imported ${artifact.fileName} (SHA-256 computed locally)`,
            module: 'APK Studio',
            outcome: 'Completed' as const,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
      notify(`Imported ${artifact.fileName} with verified Web Crypto hashes.`, 'success');
    },
    [notify],
  );

  const recordApkAnalysis = useCallback((run: Omit<ApkAnalysisRun, 'id' | 'timestamp'>) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      apkAnalysisHistory: [
        { ...run, id: `RUN-${Math.floor(100 + Math.random() * 899)}`, timestamp: nowIso },
        ...prev.apkAnalysisHistory,
      ].slice(0, 40),
    }));
  }, []);

  const addDevice = useCallback(
    (device: Omit<AndroidDeviceRecord, 'id'>) => {
      const id = `dev-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        devices: [{ ...device, id }, ...prev.devices],
        activities: [
          {
            id: `act-${Date.now()}`,
            timestamp: new Date().toISOString(),
            actor: prev.settings.operatorName,
            action: `Added device profile "${device.label}" (${device.transport})`,
            module: 'Device Lab',
            outcome: 'Completed' as const,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
      notify(`Added device profile "${device.label}".`, 'success');
    },
    [notify],
  );

  const updateDevice = useCallback(
    (deviceId: string, patch: Partial<Omit<AndroidDeviceRecord, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.map((d) => (d.id === deviceId ? { ...d, ...patch } : d)),
      }));
    },
    [],
  );

  const removeDevice = useCallback(
    (deviceId: string) => {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.filter((d) => d.id !== deviceId),
      }));
      notify('Device profile removed.', 'warning');
    },
    [notify],
  );

  const addDeviceLog = useCallback((entry: Omit<DeviceLogEntry, 'id' | 'timestamp'>) => {
    setState((prev) => ({
      ...prev,
      deviceLogs: [
        {
          ...entry,
          id: `log-${Date.now()}-${Math.floor(Math.random() * 100)}`,
          timestamp: new Date().toISOString().slice(11, 23),
        },
        ...prev.deviceLogs,
      ].slice(0, 80),
    }));
  }, []);

  const addNodeToWorkflow = useCallback(
    (workflowId: string, label: string, kind: WorkflowNodeKind, detail: string, connectFromId?: string) => {
      setState((prev) => addWorkflowNode(prev, workflowId, label, kind, detail, connectFromId));
      notify(`Added "${label.trim()}" node.`, 'success');
    },
    [notify],
  );

  const updateWorkflow = useCallback(
    (workflowId: string, updater: (wf: WorkflowDefinition) => WorkflowDefinition) => {
      setState((prev) => ({
        ...prev,
        workflows: prev.workflows.map((wf) => (wf.id === workflowId ? updater(wf) : wf)),
      }));
    },
    [],
  );

  const updateMcpToolPermission = useCallback(
    (serverId: string, toolName: string, permission: 'Allow' | 'Ask' | 'Deny') => {
      setState((prev) => ({
        ...prev,
        mcpServers: prev.mcpServers.map((server) =>
          server.id !== serverId
            ? server
            : {
                ...server,
                tools: server.tools.map((tool) =>
                  tool.name === toolName ? { ...tool, permission } : tool,
                ),
              },
        ),
      }));
      notify(`Permission for ${toolName} set to ${permission}.`, 'info');
    },
    [notify],
  );

  const toggleSkillEnabled = useCallback((skillId: string) => {
    setState((prev) => ({
      ...prev,
      skills: prev.skills.map((skill) =>
        skill.id === skillId ? { ...skill, enabled: !skill.enabled } : skill,
      ),
    }));
  }, []);

  const toggleSkillAgentAssignment = useCallback((skillId: string, agentId: string) => {
    setState((prev) => toggleAgentSkillSynced(prev, skillId, agentId));
  }, []);

  const createMemory = useCallback(
    (entry: Omit<MemoryEntry, 'id' | 'updatedAt'>) => {
      setState((prev) => addMemoryEntry(prev, entry));
      notify(`Saved memory "${entry.title.trim()}".`, 'success');
    },
    [notify],
  );

  const removeMemory = useCallback(
    (memoryId: string) => {
      setState((prev) => ({
        ...prev,
        memories: prev.memories.filter((m) => m.id !== memoryId),
      }));
      notify('Memory entry deleted.', 'info');
    },
    [notify],
  );

  const logReport = useCallback((entry: Omit<ReportLogEntry, 'id' | 'timestamp'>) => {
    setState((prev) => appendReportLog(prev, entry));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<WorkspaceSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      notify('Workspace preferences saved.', 'success');
    },
    [notify],
  );

  const resetDemoWorkspace = useCallback(() => {
    const fresh = createInitialWorkspaceState();
    setState(fresh);
    setSelectedProjectId(fresh.projects[0]?.id ?? null);
    window.localStorage.removeItem(STORAGE_KEY);
    notify('Workspace reset to initial demo dataset.', 'info');
  }, [notify]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      activeNav,
      setActiveNav,
      selectedProjectId,
      setSelectedProjectId,
      cloudStatus,
      cloudStatusLoading,
      cloudStatusError,
      refreshCloudStatus,
      phantomRuntime,
      hostStatus,
      hostCapabilities,
      adbDiscovery,
      nativeStatusLoading,
      nativeStatusError,
      refreshNativeStatus,
      orchestrator: phantomRuntime?.orchestrator ?? browserPhantomRuntime.orchestrator,
      toast,
      notify,
      dismissToast,
      createProject,
      removeProject,
      createProjectTask,
      setTaskStatus,
      decideApproval,
      patchAgent,
      createSpecialist,
      removeSpecialist,
      patchChiefAgent,
      toggleAgentProjectAccess,
      toggleAgentMcpTool,
      createTeam,
      patchTeam,
      removeTeam,
      recordDelegation,
      setDelegationStatus,
      appendChatMessage,
      clearChat,
      setFindingStatus,
      createFinding,
      addSecurityScope,
      toggleSecurityScope,
      removeSecurityScope,
      createAssessment,
      importApkArtifact,
      recordApkAnalysis,
      addDevice,
      updateDevice,
      removeDevice,
      addDeviceLog,
      addNodeToWorkflow,
      updateWorkflow,
      updateMcpToolPermission,
      toggleSkillEnabled,
      toggleSkillAgentAssignment,
      createMemory,
      removeMemory,
      logReport,
      updateSettings,
      resetDemoWorkspace,
    }),
    [
      state,
      activeNav,
      selectedProjectId,
      cloudStatus,
      cloudStatusLoading,
      cloudStatusError,
      refreshCloudStatus,
      phantomRuntime,
      hostStatus,
      hostCapabilities,
      adbDiscovery,
      nativeStatusLoading,
      nativeStatusError,
      refreshNativeStatus,
      toast,
      notify,
      dismissToast,
      createProject,
      removeProject,
      createProjectTask,
      setTaskStatus,
      decideApproval,
      patchAgent,
      createSpecialist,
      removeSpecialist,
      patchChiefAgent,
      toggleAgentProjectAccess,
      toggleAgentMcpTool,
      createTeam,
      patchTeam,
      removeTeam,
      recordDelegation,
      setDelegationStatus,
      appendChatMessage,
      clearChat,
      setFindingStatus,
      createFinding,
      addSecurityScope,
      toggleSecurityScope,
      removeSecurityScope,
      createAssessment,
      importApkArtifact,
      recordApkAnalysis,
      addDevice,
      updateDevice,
      removeDevice,
      addDeviceLog,
      addNodeToWorkflow,
      updateWorkflow,
      updateMcpToolPermission,
      toggleSkillEnabled,
      toggleSkillAgentAssignment,
      createMemory,
      removeMemory,
      logReport,
      updateSettings,
      resetDemoWorkspace,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
