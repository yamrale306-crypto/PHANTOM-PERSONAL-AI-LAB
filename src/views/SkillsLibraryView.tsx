import { useState } from 'react';
import { useWorkspace } from '../state/WorkspaceContext';
import { PageHeader, Panel, PanelHeader, StatusText } from '../components/ui';

export function SkillsLibraryView() {
  const { state, toggleSkillEnabled, toggleSkillAgentAssignment } = useWorkspace();
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  const categories = ['All', ...Array.from(new Set(state.skills.map((s) => s.category)))];
  const visible = state.skills.filter(
    (s) => categoryFilter === 'All' || s.category === categoryFilter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills Library"
        subtitle="Enable reusable engineering and analysis playbooks and assign them to specialist agents."
        demoNotice="Demo library entries — toggle states and agent assignments persist locally."
      />

      <div className="max-w-full overflow-x-auto">
        <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#7C6EF2] text-white'
                  : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Playbook catalogue"
          subtitle={`${visible.length} skills shown`}
        />
        <ul className="divide-y divide-[#1F2330]">
          {visible.map((skill) => (
            <li
              key={skill.id}
              className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h2 className="text-sm font-semibold text-[#E8EAF2]">{skill.name}</h2>
                  <span className="text-[11px] text-[#7F879E]">{skill.category}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#A4ABBF] max-w-2xl">
                  {skill.description}
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:justify-end shrink-0">
                <div
                  role="group"
                  aria-label={`Assign agents to ${skill.name}`}
                  className="flex flex-wrap items-center gap-1 rounded-md border border-[#1F2330] bg-[#0A0B0F] p-0.5"
                >
                  {state.agents.map((agent) => {
                    const assigned = skill.assignedAgentIds.includes(agent.id);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        aria-pressed={assigned}
                        onClick={() => toggleSkillAgentAssignment(skill.id, agent.id)}
                        className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                          assigned
                            ? 'bg-[#7C6EF2]/20 text-[#E8EAF2]'
                            : 'text-[#7F879E] hover:text-[#E8EAF2]'
                        }`}
                      >
                        {agent.name}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-pressed={skill.enabled}
                  onClick={() => toggleSkillEnabled(skill.id)}
                  className="w-20 rounded-md border border-[#2B3042] bg-[#171A24] px-2.5 py-1.5 text-center cursor-pointer transition-colors hover:bg-[#1E2230] shrink-0"
                >
                  <StatusText
                    tone={skill.enabled ? 'success' : 'muted'}
                    label={skill.enabled ? 'Enabled' : 'Disabled'}
                  />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
