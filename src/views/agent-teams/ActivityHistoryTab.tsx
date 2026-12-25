import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { computeAgentMetrics, filterAgentExecutions } from '../../state/storeLogic';
import type { AgentExecutionOutcome } from '../../state/types';
import {
  EmptyState,
  Panel,
  PanelHeader,
  StatusText,
  formatShortTimestamp,
} from '../../components/ui';

export function ActivityHistoryTab() {
  const { state } = useWorkspace();
  const [agentFilter, setAgentFilter] = useState<string>('All');
  const [outcomeFilter, setOutcomeFilter] = useState<AgentExecutionOutcome | 'All'>('All');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(
    state.agentExecutions[0]?.id ?? null,
  );

  const metrics = useMemo(() => computeAgentMetrics(state), [state]);
  const filtered = useMemo(
    () =>
      filterAgentExecutions(state.agentExecutions, agentFilter, outcomeFilter, query),
    [state.agentExecutions, agentFilter, outcomeFilter, query],
  );

  const maxCompleted = useMemo(
    () => Math.max(1, ...state.agents.map((a) => a.tasksCompleted)),
    [state.agents],
  );

  const outcomeTone = (outcome: AgentExecutionOutcome) =>
    outcome === 'Completed'
      ? 'success'
      : outcome === 'Simulated'
        ? 'accent'
        : outcome === 'Blocked'
          ? 'danger'
          : outcome === 'Queued'
            ? 'info'
            : outcome === 'Config'
              ? 'warning'
              : 'muted';

  return (
    <div className="space-y-6">
      {/* Metrics strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-lg border border-[#1F2330] bg-[#1F2330]">
        <div className="min-w-0 bg-[#12141C] px-4 sm:px-5 py-4">
          <p className="text-xs text-[#7F879E]">Active specialists</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#E8EAF2]">
            {metrics.activeSpecialists}
            <span className="ml-1 text-xs font-normal text-[#7F879E]">
              / {metrics.totalSpecialists}
            </span>
          </p>
        </div>
        <div className="min-w-0 bg-[#12141C] px-4 sm:px-5 py-4">
          <p className="text-xs text-[#7F879E]">Open delegations</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#E8EAF2]">
            {metrics.openDelegations}
          </p>
        </div>
        <div className="min-w-0 bg-[#12141C] px-4 sm:px-5 py-4">
          <p className="text-xs text-[#7F879E]">Simulated dispatches</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#A297F9]">
            {metrics.simulatedRuns}
          </p>
        </div>
        <div className="min-w-0 bg-[#12141C] px-4 sm:px-5 py-4">
          <p className="text-xs text-[#7F879E]">Execution records</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#E8EAF2]">
            {metrics.totalExecutions}
          </p>
        </div>
      </div>

      {/* Activity monitor per specialist */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Agent activity monitor"
          subtitle="Demo completed baseline plus live delegation workload per specialist"
        />
        <ul className="divide-y divide-[#1F2330]">
          {state.agents.map((agent) => {
            const teamName =
              state.agentTeams.find((t) => t.id === agent.teamId)?.name ?? 'Unassigned';
            const openCount = state.delegations.filter(
              (d) =>
                d.targetAgentId === agent.id &&
                (d.status === 'Queued' || d.status === 'Simulated' || d.status === 'Blocked'),
            ).length;
            const barWidth = Math.round((agent.tasksCompleted / maxCompleted) * 100);

            return (
              <li key={agent.id} className="px-5 py-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-[13px] font-semibold text-[#E8EAF2]">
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
                      <span className="text-[11px] text-[#7F879E]">· {teamName}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#A4ABBF] truncate">
                      {agent.lastAction}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 text-[11px] font-mono tabular-nums text-[#A4ABBF]">
                    <span>{openCount} open</span>
                    <span className="text-[#E8EAF2]">{agent.tasksCompleted} done</span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1F2330]">
                  <div
                    className="h-full rounded-full bg-[#7C6EF2] transition-all duration-200"
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      {/* Execution history */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Execution & configuration history"
          subtitle="Click any record to inspect adapter source, skills snapshot, and MCP tool trace"
        />

        <div className="flex flex-col gap-3 border-b border-[#1F2330] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="max-w-full overflow-x-auto">
              <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#0D0E14] p-1">
                {(
                  ['All', 'Simulated', 'Queued', 'Completed', 'Blocked', 'Cancelled', 'Config'] as const
                ).map((out) => (
                  <button
                    key={out}
                    type="button"
                    onClick={() => setOutcomeFilter(out)}
                    className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                      outcomeFilter === out
                        ? 'bg-[#7C6EF2] text-white'
                        : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
                    }`}
                  >
                    {out}
                  </button>
                ))}
              </div>
            </div>

            <label htmlFor="history-agent-filter" className="sr-only">
              Filter history by specialist
            </label>
            <select
              id="history-agent-filter"
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-1.5 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              <option value="All">All specialists</option>
              {state.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative lg:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7F879E]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter history..."
              aria-label="Filter execution history"
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] pl-9 pr-3 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No execution records match filters"
            description="Adjust your specialist, outcome, or search filter."
          />
        ) : (
          <ul className="divide-y divide-[#1F2330]">
            {filtered.map((rec) => {
              const expanded = expandedId === rec.id;
              return (
                <li key={rec.id} className="bg-[#12141C]">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : rec.id)}
                    className="flex w-full items-start justify-between gap-4 px-5 py-3.5 text-left hover:bg-[#171A24] cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {expanded ? (
                        <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7F879E]" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7F879E]" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#E8EAF2]">
                          {rec.action}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7F879E]">
                          <span className="font-mono">{rec.id}</span> · {rec.agentName} ({rec.teamName}) ·{' '}
                          {rec.projectName} · {formatShortTimestamp(rec.timestamp)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="hidden sm:inline font-mono text-[11px] text-[#7F879E]">
                        {rec.duration}
                      </span>
                      <StatusText tone={outcomeTone(rec.outcome)} label={rec.outcome} />
                    </div>
                  </button>

                  {expanded && (
                    <div className="border-t border-[#1F2330] bg-[#0D0E14] px-5 py-3.5 pl-11 text-xs space-y-2">
                      <p className="text-[#A4ABBF] leading-relaxed">{rec.detail}</p>
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-[#7F879E]">
                        <span>
                          Adapter: <span className="text-[#E8EAF2]">{rec.adapterLabel}</span>
                        </span>
                        <span>
                          Actor: <span className="text-[#E8EAF2]">{rec.actor}</span>
                        </span>
                        <span>
                          Model: <span className="font-mono text-[#E8EAF2]">{rec.model}</span>
                        </span>
                        <span>
                          Skills:{' '}
                          <span className="text-[#E8EAF2]">
                            {rec.skillsUsed.length > 0 ? rec.skillsUsed.join(', ') : 'None'}
                          </span>
                        </span>
                        <span>
                          MCP tools:{' '}
                          <span className="font-mono text-[#E8EAF2]">
                            {rec.mcpToolsUsed.length > 0 ? rec.mcpToolsUsed.join(', ') : 'None'}
                          </span>
                        </span>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
