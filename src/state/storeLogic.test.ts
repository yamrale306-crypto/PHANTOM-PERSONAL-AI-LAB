import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialWorkspaceState } from './seedData';
import { demoAgentOrchestratorAdapter } from '../services/agentOrchestrator';
import {
  addMemoryEntry,
  addProject,
  addProjectTask,
  addWorkflowNode,
  canAgentAccessProject,
  computeAgentMetrics,
  computeDashboardCounts,
  createAgentTeam,
  createDelegationRecord,
  createSpecialistAgent,
  deleteAgentTeam,
  deleteProject,
  deleteSpecialistAgent,
  filterAgentExecutions,
  filterFindings,
  getTopologicalNodeOrder,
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
  validateProjectInput,
  validateSpecialistInput,
  validateTeamInput,
} from './storeLogic';

test('validateProjectInput rejects empty or too-short names and missing platform', () => {
  assert.equal(
    validateProjectInput({ name: '', category: 'AI Engineering', targetPlatform: 'Fedora', description: '' }).valid,
    false,
  );
  assert.equal(
    validateProjectInput({ name: 'ab', category: 'AI Engineering', targetPlatform: 'Fedora', description: '' }).valid,
    false,
  );
  assert.equal(
    validateProjectInput({ name: 'Valid Lab', category: 'AI Engineering', targetPlatform: '  ', description: '' }).valid,
    false,
  );
  assert.equal(
    validateProjectInput({ name: 'Valid Lab', category: 'Cybersecurity', targetPlatform: 'Fedora 42', description: 'ok' }).valid,
    true,
  );
});

test('addProject, addProjectTask, updateProjectTaskStatus, and deleteProject manage lifecycle', () => {
  const initial = createInitialWorkspaceState();
  const initialCount = initial.projects.length;

  const afterAdd = addProject(
    initial,
    {
      name: 'Kernel Audit Sandbox',
      category: 'Cybersecurity',
      targetPlatform: 'Fedora 42',
      description: 'Test hardening checks',
    },
    '2026-12-25T10:00:00Z',
    'proj-test-1',
  );
  assert.equal(afterAdd.projects.length, initialCount + 1);
  assert.equal(afterAdd.projects[0].id, 'proj-test-1');
  assert.equal(afterAdd.projects[0].isDemo, false);

  const afterTask = addProjectTask(afterAdd, 'proj-test-1', 'Run SELinux check', 'agent-sentinel', 'High');
  const task = afterTask.projects[0].tasks[0];
  assert.equal(task.title, 'Run SELinux check');
  assert.equal(task.status, 'Todo');

  const afterDone = updateProjectTaskStatus(afterTask, 'proj-test-1', task.id, 'Done');
  assert.equal(afterDone.projects[0].tasks[0].status, 'Done');

  const afterDelete = deleteProject(afterDone, 'proj-test-1');
  assert.equal(afterDelete.projects.length, initialCount);
});

test('resolveApproval decrements pending count, logs activity and report, and prevents double resolution', () => {
  const initial = createInitialWorkspaceState();
  const before = computeDashboardCounts(initial);
  const firstPending = initial.approvals.find((a) => a.status === 'Pending')!;
  const afterApprove = resolveApproval(initial, firstPending.id, 'Approved', '2026-12-25T11:00:00Z');
  const afterCounts = computeDashboardCounts(afterApprove);

  assert.equal(afterCounts.pendingApprovals, before.pendingApprovals - 1);
  assert.equal(afterApprove.activities[0].outcome, 'Approved');
  assert.ok(afterApprove.reports.length > initial.reports.length);

  const secondPass = resolveApproval(afterApprove, firstPending.id, 'Rejected');
  assert.equal(
    secondPass.approvals.find((a) => a.id === firstPending.id)?.status,
    'Approved',
  );
});

test('updateAgent updates model, status, and execution history cleanly', () => {
  const initial = createInitialWorkspaceState();
  const updated = updateAgent(initial, 'agent-reverser', {
    status: 'Disabled',
    model: 'gemini-3.5-flash-lite',
  });
  const agent = updated.agents.find((a) => a.id === 'agent-reverser')!;
  assert.equal(agent.status, 'Disabled');
  assert.equal(agent.model, 'gemini-3.5-flash-lite');
  assert.equal(updated.agentExecutions[0].outcome, 'Config');
  assert.equal(updated.agentExecutions[0].agentId, 'agent-reverser');
});

test('validateSpecialistInput, createSpecialistAgent, and deleteSpecialistAgent maintain clean references', () => {
  const initial = createInitialWorkspaceState();
  assert.equal(
    validateSpecialistInput(
      {
        name: 'Reverser',
        role: 'Dup',
        specialty: 'APK',
        model: 'gemini-helium',
        permissionScope: 'Read-only',
        systemPrompt: 'Prompt',
      },
      initial.agents,
    ).valid,
    false,
  );
  assert.equal(
    validateSpecialistInput(
      {
        name: ' ',
        role: 'Crypto',
        specialty: 'TLS',
        model: 'gemini-helium',
        permissionScope: 'Read-only',
        systemPrompt: 'Prompt',
      },
      initial.agents,
    ).valid,
    false,
  );

  const created = createSpecialistAgent(
    initial,
    {
      name: 'Cryptanalyst',
      role: 'TLS & Keystore Reviewer',
      specialty: 'TLS pinning, X.509 certificates, Keystore',
      model: 'gemini-4-hydrogen',
      permissionScope: 'Approval required',
      systemPrompt: 'Audit cryptographic primitives and certificate validation.',
      teamId: 'team-re-sec',
      projectAccessMode: 'Restricted',
      allowedProjectIds: ['proj-tls-audit'],
    },
    '2026-12-25T10:15:00Z',
    'agent-crypto',
  );
  assert.equal(created.agents.length, initial.agents.length + 1);
  assert.ok(
    created.agentTeams.find((t) => t.id === 'team-re-sec')!.memberAgentIds.includes('agent-crypto'),
  );

  const withSkill = toggleAgentSkillSynced(created, 'skill-masvs-check', 'agent-crypto');
  assert.ok(withSkill.agents.find((a) => a.id === 'agent-crypto')!.assignedSkillIds.includes('skill-masvs-check'));
  assert.ok(withSkill.skills.find((s) => s.id === 'skill-masvs-check')!.assignedAgentIds.includes('agent-crypto'));

  const withMcp = toggleAgentMcpToolAssignment(withSkill, 'agent-crypto', 'mcp-mobsf', 'mobsf_scan_summary');
  assert.ok(
    withMcp.agents.find((a) => a.id === 'agent-crypto')!.assignedMcpTools!.includes('mcp-mobsf:mobsf_scan_summary'),
  );

  const afterDelete = deleteSpecialistAgent(withMcp, 'agent-crypto');
  assert.equal(afterDelete.agents.length, initial.agents.length);
  assert.ok(
    !afterDelete.agentTeams.find((t) => t.id === 'team-re-sec')!.memberAgentIds.includes('agent-crypto'),
  );
  assert.ok(
    !afterDelete.skills.find((s) => s.id === 'skill-masvs-check')!.assignedAgentIds.includes('agent-crypto'),
  );
});

test('project permission checks and Chief Agent updates enforce boundaries accurately', () => {
  const initial = createInitialWorkspaceState();
  const reverser = initial.agents.find((a) => a.id === 'agent-reverser')!;
  // Reverser is Restricted to proj-apk-triage & proj-oppo-companion
  assert.equal(canAgentAccessProject(reverser, 'proj-apk-triage', true), true);
  assert.equal(canAgentAccessProject(reverser, 'proj-fedora-automation', true), false);
  assert.equal(canAgentAccessProject(reverser, 'proj-fedora-automation', false), true);

  const granted = toggleAgentProjectPermission(initial, 'agent-reverser', 'proj-fedora-automation');
  assert.equal(
    canAgentAccessProject(granted.agents.find((a) => a.id === 'agent-reverser')!, 'proj-fedora-automation', true),
    true,
  );

  const updatedChief = updateChiefAgent(granted, {
    routingMode: 'Manual-only',
    enforceProjectPermissions: false,
  });
  assert.equal(updatedChief.chiefAgent.routingMode, 'Manual-only');
  assert.equal(updatedChief.chiefAgent.enforceProjectPermissions, false);
});

test('team CRUD validates duplicates and syncs member teamId references', () => {
  const initial = createInitialWorkspaceState();
  assert.equal(
    validateTeamInput(
      {
        name: 'Core Architecture',
        description: 'Dup',
        leadAgentId: 'agent-architect',
        memberAgentIds: ['agent-architect'],
        defaultScope: 'Read-only',
        allowedProjectIds: [],
      },
      initial.agentTeams,
    ).valid,
    false,
  );

  const created = createAgentTeam(
    initial,
    {
      name: 'Red Team Mobile',
      description: 'Dynamic instrumentation and deep-link tests',
      leadAgentId: 'agent-sentinel',
      memberAgentIds: ['agent-reverser'],
      defaultScope: 'Approval required',
      allowedProjectIds: ['proj-apk-triage'],
    },
    '2026-12-25T10:20:00Z',
    'team-red',
  );
  assert.equal(created.agentTeams.length, initial.agentTeams.length + 1);
  assert.equal(created.agents.find((a) => a.id === 'agent-reverser')!.teamId, 'team-red');

  const updated = updateAgentTeam(created, 'team-red', { memberAgentIds: ['agent-sentinel'] });
  assert.equal(updated.agents.find((a) => a.id === 'agent-reverser')!.teamId, undefined);

  const deleted = deleteAgentTeam(updated, 'team-red');
  assert.equal(deleted.agentTeams.length, initial.agentTeams.length);
  assert.equal(deleted.agents.find((a) => a.id === 'agent-sentinel')!.teamId, undefined);
});

test('delegation lifecycle links project tasks, transitions cleanly, and logs execution history', () => {
  const initial = createInitialWorkspaceState();
  const initialCompleted = initial.agents.find((a) => a.id === 'agent-reverser')!.tasksCompleted;

  const delegated = createDelegationRecord(
    initial,
    {
      id: 'DLG-900',
      title: 'Verify manifest permission flags',
      objective: 'Review android:exported and READ_LOGS declarations.',
      requestedBy: 'Phantom Chief',
      targetAgentId: 'agent-reverser',
      projectId: 'proj-apk-triage',
      priority: 'High',
      status: 'Simulated',
      adapterLabel: demoAgentOrchestratorAdapter.label,
      rationale: 'Keyword match: manifest',
      traceSteps: ['[DLG-900] Dry-run completed.'],
      linkToProjectTask: true,
    },
    '2026-12-25T10:30:00Z',
  );

  const createdDlg = delegated.delegations.find((d) => d.id === 'DLG-900')!;
  assert.ok(createdDlg.linkedTaskId);
  assert.equal(delegated.agentExecutions[0].outcome, 'Simulated');

  const done = transitionDelegationStatus(delegated, 'DLG-900', 'Completed', 'Reviewed manually', '2026-12-25T10:35:00Z');
  assert.equal(done.delegations.find((d) => d.id === 'DLG-900')!.status, 'Completed');
  assert.equal(
    done.agents.find((a) => a.id === 'agent-reverser')!.tasksCompleted,
    initialCompleted + 1,
  );
  assert.equal(
    done.projects
      .find((p) => p.id === 'proj-apk-triage')!
      .tasks.find((t) => t.id === createdDlg.linkedTaskId)!.status,
    'Done',
  );

  const filtered = filterAgentExecutions(done.agentExecutions, 'agent-reverser', 'Completed', 'manifest');
  assert.equal(filtered.length, 1);
  assert.ok(computeAgentMetrics(done).simulatedRuns >= 1);
});

test('demoAgentOrchestratorAdapter recommends right specialist and never claims live AI', async () => {
  const initial = createInitialWorkspaceState();
  assert.equal(demoAgentOrchestratorAdapter.isLiveAi, false);
  assert.equal(demoAgentOrchestratorAdapter.mode, 'demo-sandbox');

  const candidates = initial.agents.map((a) => ({
    id: a.id,
    name: a.name,
    role: a.role,
    specialty: a.specialty,
    status: a.status,
    skillNames: initial.skills
      .filter((s) => s.assignedAgentIds.includes(a.id))
      .map((s) => s.name),
  }));

  const rePick = demoAgentOrchestratorAdapter.suggestSpecialist(
    'Decompile APK manifest and exported activities with JADX',
    candidates,
  );
  assert.equal(rePick?.agentId, 'agent-reverser');
  assert.equal(rePick?.confidence, 'High');

  const autoPick = demoAgentOrchestratorAdapter.suggestSpecialist(
    'Check ADB USB transport and scrcpy flags on Fedora Wayland',
    candidates,
  );
  assert.equal(autoPick?.agentId, 'agent-automator');

  const dispatch = await demoAgentOrchestratorAdapter.dispatchDelegation({
    delegationId: 'DLG-TEST',
    title: 'Test dispatch',
    objective: 'Check adapter contract',
    targetAgentId: 'agent-architect',
    targetAgentName: 'Architect',
    model: 'gemini-helium',
    projectName: 'OPPO Companion Bridge',
    permissionScope: 'Read-only',
    skills: ['Tauri 2 Command Contract'],
    mcpTools: [],
  });
  assert.equal(dispatch.executionMode, 'demo-simulated');
  assert.equal(dispatch.outcome, 'Simulated');
  assert.ok(dispatch.summary.toLowerCase().includes('no cloud llm'));
});

test('filterFindings and updateFindingStatus accurately narrow and verify findings', () => {
  const initial = createInitialWorkspaceState();
  const criticalOpen = filterFindings(initial.findings, 'Critical', 'Open', '');
  assert.equal(criticalOpen.length, 1);
  assert.equal(criticalOpen[0].id, 'FND-005');

  const afterVerify = updateFindingStatus(initial, 'FND-005', 'Verified', '2026-12-25T12:00:00Z');
  assert.equal(filterFindings(afterVerify.findings, 'Critical', 'Open', '').length, 0);
  const verified = afterVerify.findings.find((f) => f.id === 'FND-005')!;
  assert.equal(verified.status, 'Verified');
  assert.equal(verified.verifiedAt, '2026-12-25T12:00:00Z');
});

test('getTopologicalNodeOrder places trigger before dependent nodes and addWorkflowNode links edges', () => {
  const initial = createInitialWorkspaceState();
  const wf = initial.workflows[0];
  const order = getTopologicalNodeOrder(wf);
  assert.equal(order.length, wf.nodes.length);
  assert.equal(order[0].id, 'n-import');
  assert.equal(order[order.length - 1].id, 'n-report');

  const updated = addWorkflowNode(initial, wf.id, 'Archive Result', 'Output', 'Store zip', 'n-report');
  const nextWf = updated.workflows[0];
  assert.equal(nextWf.nodes.length, wf.nodes.length + 1);
  assert.equal(nextWf.edges.length, wf.edges.length + 1);
});

test('addMemoryEntry ignores blank titles and prepends valid entries', () => {
  const initial = createInitialWorkspaceState();
  const ignored = addMemoryEntry(initial, {
    scope: 'Knowledge',
    refLabel: 'General',
    title: '  ',
    content: 'ignored',
    tags: [],
  });
  assert.equal(ignored.memories.length, initial.memories.length);

  const added = addMemoryEntry(initial, {
    scope: 'Knowledge',
    refLabel: 'ADB',
    title: 'USB Vendor Note',
    content: 'Use udev rule 0x22d9 for OPPO devices on Fedora.',
    tags: ['oppo', 'udev'],
  });
  assert.equal(added.memories.length, initial.memories.length + 1);
  assert.equal(added.memories[0].title, 'USB Vendor Note');
});
