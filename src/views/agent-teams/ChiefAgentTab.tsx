import { useMemo, useState } from 'react';
import { ArrowRight, ShieldAlert, Send } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { canAgentAccessProject } from '../../state/storeLogic';
import type { ChiefAgentConfig } from '../../state/types';
import {
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../../components/ui';

export function ChiefAgentTab({
  onOpenDelegations,
  onOpenSpecialists,
}: {
  onOpenDelegations: () => void;
  onOpenSpecialists: () => void;
}) {
  const { state, orchestrator, patchChiefAgent, recordDelegation } = useWorkspace();

  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [projectId, setProjectId] = useState(state.projects[0]?.id ?? '');
  const [priority, setPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [overrideAgentId, setOverrideAgentId] = useState<string>('auto');
  const [linkToTask, setLinkToTask] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const [draftStatus, setDraftStatus] = useState<ChiefAgentConfig['status']>(
    state.chiefAgent.status,
  );
  const [draftModel, setDraftModel] = useState(state.chiefAgent.model);
  const [draftRouting, setDraftRouting] = useState<ChiefAgentConfig['routingMode']>(
    state.chiefAgent.routingMode,
  );
  const [draftRequireApproval, setDraftRequireApproval] = useState(
    state.chiefAgent.requireApprovalForDelegation,
  );
  const [draftEnforcePerms, setDraftEnforcePerms] = useState(
    state.chiefAgent.enforceProjectPermissions,
  );
  const [draftMaxConcurrent, setDraftMaxConcurrent] = useState(
    state.chiefAgent.maxConcurrentDelegations,
  );
  const [draftPrompt, setDraftPrompt] = useState(state.chiefAgent.systemPrompt);

  const liveModels = useMemo(
    () => state.models.filter((m) => m.liveAvailability === 'Server-side live'),
    [state.models],
  );

  const suggestion = useMemo(() => {
    const queryText = `${title} ${objective}`.trim();
    if (!queryText) return null;
    return orchestrator.suggestSpecialist(
      queryText,
      state.agents.map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        specialty: a.specialty,
        status: a.status,
        skillNames: state.skills
          .filter((s) => s.assignedAgentIds.includes(a.id))
          .map((s) => s.name),
      })),
    );
  }, [title, objective, orchestrator, state.agents, state.skills]);

  const effectiveAgentId =
    overrideAgentId !== 'auto'
      ? overrideAgentId
      : state.chiefAgent.routingMode === 'Auto-recommend' && suggestion
        ? suggestion.agentId
        : state.agents.find((a) => a.status !== 'Disabled')?.id ?? '';

  const effectiveAgent = state.agents.find((a) => a.id === effectiveAgentId);
  const selectedProject = state.projects.find((p) => p.id === projectId);

  const hasProjectAccess =
    effectiveAgent && projectId
      ? canAgentAccessProject(
          effectiveAgent,
          projectId,
          state.chiefAgent.enforceProjectPermissions,
        )
      : true;

  const recentDelegations = state.delegations.slice(0, 4);

  const handleDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (state.chiefAgent.status === 'Paused') {
      setFormError('Chief Agent is paused. Switch status to Ready to dispatch delegations.');
      return;
    }
    if (!title.trim() || title.trim().length < 4) {
      setFormError('Enter a concise delegation title (at least 4 characters).');
      return;
    }
    if (!objective.trim() || objective.trim().length < 8) {
      setFormError('Describe the objective so the orchestrator can route and log context.');
      return;
    }
    if (!effectiveAgent || !selectedProject) {
      setFormError('Select a target project and an enabled specialist agent.');
      return;
    }
    if (effectiveAgent.status === 'Disabled') {
      setFormError(`${effectiveAgent.name} is currently Disabled. Choose another specialist.`);
      return;
    }

    setDispatching(true);
    try {
      const delegationId = `DLG-${Math.floor(200 + Math.random() * 799)}`;
      const skillNames = state.skills
        .filter((s) => s.assignedAgentIds.includes(effectiveAgent.id))
        .map((s) => s.name);
      const mcpTools = effectiveAgent.assignedMcpTools ?? [];

      const rationale =
        overrideAgentId !== 'auto'
          ? `Manually assigned to ${effectiveAgent.name} by operator via Phantom Chief.`
          : suggestion?.rationale ?? `Assigned to ${effectiveAgent.name}.`;

      if (!hasProjectAccess) {
        recordDelegation({
          id: delegationId,
          title,
          objective,
          requestedBy: state.chiefAgent.name,
          targetAgentId: effectiveAgent.id,
          projectId: selectedProject.id,
          priority,
          status: 'Blocked',
          adapterLabel: orchestrator.label,
          rationale,
          traceSteps: [
            `[${delegationId}] Evaluated project permission policy for ${effectiveAgent.name}.`,
            `Blocked: ${effectiveAgent.name} does not have access to "${selectedProject.name}".`,
            'Update project permissions in Specialists tab or disable enforcement in Chief policy.',
          ],
          linkToProjectTask: false,
          note: 'Blocked by project permission boundary.',
        });
      } else {
        const result = await orchestrator.dispatchDelegation({
          delegationId,
          title: title.trim(),
          objective: objective.trim(),
          targetAgentId: effectiveAgent.id,
          targetAgentName: effectiveAgent.name,
          model: effectiveAgent.model,
          projectName: selectedProject.name,
          permissionScope: effectiveAgent.permissionScope,
          skills: skillNames,
          mcpTools,
        });

        const nextStatus = state.chiefAgent.requireApprovalForDelegation
          ? 'Queued'
          : result.outcome;

        recordDelegation({
          id: delegationId,
          title,
          objective,
          requestedBy: state.chiefAgent.name,
          targetAgentId: effectiveAgent.id,
          projectId: selectedProject.id,
          priority,
          status: nextStatus,
          adapterLabel: result.adapterLabel,
          rationale,
          traceSteps: state.chiefAgent.requireApprovalForDelegation
            ? [
                ...result.traceSteps,
                'Held in Queued state because Chief approval gate is enabled.',
              ]
            : result.traceSteps,
          linkToProjectTask: linkToTask,
          note: state.chiefAgent.requireApprovalForDelegation
            ? 'Pending operator approval in Delegations tab.'
            : 'Dry-run simulation recorded via browser demo adapter.',
        });
      }

      setTitle('');
      setObjective('');
      setOverrideAgentId('auto');
    } finally {
      setDispatching(false);
    }
  };

  const handleSaveChief = () => {
    patchChiefAgent({
      status: draftStatus,
      model: draftModel,
      routingMode: draftRouting,
      requireApprovalForDelegation: draftRequireApproval,
      enforceProjectPermissions: draftEnforcePerms,
      maxConcurrentDelegations: Math.max(1, Math.min(12, draftMaxConcurrent)),
      systemPrompt: draftPrompt.trim() || state.chiefAgent.systemPrompt,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
      <div className="space-y-6 xl:col-span-7 min-w-0">
        <Panel>
          <PanelHeader
            title="Phantom Chief — Delegate objective"
            subtitle="Deterministic specialist routing and dry-run dispatch via replaceable orchestrator adapter"
            action={
              <StatusText
                tone={state.chiefAgent.status === 'Ready' ? 'success' : 'warning'}
                label={state.chiefAgent.status}
              />
            }
          />
          <form onSubmit={handleDelegate} className="space-y-4 p-5">
            <div>
              <label
                htmlFor="chief-title"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Delegation title
              </label>
              <input
                id="chief-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Audit exported APK manifest flags"
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-[13px] text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="chief-objective"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Objective & verification criteria
              </label>
              <textarea
                id="chief-objective"
                rows={3}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Describe scope, expected output, and safety boundaries..."
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs leading-relaxed text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="chief-project"
                  className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
                >
                  Target project
                </label>
                <select
                  id="chief-project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="chief-assignee"
                  className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
                >
                  Specialist target
                </label>
                <select
                  id="chief-assignee"
                  value={overrideAgentId}
                  onChange={(e) => setOverrideAgentId(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="auto">
                    Auto ({suggestion?.agentName ?? effectiveAgent?.name ?? 'Select'})
                  </option>
                  {state.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="chief-priority"
                  className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
                >
                  Priority
                </label>
                <select
                  id="chief-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'High' | 'Medium' | 'Low')}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            {effectiveAgent && (
              <div className="rounded-md border border-[#1F2330] bg-[#0D0E14] px-4 py-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[#E8EAF2]">
                    Route target: {effectiveAgent.name}{' '}
                    <span className="font-mono text-[#7F879E]">({effectiveAgent.model})</span>
                  </span>
                  {overrideAgentId === 'auto' && suggestion && (
                    <StatusText
                      tone={
                        suggestion.confidence === 'High'
                          ? 'success'
                          : suggestion.confidence === 'Medium'
                            ? 'info'
                            : 'muted'
                      }
                      label={`${suggestion.confidence} keyword match`}
                    />
                  )}
                </div>
                <p className="text-[#A4ABBF]">
                  {overrideAgentId !== 'auto'
                    ? `Manual override selected · Scope: ${effectiveAgent.permissionScope}`
                    : suggestion
                      ? suggestion.rationale
                      : 'Enter an objective above to compute a deterministic specialist match.'}
                </p>
                {!hasProjectAccess && selectedProject && (
                  <p className="flex items-start gap-1.5 text-[#D99B26] pt-1">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Permission check: {effectiveAgent.name} is restricted from{' '}
                      <strong>{selectedProject.name}</strong>. Submitting will record a Blocked
                      audit entry until project access is granted.
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#A4ABBF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={linkToTask}
                  onChange={(e) => setLinkToTask(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                />
                <span>Also add linked task to project backlog</span>
              </label>

              <PrimaryButton type="submit" disabled={dispatching}>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {!hasProjectAccess
                    ? 'Record blocked check'
                    : state.chiefAgent.requireApprovalForDelegation
                      ? 'Queue delegation (demo)'
                      : 'Dispatch dry-run (demo)'}
                </span>
              </PrimaryButton>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-[#D9534F]">
                {formError}
              </p>
            )}
          </form>
        </Panel>

        <Panel className="overflow-hidden">
          <PanelHeader
            title="Recent delegations"
            subtitle="Latest tasks dispatched or queued through Phantom Chief"
            action={
              <button
                type="button"
                onClick={onOpenDelegations}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#A297F9] hover:text-[#C0B7FB] cursor-pointer"
              >
                <span>View all ({state.delegations.length})</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            }
          />
          <ul className="divide-y divide-[#1F2330]">
            {recentDelegations.map((dlg) => {
              const target = state.agents.find((a) => a.id === dlg.targetAgentId);
              const proj = state.projects.find((p) => p.id === dlg.projectId);
              return (
                <li key={dlg.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#E8EAF2]">
                      {dlg.title}
                    </span>
                    <StatusText
                      tone={
                        dlg.status === 'Completed'
                          ? 'success'
                          : dlg.status === 'Simulated'
                            ? 'accent'
                            : dlg.status === 'Blocked'
                              ? 'danger'
                              : dlg.status === 'Queued'
                                ? 'info'
                                : 'muted'
                      }
                      label={dlg.status}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#7F879E]">
                    <span className="font-mono">{dlg.id}</span> · {target?.name ?? 'Removed agent'} ·{' '}
                    {proj?.name ?? 'Unknown project'} · {formatShortTimestamp(dlg.updatedAt)} · Demo simulated
                  </p>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <Panel className="xl:col-span-5 xl:sticky xl:top-0">
        <PanelHeader
          title="Chief Agent policy"
          subtitle="Controls orchestration rules, model slot, and safety gates"
        />
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="chief-status-select"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Orchestrator state
              </label>
              <select
                id="chief-status-select"
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value as ChiefAgentConfig['status'])}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              >
                <option value="Ready">Ready</option>
                <option value="Paused">Paused</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="chief-model-select"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Cloud model slot
              </label>
              <select
                id="chief-model-select"
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              >
                {liveModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="chief-routing-select"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Routing mode
              </label>
              <select
                id="chief-routing-select"
                value={draftRouting}
                onChange={(e) =>
                  setDraftRouting(e.target.value as ChiefAgentConfig['routingMode'])
                }
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              >
                <option value="Auto-recommend">Auto-recommend</option>
                <option value="Manual-only">Manual-only</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="chief-concurrency-input"
                className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
              >
                Max concurrent tasks
              </label>
              <input
                id="chief-concurrency-input"
                type="number"
                min={1}
                max={12}
                value={draftMaxConcurrent}
                onChange={(e) => setDraftMaxConcurrent(Number(e.target.value) || 1)}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs font-mono text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-2.5 text-xs text-[#E8EAF2] cursor-pointer">
              <input
                type="checkbox"
                checked={draftRequireApproval}
                onChange={(e) => setDraftRequireApproval(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
              />
              <span>
                Queue new delegations for approval
                <span className="block text-[11px] text-[#7F879E]">
                  Holds tasks in Queued state instead of immediately running dry-run simulation.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#E8EAF2] cursor-pointer">
              <input
                type="checkbox"
                checked={draftEnforcePerms}
                onChange={(e) => setDraftEnforcePerms(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
              />
              <span>
                Enforce specialist project permissions
                <span className="block text-[11px] text-[#7F879E]">
                  Blocks delegation if target agent is not permitted on the selected project.
                </span>
              </span>
            </label>
          </div>

          <div>
            <label
              htmlFor="chief-system-prompt"
              className="block text-xs font-medium text-[#A4ABBF] mb-1.5"
            >
              Chief custom instructions
            </label>
            <textarea
              id="chief-system-prompt"
              rows={5}
              value={draftPrompt}
              onChange={(e) => setDraftPrompt(e.target.value)}
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs leading-relaxed text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            />
          </div>

          <div className="rounded-md border border-[#1F2330] bg-[#0D0E14] px-3.5 py-2.5 text-[11px] text-[#7F879E] space-y-1">
            <p className="text-[#A4ABBF] font-medium">Orchestrator adapter</p>
            <p>{orchestrator.label}</p>
            <p>
              Mode: <span className="font-mono text-[#E8EAF2]">{orchestrator.mode}</span> · Live AI:{' '}
              <span className="text-[#D99B26]">{orchestrator.isLiveAi ? 'Yes' : 'No (dry-run only)'}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <SecondaryButton onClick={onOpenSpecialists}>Manage specialists</SecondaryButton>
            <PrimaryButton onClick={handleSaveChief}>Save Chief policy</PrimaryButton>
          </div>
        </div>
      </Panel>
    </div>
  );
}
