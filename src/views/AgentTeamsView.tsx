import { useState } from 'react';
import {
  Activity,
  Bot,
  Crown,
  GitBranch,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import { PageHeader, StatusText } from '../components/ui';
import { ChiefAgentTab } from './agent-teams/ChiefAgentTab';
import { SpecialistsTab } from './agent-teams/SpecialistsTab';
import { TeamsTab } from './agent-teams/TeamsTab';
import { DelegationsTab } from './agent-teams/DelegationsTab';
import { ActivityHistoryTab } from './agent-teams/ActivityHistoryTab';

type AgentTeamsTab =
  | 'chief'
  | 'specialists'
  | 'teams'
  | 'delegations'
  | 'activity';

export function AgentTeamsView() {
  const { state, orchestrator } = useWorkspace();
  const [activeTab, setActiveTab] = useState<AgentTeamsTab>('chief');

  const openDelegationsCount = state.delegations.filter(
    (d) => d.status === 'Queued' || d.status === 'Simulated' || d.status === 'Blocked',
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Teams"
        subtitle="Multi-agent orchestration across Phantom Chief, specialist creation, team permissions, MCP/skill assignment, task delegation, and execution history."
        demoNotice={`${orchestrator.label} — delegation runs are simulated dry-runs inside the browser sandbox; live reasoning happens only in Phantom Assistant.`}
        actions={
          <div className="flex items-center gap-3 text-xs text-[#7F879E]">
            <StatusText
              tone={state.chiefAgent.status === 'Ready' ? 'success' : 'warning'}
              label={`Chief: ${state.chiefAgent.status}`}
            />
            <span className="text-[#2B3042]" aria-hidden="true">|</span>
            <span className="tabular-nums">
              {state.agents.length} specialists · {state.agentTeams.length} teams
            </span>
          </div>
        }
      />

      {/* Module tabs */}
      <div className="max-w-full overflow-x-auto">
        <div
          role="tablist"
          aria-label="Agent Teams sections"
          className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1"
        >
          {(
            [
              { id: 'chief', label: 'Chief Agent', icon: Crown },
              { id: 'specialists', label: `Specialists (${state.agents.length})`, icon: Bot },
              { id: 'teams', label: `Teams (${state.agentTeams.length})`, icon: Users },
              {
                id: 'delegations',
                label: `Delegations (${openDelegationsCount})`,
                icon: GitBranch,
              },
              { id: 'activity', label: 'Activity & History', icon: Activity },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#7C6EF2] text-white'
                    : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'chief' && (
        <ChiefAgentTab
          onOpenDelegations={() => setActiveTab('delegations')}
          onOpenSpecialists={() => setActiveTab('specialists')}
        />
      )}
      {activeTab === 'specialists' && <SpecialistsTab />}
      {activeTab === 'teams' && <TeamsTab />}
      {activeTab === 'delegations' && <DelegationsTab />}
      {activeTab === 'activity' && <ActivityHistoryTab />}
    </div>
  );
}
