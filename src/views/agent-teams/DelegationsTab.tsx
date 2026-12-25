import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { DelegationStatus } from '../../state/types';
import {
  EmptyState,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../../components/ui';

export function DelegationsTab() {
  const { state, orchestrator, setDelegationStatus } = useWorkspace();
  const [statusFilter, setStatusFilter] = useState<DelegationStatus | 'All'>('All');
  const [agentFilter, setAgentFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(state.delegations[0]?.id ?? '');
  const [noteInput, setNoteInput] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.delegations.filter((dlg) => {
      if (statusFilter !== 'All' && dlg.status !== statusFilter) return false;
      if (agentFilter !== 'All' && dlg.targetAgentId !== agentFilter) return false;
      if (q) {
        const hay = `${dlg.id} ${dlg.title} ${dlg.objective} ${dlg.requestedBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.delegations, statusFilter, agentFilter, query]);

  const selected =
    filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  const statusTone = (status: DelegationStatus) =>
    status === 'Completed'
      ? 'success'
      : status === 'Simulated'
        ? 'accent'
        : status === 'Blocked'
          ? 'danger'
          : status === 'Queued'
            ? 'info'
            : 'muted';

  const handleTransition = async (delegationId: string, nextStatus: DelegationStatus) => {
    let note = noteInput.trim() || undefined;
    if (nextStatus === 'Cancelled' && !note) {
      const result = await orchestrator.cancelDelegation(delegationId);
      note = result.note;
    }
    setDelegationStatus(delegationId, nextStatus, note);
    setNoteInput('');
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="max-w-full overflow-x-auto">
            <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1">
              {(['All', 'Queued', 'Simulated', 'Completed', 'Blocked', 'Cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-[#7C6EF2] text-white'
                        : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
                    }`}
                  >
                    {st}
                  </button>
                ),
              )}
            </div>
          </div>

          <label htmlFor="delegation-agent-filter" className="sr-only">
            Filter by specialist
          </label>
          <select
            id="delegation-agent-filter"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="rounded-md border border-[#2B3042] bg-[#12141C] px-3 py-1.5 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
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
            placeholder="Search delegations..."
            aria-label="Search delegations"
            className="w-full rounded-md border border-[#2B3042] bg-[#12141C] pl-9 pr-3 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <Panel className="xl:col-span-7 overflow-hidden">
          <PanelHeader
            title="Delegation queue"
            subtitle={`${filtered.length} delegation${filtered.length === 1 ? '' : 's'} shown · Dry-run adapter records`}
          />
          {filtered.length === 0 ? (
            <EmptyState
              title="No delegations match filters"
              description="Delegate a new objective from the Chief Agent tab or clear your active filters."
            />
          ) : (
            <ul className="divide-y divide-[#1F2330]">
              {filtered.map((dlg) => {
                const isSelected = dlg.id === selected?.id;
                const agent = state.agents.find((a) => a.id === dlg.targetAgentId);
                const project = state.projects.find((p) => p.id === dlg.projectId);
                return (
                  <li
                    key={dlg.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#7C6EF2]/10' : 'hover:bg-[#171A24]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(dlg.id)}
                      className="w-full px-5 py-4 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#E8EAF2]">
                          {dlg.title}
                        </span>
                        <StatusText tone={statusTone(dlg.status)} label={dlg.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#A4ABBF] line-clamp-2">
                        {dlg.objective}
                      </p>
                      <p className="mt-1.5 text-[11px] text-[#7F879E]">
                        <span className="font-mono">{dlg.id}</span> · {agent?.name ?? 'Removed agent'} ·{' '}
                        {project?.name ?? 'Unknown project'} · {dlg.priority} priority ·{' '}
                        {formatShortTimestamp(dlg.updatedAt)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {selected && (
          <Panel className="xl:col-span-5 xl:sticky xl:top-0">
            <PanelHeader
              title={selected.id}
              subtitle={`${selected.executionMode === 'demo-simulated' ? 'Demo simulated adapter record' : 'Live adapter record'}`}
              action={<StatusText tone={statusTone(selected.status)} label={selected.status} />}
            />
            <div className="space-y-4 p-5 text-xs">
              <div>
                <p className="text-sm font-semibold text-[#E8EAF2]">{selected.title}</p>
                <p className="mt-1 leading-relaxed text-[#A4ABBF]">{selected.objective}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-md border border-[#1F2330] bg-[#0D0E14] p-3 text-[11px]">
                <div>
                  <p className="text-[#7F879E]">Requested by</p>
                  <p className="mt-0.5 text-[#E8EAF2]">{selected.requestedBy}</p>
                </div>
                <div>
                  <p className="text-[#7F879E]">Model slot</p>
                  <p className="mt-0.5 font-mono text-[#E8EAF2]">{selected.modelAssigned}</p>
                </div>
                <div>
                  <p className="text-[#7F879E]">Skills snapshot</p>
                  <p className="mt-0.5 text-[#E8EAF2]">
                    {selected.skillsSnapshot.length > 0
                      ? selected.skillsSnapshot.join(', ')
                      : 'None'}
                  </p>
                </div>
                <div>
                  <p className="text-[#7F879E]">MCP tools</p>
                  <p className="mt-0.5 font-mono text-[#E8EAF2] truncate" title={selected.mcpToolsSnapshot.join(', ')}>
                    {selected.mcpToolsSnapshot.length > 0
                      ? `${selected.mcpToolsSnapshot.length} assigned`
                      : 'None'}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#A4ABBF] mb-1">Routing rationale</p>
                <p className="text-[#E8EAF2]">{selected.rationale}</p>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#A4ABBF] mb-1.5">Adapter trace</p>
                <ol className="space-y-1.5 rounded-md border border-[#1F2330] bg-[#0A0B0F] p-3 font-mono text-[11px] leading-relaxed text-[#A4ABBF] break-words">
                  {selected.traceSteps.map((step, idx) => (
                    <li key={`${selected.id}-step-${idx}`}>{step}</li>
                  ))}
                </ol>
              </div>

              <div>
                <label
                  htmlFor="delegation-note-input"
                  className="block text-[11px] font-medium text-[#A4ABBF] mb-1.5"
                >
                  Operator review note (optional)
                </label>
                <input
                  id="delegation-note-input"
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add verification note before updating status..."
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {selected.status !== 'Simulated' && selected.status !== 'Completed' && (
                  <SecondaryButton
                    onClick={() => void handleTransition(selected.id, 'Simulated')}
                    className="px-3 py-1.5"
                  >
                    Run dry-run
                  </SecondaryButton>
                )}
                {selected.status !== 'Completed' && selected.status !== 'Cancelled' && (
                  <PrimaryButton
                    onClick={() => void handleTransition(selected.id, 'Completed')}
                    className="px-3 py-1.5"
                  >
                    Mark completed
                  </PrimaryButton>
                )}
                {selected.status !== 'Blocked' && selected.status !== 'Completed' && (
                  <SecondaryButton
                    onClick={() => void handleTransition(selected.id, 'Blocked')}
                    className="px-3 py-1.5"
                  >
                    Block
                  </SecondaryButton>
                )}
                {selected.status !== 'Cancelled' && selected.status !== 'Completed' && (
                  <SecondaryButton
                    onClick={() => void handleTransition(selected.id, 'Cancelled')}
                    className="px-3 py-1.5"
                  >
                    Cancel
                  </SecondaryButton>
                )}
              </div>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
