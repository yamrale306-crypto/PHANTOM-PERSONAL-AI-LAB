import { useWorkspace } from '../state/WorkspaceContext';
import { PageHeader, Panel, PanelHeader, StatusText } from '../components/ui';

export function McpToolsView() {
  const { state, updateMcpToolPermission } = useWorkspace();

  return (
    <div className="space-y-6">
      <PageHeader
        title="MCP & Tools"
        subtitle="Manage Model Context Protocol server adapters, discovered tools, and execution permissions."
        demoNotice="Planned MCP definitions — local stdio/SSE servers are disconnected in browser preview."
      />

      <div className="space-y-6">
        {state.mcpServers.map((server) => (
          <Panel key={server.id}>
            <PanelHeader
              title={server.name}
              subtitle={`${server.transport} · ${server.endpoint}`}
              action={
                <StatusText
                  tone="muted"
                  label={
                    server.connectionState === 'not-configured'
                      ? 'Not configured'
                      : 'Disconnected'
                  }
                />
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2330] text-[#7F879E]">
                    <th className="px-5 py-2.5 font-medium">Tool</th>
                    <th className="px-4 py-2.5 font-medium">Description</th>
                    <th className="px-5 py-2.5 font-medium text-right">Permission policy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2330]">
                  {server.tools.map((tool) => (
                    <tr key={tool.name} className="hover:bg-[#171A24]">
                      <td className="px-5 py-3 font-mono text-[#E8EAF2] whitespace-nowrap">
                        {tool.name}
                      </td>
                      <td className="px-4 py-3 text-[#A4ABBF]">{tool.description}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1 rounded border border-[#1F2330] bg-[#0A0B0F] p-0.5">
                          {(['Allow', 'Ask', 'Deny'] as const).map((perm) => (
                            <button
                              key={perm}
                              type="button"
                              onClick={() =>
                                updateMcpToolPermission(server.id, tool.name, perm)
                              }
                              aria-label={`Set ${tool.name} permission to ${perm}`}
                              className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                                tool.permission === perm
                                  ? perm === 'Deny'
                                    ? 'bg-[#D9534F]/25 text-[#F08885]'
                                    : perm === 'Ask'
                                      ? 'bg-[#D99B26]/25 text-[#F0C165]'
                                      : 'bg-[#2EB872]/25 text-[#6ED8A2]'
                                  : 'text-[#7F879E] hover:text-[#E8EAF2]'
                              }`}
                            >
                              {perm}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
