import { RefreshCw } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  SecondaryButton,
  StatusText,
} from '../components/ui';

export function ModelGatewayView() {
  const { state, cloudStatus, cloudStatusLoading, refreshCloudStatus } = useWorkspace();

  return (
    <div className="space-y-6">
      <PageHeader
        title="NVIDIA Model Gateway"
        subtitle="NVIDIA Build API model catalogue and server-side integration status. NVIDIA is the exclusive model provider. Local LLM inference is disabled by design."
        demoNotice="No API credentials are exposed or editable in the browser. Configure NVIDIA_API_KEY server-side via Settings > Secrets."
        actions={
          <SecondaryButton onClick={() => void refreshCloudStatus()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Re-check server</span>
          </SecondaryButton>
        }
      />

      {/* Server gateway status */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Runtime cloud gateway"
          subtitle="Queried live from GET /api/status"
        />
        <div className="grid grid-cols-1 gap-px sm:grid-cols-3 bg-[#1F2330]">
          <div className="bg-[#12141C] px-5 py-4">
            <p className="text-[11px] text-[#7F879E]">Credential state</p>
            <div className="mt-1.5">
              <StatusText
                tone={
                  cloudStatusLoading
                    ? 'muted'
                    : cloudStatus?.cloudAiConfigured
                      ? 'success'
                      : 'warning'
                }
                label={
                  cloudStatusLoading
                    ? 'Checking'
                    : cloudStatus?.cloudAiConfigured
                      ? 'Server key configured'
                      : 'Not configured on server'
                }
              />
            </div>
            <p className="mt-1 text-xs text-[#7F879E]">
              Managed strictly via server runtime environment
            </p>
          </div>
          <div className="bg-[#12141C] px-5 py-4">
            <p className="text-[11px] text-[#7F879E]">Active endpoint</p>
            <p className="mt-1.5 text-sm font-mono text-[#E8EAF2]">POST /api/assistant</p>
            <p className="mt-1 text-xs text-[#7F879E]">
              {cloudStatus?.hostBinding === 'loopback-only' ? 'Loopback-only binding' : 'Configured host'}
              {cloudStatus?.authMode ? ` · ${cloudStatus.authMode}` : ''}
            </p>
          </div>
          <div className="bg-[#12141C] px-5 py-4">
            <p className="text-[11px] text-[#7F879E]">Inference policy</p>
            <p className="mt-1.5 text-sm font-medium text-[#E8EAF2]">Cloud APIs only</p>
            <p className="mt-1 text-xs text-[#7F879E]">No local weights loaded on Fedora laptop</p>
          </div>
        </div>
      </Panel>

      {/* Model table */}
      <Panel>
        <PanelHeader
          title="Configured model catalogue"
          subtitle="30-day request and token figures are sample demo metrics"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2330] text-[#7F879E]">
                <th className="px-5 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Provider</th>
                <th className="px-4 py-2.5 font-medium">Tier</th>
                <th className="px-4 py-2.5 font-medium">Input</th>
                <th className="px-4 py-2.5 font-medium">Output</th>
                <th className="px-4 py-2.5 font-medium">Capabilities</th>
                <th className="px-4 py-2.5 font-medium">Availability</th>
                <th className="px-5 py-2.5 font-medium text-right">Configured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2330]">
              {state.models.map((model) => {
                const liveReady =
                  model.liveAvailability === 'Server-side live' &&
                  cloudStatus?.cloudAiConfigured === true;
                return (
                  <tr key={model.id} className="hover:bg-[#171A24]">
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#E8EAF2]">{model.displayName}</p>
                      <p className="font-mono text-[11px] text-[#7F879E]">{model.id}</p>
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF] whitespace-nowrap">
                      {model.provider}
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF] whitespace-nowrap">
                      {model.tier}
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF]">
                      {model.inputModalities?.join(', ') ?? 'text'}
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF]">
                      {model.outputModalities?.join(', ') ?? 'text'}
                    </td>
                    <td className="px-4 py-3 text-[#A4ABBF]">
                      {model.capabilities.join(', ')}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        tone={
                          liveReady
                            ? 'success'
                            : model.liveAvailability === 'Server-side live'
                              ? 'warning'
                              : 'muted'
                        }
                        label={
                          liveReady
                            ? 'Live ready'
                            : model.liveAvailability === 'Server-side live'
                              ? 'Awaiting server key'
                              : model.liveAvailability
                        }
                      />
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#E8EAF2]">
                      {model.configured ? 'Yes' : 'No'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
