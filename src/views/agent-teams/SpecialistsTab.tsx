import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { validateSpecialistInput } from '../../state/storeLogic';
import type { AgentPermissionScope, AgentProfile, ProjectAccessMode } from '../../state/types';
import {
  EmptyState,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../../components/ui';

type InspectorTab = 'profile' | 'permissions' | 'capabilities';

export function SpecialistsTab() {
  const {
    state,
    patchAgent,
    createSpecialist,
    removeSpecialist,
    toggleAgentProjectAccess,
    toggleAgentMcpTool,
    toggleSkillAgentAssignment,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('All');
  const [selectedId, setSelectedId] = useState<string>(state.agents[0]?.id ?? '');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('profile');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create specialist form state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newSpecialty, setNewSpecialty] = useState('');
  const [newTeamId, setNewTeamId] = useState<string>(state.agentTeams[0]?.id ?? '');
  const [newModel, setNewModel] = useState('gemini-helium');
  const [newScope, setNewScope] = useState<AgentPermissionScope>('Approval required');
  const [newAccessMode, setNewAccessMode] = useState<ProjectAccessMode>('Restricted');
  const [newAllowedProjects, setNewAllowedProjects] = useState<string[]>(
    state.projects[0] ? [state.projects[0].id] : [],
  );
  const [newPrompt, setNewPrompt] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const selectedAgent =
    state.agents.find((a) => a.id === selectedId) ?? state.agents[0] ?? null;

  const [draftName, setDraftName] = useState(selectedAgent?.name ?? '');
  const [draftRole, setDraftRole] = useState(selectedAgent?.role ?? '');
  const [draftSpecialty, setDraftSpecialty] = useState(selectedAgent?.specialty ?? '');
  const [draftTeamId, setDraftTeamId] = useState(selectedAgent?.teamId ?? '');
  const [draftModel, setDraftModel] = useState(selectedAgent?.model ?? 'gemini-helium');
  const [draftScope, setDraftScope] = useState<AgentPermissionScope>(
    selectedAgent?.permissionScope ?? 'Approval required',
  );
  const [draftPrompt, setDraftPrompt] = useState(selectedAgent?.systemPrompt ?? '');

  const liveModels = useMemo(
    () => state.models.filter((m) => m.liveAvailability === 'Server-side live'),
    [state.models],
  );

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.agents.filter((agent) => {
      if (teamFilter === 'Unassigned' && agent.teamId) return false;
      if (teamFilter !== 'All' && teamFilter !== 'Unassigned' && agent.teamId !== teamFilter) {
        return false;
      }
      if (q) {
        const hay = `${agent.name} ${agent.role} ${agent.specialty} ${agent.model}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.agents, teamFilter, query]);

  const selectAgent = (agent: AgentProfile) => {
    setSelectedId(agent.id);
    setConfirmDeleteId(null);
    setDraftName(agent.name);
    setDraftRole(agent.role);
    setDraftSpecialty(agent.specialty);
    setDraftTeamId(agent.teamId ?? '');
    setDraftModel(agent.model);
    setDraftScope(agent.permissionScope);
    setDraftPrompt(agent.systemPrompt);
  };

  const handleSaveProfile = () => {
    if (!selectedAgent) return;
    patchAgent(selectedAgent.id, {
      name: draftName.trim() || selectedAgent.name,
      role: draftRole.trim() || selectedAgent.role,
      specialty: draftSpecialty.trim() || selectedAgent.specialty,
      teamId: draftTeamId || undefined,
      model: draftModel,
      permissionScope: draftScope,
      systemPrompt: draftPrompt.trim() || selectedAgent.systemPrompt,
    });
  };

  const handleCycleStatus = (agent: AgentProfile) => {
    const next: AgentProfile['status'] =
      agent.status === 'Active' ? 'Idle' : agent.status === 'Idle' ? 'Disabled' : 'Active';
    patchAgent(agent.id, { status: next });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const input = {
      name: newName,
      role: newRole,
      specialty: newSpecialty,
      teamId: newTeamId || undefined,
      model: newModel,
      permissionScope: newScope,
      projectAccessMode: newAccessMode,
      allowedProjectIds: newAllowedProjects,
      systemPrompt: newPrompt,
    };
    const check = validateSpecialistInput(input, state.agents);
    if (!check.valid) {
      setCreateError(check.error ?? 'Check required fields.');
      return;
    }

    const createdId = createSpecialist(input);
    setShowCreate(false);
    setSelectedId(createdId);
    setDraftName(newName.trim());
    setDraftRole(newRole.trim());
    setDraftSpecialty(newSpecialty.trim());
    setDraftTeamId(newTeamId);
    setDraftModel(newModel);
    setDraftScope(newScope);
    setDraftPrompt(newPrompt.trim());
    setInspectorTab('profile');
    setNewName('');
    setNewRole('');
    setNewSpecialty('');
    setNewPrompt('');
    setNewAccessMode('Restricted');
    setNewAllowedProjects(state.projects[0] ? [state.projects[0].id] : []);
  };

  const handleDeleteAgent = (agentId: string) => {
    removeSpecialist(agentId);
    setConfirmDeleteId(null);
    const remaining = state.agents.find((a) => a.id !== agentId);
    if (remaining) selectAgent(remaining);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7F879E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter specialists..."
              aria-label="Filter specialist agents"
              className="w-full rounded-md border border-[#2B3042] bg-[#12141C] pl-9 pr-3 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
            />
          </div>

          <label htmlFor="specialist-team-filter" className="sr-only">
            Filter by team
          </label>
          <select
            id="specialist-team-filter"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="rounded-md border border-[#2B3042] bg-[#12141C] px-3 py-1.5 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
          >
            <option value="All">All teams</option>
            {state.agentTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
            <option value="Unassigned">Unassigned</option>
          </select>
        </div>

        <PrimaryButton onClick={() => setShowCreate((prev) => !prev)}>
          {showCreate ? (
            <>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Close form</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New specialist</span>
            </>
          )}
        </PrimaryButton>
      </div>

      {/* Create Specialist form */}
      {showCreate && (
        <Panel>
          <PanelHeader
            title="Create specialist agent"
            subtitle="Registered specialists persist locally and appear immediately in Assistant, Projects, and Skills Library"
          />
          <form onSubmit={handleCreateSubmit} className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="new-agent-name" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Name *
                </label>
                <input
                  id="new-agent-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Cryptanalyst"
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="new-agent-role" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Role title *
                </label>
                <input
                  id="new-agent-role"
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="e.g. TLS & Keystore Reviewer"
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="new-agent-team" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Assigned team
                </label>
                <select
                  id="new-agent-team"
                  value={newTeamId}
                  onChange={(e) => setNewTeamId(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {state.agentTeams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-agent-model" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Cloud model slot
                </label>
                <select
                  id="new-agent-model"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <label htmlFor="new-agent-specialty" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Specialty keywords *
                </label>
                <input
                  id="new-agent-specialty"
                  type="text"
                  value={newSpecialty}
                  onChange={(e) => setNewSpecialty(e.target.value)}
                  placeholder="e.g. TLS pinning, certificate chains, Android Keystore"
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="new-agent-scope" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Permission scope
                </label>
                <select
                  id="new-agent-scope"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value as AgentPermissionScope)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="Read-only">Read-only</option>
                  <option value="Approval required">Approval required</option>
                  <option value="Workspace write">Workspace write</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="new-agent-prompt" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Custom system instruction *
              </label>
              <textarea
                id="new-agent-prompt"
                rows={3}
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                placeholder="Define reasoning rules, evidence requirements, and safety constraints..."
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs leading-relaxed text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#A4ABBF]">
                <span className="font-medium">Project permissions:</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="new-project-access"
                    checked={newAccessMode === 'All'}
                    onChange={() => setNewAccessMode('All')}
                    className="accent-[#7C6EF2]"
                  />
                  <span>All projects</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="new-project-access"
                    checked={newAccessMode === 'Restricted'}
                    onChange={() => setNewAccessMode('Restricted')}
                    className="accent-[#7C6EF2]"
                  />
                  <span>Restricted list</span>
                </label>
              </div>
              {newAccessMode === 'Restricted' && (
                <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                  {state.projects.map((p) => (
                    <label key={p.id} className="inline-flex items-center gap-2 text-xs text-[#E8EAF2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newAllowedProjects.includes(p.id)}
                        onChange={() =>
                          setNewAllowedProjects((prev) =>
                            prev.includes(p.id)
                              ? prev.filter((id) => id !== p.id)
                              : [...prev, p.id],
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                      />
                      <span>{p.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {createError && (
              <p role="alert" className="text-xs text-[#D9534F]">
                {createError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <SecondaryButton onClick={() => setShowCreate(false)}>Cancel</SecondaryButton>
              <PrimaryButton type="submit">Create specialist</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {/* Main split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <Panel className="xl:col-span-7 overflow-hidden">
          <PanelHeader
            title="Specialist roster"
            subtitle={`${filteredAgents.length} of ${state.agents.length} agents shown`}
          />
          {filteredAgents.length === 0 ? (
            <EmptyState
              title="No specialists match filters"
              description="Try clearing your search query or switching to All teams."
            />
          ) : (
            <ul className="divide-y divide-[#1F2330]">
              {filteredAgents.map((agent) => {
                const isSelected = agent.id === selectedAgent?.id;
                const teamName =
                  state.agentTeams.find((t) => t.id === agent.teamId)?.name ?? 'Unassigned';
                const skillCount = state.skills.filter((s) =>
                  s.assignedAgentIds.includes(agent.id),
                ).length;
                const mcpCount = agent.assignedMcpTools?.length ?? 0;
                const projectSummary =
                  agent.projectAccessMode === 'All'
                    ? 'All projects'
                    : `${agent.allowedProjectIds?.length ?? 0} project${(agent.allowedProjectIds?.length ?? 0) === 1 ? '' : 's'}`;

                return (
                  <li
                    key={agent.id}
                    className={`flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                      isSelected ? 'bg-[#7C6EF2]/10' : 'hover:bg-[#171A24]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectAgent(agent)}
                      className="min-w-0 flex-1 text-left cursor-pointer rounded"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-sm font-semibold text-[#E8EAF2]">
                          {agent.name}
                        </span>
                        <StatusText
                          tone={
                            agent.status === 'Active'
                              ? 'success'
                              : agent.status === 'Idle'
                                ? 'info'
                                : 'muted'
                          }
                          label={agent.status}
                        />
                        <span className="text-[11px] font-mono text-[#7F879E]">
                          · {agent.model}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#A4ABBF]">
                        {agent.role} · <span className="text-[#7F879E]">{teamName}</span>
                      </p>
                      <p className="mt-1 text-[11px] text-[#7F879E]">
                        {agent.permissionScope} · {projectSummary} · {skillCount} skill
                        {skillCount === 1 ? '' : 's'} · {mcpCount} MCP tool
                        {mcpCount === 1 ? '' : 's'}
                      </p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <SecondaryButton
                        onClick={() => handleCycleStatus(agent)}
                        ariaLabel={`Cycle status for ${agent.name}`}
                        className="px-3 py-1.5"
                      >
                        Cycle status
                      </SecondaryButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {selectedAgent && (
          <Panel className="xl:col-span-5 xl:sticky xl:top-0 overflow-hidden">
            <PanelHeader
              title={`Configure ${selectedAgent.name}`}
              subtitle={selectedAgent.isDemo ? 'Demo specialist · changes persist locally' : 'Custom specialist · persisted locally'}
              action={
                confirmDeleteId === selectedAgent.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDeleteAgent(selectedAgent.id)}
                      className="rounded border border-[#D9534F]/50 bg-[#D9534F]/15 px-2.5 py-1 text-[11px] font-medium text-[#D9534F] hover:bg-[#D9534F]/25 cursor-pointer"
                    >
                      Confirm remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded px-2 py-1 text-[11px] text-[#A4ABBF] hover:text-[#E8EAF2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedAgent.id)}
                    aria-label={`Remove specialist ${selectedAgent.name}`}
                    className="rounded-md border border-[#2B3042] p-1.5 text-[#7F879E] hover:border-[#D9534F]/50 hover:text-[#D9534F] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )
              }
            />

            {/* Inspector sub-tabs */}
            <div className="border-b border-[#1F2330] px-5 pt-3 overflow-x-auto">
              <div
                role="tablist"
                aria-label="Specialist configuration sections"
                className="flex items-center gap-4 min-w-max"
              >
                {(
                  [
                    { id: 'profile', label: 'Profile & Prompt' },
                    { id: 'permissions', label: 'Project Permissions' },
                    { id: 'capabilities', label: 'Skills & MCP' },
                  ] as const
                ).map((tab) => {
                  const active = inspectorTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setInspectorTab(tab.id)}
                      className={`border-b-2 pb-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#7C6EF2] text-[#E8EAF2]'
                          : 'border-transparent text-[#7F879E] hover:text-[#E8EAF2]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {inspectorTab === 'profile' && (
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="agent-name-input" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                      Name
                    </label>
                    <input
                      id="agent-name-input"
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="agent-team-select" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                      Team
                    </label>
                    <select
                      id="agent-team-select"
                      value={draftTeamId}
                      onChange={(e) => setDraftTeamId(e.target.value)}
                      className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                    >
                      <option value="">Unassigned</option>
                      {state.agentTeams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="agent-role-input" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                    Role title
                  </label>
                  <input
                    id="agent-role-input"
                    type="text"
                    value={draftRole}
                    onChange={(e) => setDraftRole(e.target.value)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="agent-specialty-input" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                    Specialty & routing keywords
                  </label>
                  <input
                    id="agent-specialty-input"
                    type="text"
                    value={draftSpecialty}
                    onChange={(e) => setDraftSpecialty(e.target.value)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="agent-model-select" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                      Default cloud model
                    </label>
                    <select
                      id="agent-model-select"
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
                  <div>
                    <label htmlFor="agent-scope-select" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                      Permission scope
                    </label>
                    <select
                      id="agent-scope-select"
                      value={draftScope}
                      onChange={(e) =>
                        setDraftScope(e.target.value as AgentPermissionScope)
                      }
                      className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                    >
                      <option value="Read-only">Read-only</option>
                      <option value="Workspace write">Workspace write</option>
                      <option value="Approval required">Approval required</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="agent-system-prompt" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                    Custom system instruction
                  </label>
                  <textarea
                    id="agent-system-prompt"
                    rows={4}
                    value={draftPrompt}
                    onChange={(e) => setDraftPrompt(e.target.value)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs leading-relaxed text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <PrimaryButton onClick={handleSaveProfile}>Save configuration</PrimaryButton>
                </div>
              </div>
            )}

            {inspectorTab === 'permissions' && (
              <div className="space-y-4 p-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#A4ABBF]">Project access mode</p>
                  <div className="flex flex-wrap gap-4 text-xs text-[#E8EAF2]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name={`access-mode-${selectedAgent.id}`}
                        checked={selectedAgent.projectAccessMode === 'All'}
                        onChange={() =>
                          patchAgent(selectedAgent.id, {
                            projectAccessMode: 'All',
                            allowedProjectIds: state.projects.map((p) => p.id),
                          })
                        }
                        className="accent-[#7C6EF2]"
                      />
                      <span>All workspace projects</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name={`access-mode-${selectedAgent.id}`}
                        checked={selectedAgent.projectAccessMode !== 'All'}
                        onChange={() =>
                          patchAgent(selectedAgent.id, {
                            projectAccessMode: 'Restricted',
                            allowedProjectIds: selectedAgent.allowedProjectIds ?? [],
                          })
                        }
                        className="accent-[#7C6EF2]"
                      />
                      <span>Restricted allowlist</span>
                    </label>
                  </div>
                </div>

                <div className="divide-y divide-[#1F2330] rounded-md border border-[#1F2330]">
                  {state.projects.map((project) => {
                    const allowed =
                      selectedAgent.projectAccessMode === 'All' ||
                      (selectedAgent.allowedProjectIds ?? []).includes(project.id);
                    return (
                      <label
                        key={project.id}
                        className="flex items-start justify-between gap-3 px-4 py-3 text-xs cursor-pointer hover:bg-[#171A24]"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#E8EAF2]">{project.name}</p>
                          <p className="text-[11px] text-[#7F879E]">
                            {project.category} · {project.status}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={allowed}
                          disabled={selectedAgent.projectAccessMode === 'All'}
                          onChange={() =>
                            toggleAgentProjectAccess(selectedAgent.id, project.id)
                          }
                          aria-label={`Allow ${selectedAgent.name} on ${project.name}`}
                          className="mt-0.5 h-4 w-4 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2] disabled:opacity-50"
                        />
                      </label>
                    );
                  })}
                </div>

                <p className="text-[11px] text-[#7F879E]">
                  Changes apply immediately to Chief Agent permission checks. Enforcement is currently{' '}
                  <span className="text-[#E8EAF2]">
                    {state.chiefAgent.enforceProjectPermissions ? 'enabled' : 'disabled'}
                  </span>{' '}
                  in Chief policy.
                </p>
              </div>
            )}

            {inspectorTab === 'capabilities' && (
              <div className="space-y-5 p-5 max-h-[540px] overflow-y-auto">
                <div>
                  <p className="text-xs font-semibold text-[#E8EAF2] mb-1">
                    Assigned skills
                  </p>
                  <p className="text-[11px] text-[#7F879E] mb-3">
                    Synced live with Skills Library.
                  </p>
                  <ul className="divide-y divide-[#1F2330] rounded-md border border-[#1F2330]">
                    {state.skills.map((skill) => {
                      const assigned = skill.assignedAgentIds.includes(selectedAgent.id);
                      return (
                        <li key={skill.id}>
                          <label className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-[#171A24]">
                            <div className="min-w-0">
                              <p className="font-medium text-[#E8EAF2]">
                                {skill.name}
                                {!skill.enabled && (
                                  <span className="ml-2 text-[10px] text-[#D99B26]">
                                    Disabled in library
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#7F879E]">{skill.category}</p>
                            </div>
                            <input
                              type="checkbox"
                              checked={assigned}
                              onChange={() =>
                                toggleSkillAgentAssignment(skill.id, selectedAgent.id)
                              }
                              aria-label={`Assign skill ${skill.name} to ${selectedAgent.name}`}
                              className="mt-0.5 h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                            />
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#E8EAF2] mb-1">
                    MCP tool access (planned bridges)
                  </p>
                  <p className="text-[11px] text-[#7F879E] mb-3">
                    All local MCP servers are disconnected in browser preview. Assignments record intended policy for Fedora Tauri 2.
                  </p>
                  <div className="space-y-3">
                    {state.mcpServers.map((server) => (
                      <div key={server.id} className="rounded-md border border-[#1F2330] overflow-hidden">
                        <div className="flex items-center justify-between bg-[#0D0E14] px-3.5 py-2 text-[11px]">
                          <span className="font-medium text-[#E8EAF2]">{server.name}</span>
                          <span className="text-[#7F879E]">{server.connectionState}</span>
                        </div>
                        <ul className="divide-y divide-[#1F2330]">
                          {server.tools.map((tool) => {
                            const key = `${server.id}:${tool.name}`;
                            const assigned = (selectedAgent.assignedMcpTools ?? []).includes(key);
                            return (
                              <li key={key}>
                                <label className="flex items-start justify-between gap-3 px-3.5 py-2 text-xs cursor-pointer hover:bg-[#171A24]">
                                  <div className="min-w-0">
                                    <p className="font-mono text-[11px] text-[#E8EAF2]">
                                      {tool.name}
                                    </p>
                                    <p className="text-[11px] text-[#7F879E]">
                                      {tool.description} · Policy:{' '}
                                      <span
                                        className={
                                          tool.permission === 'Allow'
                                            ? 'text-[#2EB872]'
                                            : tool.permission === 'Ask'
                                              ? 'text-[#D99B26]'
                                              : 'text-[#D9534F]'
                                        }
                                      >
                                        {tool.permission}
                                      </span>
                                    </p>
                                  </div>
                                  <input
                                    type="checkbox"
                                    checked={assigned}
                                    onChange={() =>
                                      toggleAgentMcpTool(selectedAgent.id, server.id, tool.name)
                                    }
                                    aria-label={`Assign MCP tool ${tool.name} to ${selectedAgent.name}`}
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                                  />
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
