import { useState } from 'react';
import { Download } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import type { ReportLogEntry } from '../state/types';
import {
  EmptyState,
  PageHeader,
  Panel,
  PanelHeader,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';

export function ReportsLogsView() {
  const { state, notify } = useWorkspace();
  const [statusFilter, setStatusFilter] = useState<'All' | ReportLogEntry['status']>('All');

  const filtered = state.reports.filter(
    (entry) => statusFilter === 'All' || entry.status === statusFilter,
  );

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'phantom-reports-log.json';
    link.click();
    URL.revokeObjectURL(url);
    notify('Exported filtered report logs as JSON.', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Logs"
        subtitle="Audit trail of executions, approval decisions, workflow dry-runs, and cloud AI turns."
        actions={
          <SecondaryButton onClick={exportJson} disabled={filtered.length === 0}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </SecondaryButton>
        }
      />

      <div className="max-w-full overflow-x-auto">
        <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1">
          {(['All', 'Passed', 'Warning', 'Failed', 'Simulated'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-[#7C6EF2] text-white'
                  : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Execution & testing history"
          subtitle={`${filtered.length} entries recorded`}
        />
        {filtered.length === 0 ? (
          <EmptyState
            title="No logs match this filter"
            description="Select another status filter or run an action in the workspace."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F2330] text-[#7F879E]">
                  <th className="px-5 py-2.5 font-medium">ID</th>
                  <th className="px-4 py-2.5 font-medium">Module</th>
                  <th className="px-4 py-2.5 font-medium">Summary</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Duration</th>
                  <th className="px-5 py-2.5 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2330]">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#171A24]">
                    <td className="px-5 py-3 font-mono text-[#7F879E] whitespace-nowrap">
                      {entry.id}
                    </td>
                    <td className="px-4 py-3 text-[#E8EAF2] font-medium whitespace-nowrap">
                      {entry.module}
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF]">
                      <p>{entry.summary}</p>
                      <p className="text-[11px] text-[#7F879E] mt-0.5">{entry.environment}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        tone={
                          entry.status === 'Passed'
                            ? 'success'
                            : entry.status === 'Failed'
                              ? 'danger'
                              : entry.status === 'Warning'
                                ? 'warning'
                                : 'info'
                        }
                        label={entry.status}
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A4ABBF] whitespace-nowrap">
                      {entry.duration}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#7F879E] whitespace-nowrap">
                      {formatShortTimestamp(entry.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
