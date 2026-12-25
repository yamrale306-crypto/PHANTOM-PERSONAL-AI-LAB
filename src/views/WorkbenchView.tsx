import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { browserPhantomRuntime } from '../services/runtime';
import { PageHeader, Panel, PanelHeader, StatusText } from '../components/ui';

const PLAYBOOKS = [
  {
    id: 'fedora-deps',
    title: 'Fedora tool verification commands',
    description: 'Run manually in your Fedora terminal to check reverse engineering prerequisites.',
    code: `# Verify local toolchain before Tauri 2 native host migration
adb version
scrcpy --version
jadx --version
apktool --version
frida --version
python3 --version`,
  },
  {
    id: 'tauri-adapter',
    title: 'Tauri 2 bridge replacement contract',
    description: 'Swap browserPhantomRuntime with invoke() adapters without changing React views.',
    code: `// Future src/services/tauriRuntime.ts
import { invoke } from '@tauri-apps/api/core';
import type { AdbBridge } from './contracts';

export const tauriAdbBridge: AdbBridge = {
  listDevices: () => invoke('adb_list_devices'),
  getLogcatSnapshot: (serial, lines) =>
    invoke('adb_logcat_snapshot', { serial, lines }),
  executeShell: (serial, command) =>
    invoke('adb_shell', { serial, command }),
};`,
  },
];

export function WorkbenchView() {
  const [selectedPlaybook, setSelectedPlaybook] = useState(PLAYBOOKS[0].id);
  const [scratchpad, setScratchpad] = useState(
    'Scratchpad notes (local session)\n- Verify OPPO USB vendor udev rule before live ADB attach.\n- Keep all LLM calls routed exclusively through /api/assistant.',
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const active = PLAYBOOKS.find((p) => p.id === selectedPlaybook) ?? PLAYBOOKS[0];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked in sandboxed iframe
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Developer Workbench"
        subtitle="Inspect native service bridge contracts, Fedora command playbooks, and engineering notes."
      />

      {/* Native bridge inventory */}
      <Panel>
        <PanelHeader
          title="Host service bridges"
          subtitle="Service interfaces defined in src/services/contracts.ts · Browser preview cannot execute local binaries"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2330] text-[#7F879E]">
                <th className="px-5 py-2.5 font-medium">Bridge</th>
                <th className="px-4 py-2.5 font-medium">Expected path / endpoint</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-5 py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2330]">
              {browserPhantomRuntime.bridges.map((bridge) => (
                <tr key={bridge.id} className="hover:bg-[#171A24]">
                  <td className="px-5 py-3 font-medium text-[#E8EAF2] whitespace-nowrap">
                    {bridge.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#A4ABBF] whitespace-nowrap">
                    {bridge.binaryHint}
                  </td>
                  <td className="px-4 py-3">
                    <StatusText
                      tone={bridge.state === 'connected' ? 'success' : 'muted'}
                      label={
                        bridge.state === 'not-configured' ? 'Not configured' : 'Disconnected'
                      }
                    />
                  </td>
                  <td className="px-5 py-3 text-[#7F879E]">{bridge.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <Panel className="lg:col-span-7">
          <PanelHeader
            title="Playbooks & reference contracts"
            action={
              <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#0A0B0F] p-0.5">
                {PLAYBOOKS.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setSelectedPlaybook(pb.id)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      selectedPlaybook === pb.id
                        ? 'bg-[#7C6EF2] text-white'
                        : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
                    }`}
                  >
                    {pb.id === 'fedora-deps' ? 'Fedora CLI' : 'Tauri 2 IPC'}
                  </button>
                ))}
              </div>
            }
          />
          <div className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-[#E8EAF2]">{active.title}</h3>
                <p className="mt-0.5 text-xs text-[#7F879E]">{active.description}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(active.id, active.code)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2B3042] bg-[#171A24] px-2.5 py-1.5 text-[11px] font-medium text-[#E8EAF2] hover:bg-[#1E2230] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedId === active.id ? (
                  <>
                    <Check className="h-3 w-3 text-[#2EB872]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-md border border-[#1F2330] bg-[#0A0B0F] p-4 text-xs leading-relaxed font-mono text-[#C8CEE0]">
              <code>{active.code}</code>
            </pre>
          </div>
        </Panel>

        <Panel className="lg:col-span-5">
          <PanelHeader title="Engineering scratchpad" subtitle="Quick notes for current session" />
          <div className="p-5">
            <label htmlFor="workbench-scratchpad" className="sr-only">
              Engineering scratchpad
            </label>
            <textarea
              id="workbench-scratchpad"
              rows={10}
              value={scratchpad}
              onChange={(e) => setScratchpad(e.target.value)}
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] p-3.5 text-xs font-mono leading-relaxed text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}
