import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { validateTeamInput } from '../../state/storeLogic';
import type { AgentPermissionScope, AgentTeam } from '../../state/types';
import {
  EmptyState,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
} from '../../components/ui';

export function TeamsTab() {
  const { state, createTeam, patchTeam, removeTeam } = useWorkspace();
  const [selectedId, setSelectedId] = useState<string>(state.agentTeams[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedTeam =
    state.agentTeams.find((t) => t.id === selectedId) ?? state.agentTeams[0] ?? null;

  const [draftName, setDraftName] = useState(selectedTeam?.name ?? '');
  const [draftDesc, setDraftDesc] = useState(selectedTeam?.description ?? '');
  const [draftLeadId, setDraftLeadId] = useState(selectedTeam?.leadAgentId ?? '');
  const [draftMembers, setDraftMembers] = useState<string[]>(
    selectedTeam?.memberAgentIds ?? [],
  );
  const [draftScope, setDraftScope] = useState<AgentPermissionScope>(
    selectedTeam?.defaultScope ?? 'Approval required',
  );
  const [draftProjects, setDraftProjects] = useState<string[]>(
    selectedTeam?.allowedProjectIds ?? [],
  );

  const loadTeamIntoForm = (team: AgentTeam) => {
    setCreating(false);
    setConfirmDeleteId(null);
    setFormError(null);
    setSelectedId(team.id);
    setDraftName(team.name);
    setDraftDesc(team.description);
    setDraftLeadId(team.leadAgentId);
    setDraftMembers([...team.memberAgentIds]);
    setDraftScope(team.defaultScope);
    setDraftProjects([...team.allowedProjectIds]);
  };

  const startNewTeam = () => {
    setCreating(true);
    setConfirmDeleteId(null);
    setFormError(null);
    setDraftName('');
    setDraftDesc('');
    setDraftLeadId(state.agents[0]?.id ?? '');
    setDraftMembers(state.agents[0] ? [state.agents[0].id] : []);
    setDraftScope('Approval required');
    setDraftProjects(state.projects[0] ? [state.projects[0].id] : []);
  };

  const toggleMember = (agentId: string) => {
    setDraftMembers((prev) => {
      const exists = prev.includes(agentId);
      const next = exists ? prev.filter((id) => id !== agentId) : [...prev, agentId];
      if (exists && draftLeadId === agentId) {
        setDraftLeadId(next[0] ?? '');
      }
      return next;
    });
  };

  const toggleProject = (projectId: string) => {
    setDraftProjects((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId],
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const payload = {
      name: draftName,
      description: draftDesc,
      leadAgentId: draftLeadId,
      memberAgentIds: draftMembers,
      defaultScope: draftScope,
      allowedProjectIds: draftProjects,
    };

    const validation = validateTeamInput(
      payload,
      state.agentTeams,
      creating ? undefined : selectedTeam?.id,
    );
    if (!validation.valid) {
      setFormError(validation.error ?? 'Invalid team configuration.');
      return;
    }

    if (creating) {
      const newId = createTeam(payload);
      setCreating(false);
      setSelectedId(newId);
    } else if (selectedTeam) {
      patchTeam(selectedTeam.id, {
        name: draftName.trim(),
        description: draftDesc.trim(),
        leadAgentId: draftLeadId,
        memberAgentIds: draftMembers,
        defaultScope: draftScope,
        allowedProjectIds: draftProjects,
      });
    }
  };

  const handleDelete = (teamId: string) => {
    removeTeam(teamId);
    setConfirmDeleteId(null);
    const next = state.agentTeams.find((t) => t.id !== teamId);
    if (next) loadTeamIntoForm(next);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
      <Panel className="xl:col-span-5 overflow-hidden">
        <PanelHeader
          title="Specialist teams"
          subtitle={`${state.agentTeams.length} configured squads`}
          action={
            <SecondaryButton onClick={startNewTeam} className="px-3 py-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New team</span>
            </SecondaryButton>
          }
        />
        {state.agentTeams.length === 0 ? (
          <EmptyState
            title="No teams created"
            description="Create a specialist team to group agents, leads, and default project scope."
          />
        ) : (
          <ul className="divide-y divide-[#1F2330]">
            {state.agentTeams.map((team) => {
              const isSelected = !creating && team.id === selectedTeam?.id;
              const lead = state.agents.find((a) => a.id === team.leadAgentId);
              return (
                <li
                  key={team.id}
                  className={`transition-colors ${
                    isSelected ? 'bg-[#7C6EF2]/10' : 'hover:bg-[#171A24]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadTeamIntoForm(team)}
                    className="w-full px-5 py-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#E8EAF2]">
                        {team.name}
                      </span>
                      <span className="text-[11px] text-[#7F879E] tabular-nums">
                        {team.memberAgentIds.length} member{team.memberAgentIds.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#A4ABBF] line-clamp-2">
                      {team.description}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#7F879E]">
                      Lead: {lead?.name ?? 'Unassigned'} · {team.defaultScope} ·{' '}
                      {team.allowedProjectIds.length} projects
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel className="xl:col-span-7 xl:sticky xl:top-0">
        <PanelHeader
          title={creating ? 'Create team' : selectedTeam ? `Edit ${selectedTeam.name}` : 'Team configuration'}
          subtitle="Assign a lead specialist, team members, default scope, and project access boundaries"
          action={
            creating ? (
              <SecondaryButton
                onClick={() => {
                  setCreating(false);
                  if (selectedTeam) loadTeamIntoForm(selectedTeam);
                }}
                className="px-2.5 py-1.5"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </SecondaryButton>
            ) : selectedTeam ? (
              confirmDeleteId === selectedTeam.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedTeam.id)}
                    className="rounded border border-[#D9534F]/50 bg-[#D9534F]/15 px-2.5 py-1 text-[11px] font-medium text-[#D9534F] hover:bg-[#D9534F]/25 cursor-pointer"
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-1 text-[11px] text-[#A4ABBF] hover:text-[#E8EAF2] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedTeam.id)}
                  aria-label={`Delete team ${selectedTeam.name}`}
                  className="rounded-md border border-[#2B3042] p-1.5 text-[#7F879E] hover:border-[#D9534F]/50 hover:text-[#D9534F] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )
            ) : null
          }
        />

        {(creating || selectedTeam) && (
          <form onSubmit={handleSave} className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="team-name-input" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Team name *
                </label>
                <input
                  id="team-name-input"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="e.g. Red Team Mobile"
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="team-scope-select" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Default permission ceiling
                </label>
                <select
                  id="team-scope-select"
                  value={draftScope}
                  onChange={(e) => setDraftScope(e.target.value as AgentPermissionScope)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="Read-only">Read-only</option>
                  <option value="Approval required">Approval required</option>
                  <option value="Workspace write">Workspace write</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="team-desc-input" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Description
              </label>
              <textarea
                id="team-desc-input"
                rows={2}
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="Responsibilities and verification focus..."
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="team-lead-select" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Team lead
              </label>
              <select
                id="team-lead-select"
                value={draftLeadId}
                onChange={(e) => {
                  const id = e.target.value;
                  setDraftLeadId(id);
                  if (id && !draftMembers.includes(id)) {
                    setDraftMembers((prev) => [...prev, id]);
                  }
                }}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              >
                <option value="">No lead assigned</option>
                {state.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.role}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="text-xs font-medium text-[#A4ABBF] mb-2">Specialist members</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {state.agents.map((agent) => {
                  const checked = draftMembers.includes(agent.id);
                  return (
                    <label
                      key={agent.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-[#1F2330] bg-[#0D0E14] px-3 py-2 text-xs cursor-pointer hover:border-[#2B3042]"
                    >
                      <span className="text-[#E8EAF2] truncate">
                        {agent.name}{' '}
                        <span className="text-[11px] text-[#7F879E]">({agent.status})</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(agent.id)}
                        aria-label={`Include ${agent.name} in team`}
                        className="h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-[#A4ABBF] mb-2">Team project scope</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {state.projects.map((project) => {
                  const checked = draftProjects.includes(project.id);
                  return (
                    <label
                      key={project.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-[#1F2330] bg-[#0D0E14] px-3 py-2 text-xs cursor-pointer hover:border-[#2B3042]"
                    >
                      <span className="text-[#E8EAF2] truncate">{project.name}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProject(project.id)}
                        aria-label={`Scope team to ${project.name}`}
                        className="h-3.5 w-3.5 rounded border-[#2B3042] bg-[#0A0B0F] accent-[#7C6EF2]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-[#D9534F]">
                {formError}
              </p>
            )}

            <div className="flex justify-end pt-1">
              <PrimaryButton type="submit">
                {creating ? 'Create team' : 'Save team'}
              </PrimaryButton>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
