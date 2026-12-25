import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui';
import type {
  AdbDiscoveryResult,
  HostCapabilities,
  HostStatus,
} from '../services/nativeBridge';

export function SettingsView() {
  const {
    state,
    cloudStatus,
    updateSettings,
    resetDemoWorkspace,
    phantomRuntime,
    hostStatus,
    hostCapabilities,
    adbDiscovery,
    refreshNativeStatus,
    nativeStatusLoading,
  } = useWorkspace();
  const [operatorName, setOperatorName] = useState(state.settings.operatorName);
  const [hostLabel, setHostLabel] = useState(state.settings.hostLabel);
  const [androidTarget, setAndroidTarget] = useState(state.settings.androidCompanionTarget);
  const [defaultModel, setDefaultModel] = useState(state.settings.defaultModel);
  const [requireApproval, setRequireApproval] = useState(state.settings.requireApprovalForWrite);
  const [showDemo, setShowDemo] = useState(state.settings.showDemoIndicators);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = () => {
    updateSettings({
      operatorName: operatorName.trim() || 'Lab Operator',
      hostLabel: hostLabel.trim() || 'Fedora Linux Workstation',
      androidCompanionTarget: androidTarget.trim() || 'OPPO Android Companion (Unpaired)',
      defaultModel,
      requireApprovalForWrite: requireApproval,
      showDemoIndicators: showDemo,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Configure private workstation metadata, default cloud model, and local demo workspace state."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="Workstation profile"
            subtitle="Prepared for future Fedora-native Tauri 2 packaging"
          />
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="set-operator" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Operator label
                </label>
                <input
                  id="set-operator"
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="set-model" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Default cloud model
                </label>
                <select
                  id="set-model"
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="gemini-helium">gemini-helium</option>
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="set-host" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Primary desktop host
              </label>
              <input
                id="set-host"
                type="text"
                value={hostLabel}
                onChange={(e) => setHostLabel(e.target.value)}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-android" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Planned companion target
              </label>
              <input
                id="set-android"
                type="text"
                value={androidTarget}
                onChange={(e) => setAndroidTarget(e.target.value)}
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>

            <div className="space-y-3 border-t border-[#1F2330] pt-4">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="block text-xs font-medium text-[#E8EAF2]">
                    Require operator approval for write actions
                  </span>
                  <span className="block text-[11px] text-[#7F879E]">
                    Queue sensitive agent actions on Home before execution.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={requireApproval}
                  onChange={(e) => setRequireApproval(e.target.checked)}
                  className="h-4 w-4 accent-[#7C6EF2]"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span>
                  <span className="block text-xs font-medium text-[#E8EAF2]">
                    Show demo data notices
                  </span>
                  <span className="block text-[11px] text-[#7F879E]">
                    Explicitly label sample workspace entries across dashboards.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={showDemo}
                  onChange={(e) => setShowDemo(e.target.checked)}
                  className="h-4 w-4 accent-[#7C6EF2]"
                />
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <PrimaryButton onClick={handleSave}>Save preferences</PrimaryButton>
            </div>
          </div>
        </Panel>

        <Panel className="xl:col-span-5">
          <PanelHeader
            title="Storage & privacy boundary"
            subtitle="Single-operator desktop-first design"
          />
          <div className="p-5 space-y-4 text-xs text-[#A4ABBF] leading-relaxed">
            <p>
              PHANTOM runs strictly as a private personal workspace with no public registration,
              no external analytics, and no exposed API credentials in browser storage.
            </p>
            <p>
              Workspace records (projects, tasks, agents, memories, and workflow graphs) persist
              in your local browser storage under <span className="font-mono text-[#E8EAF2]">phantom_workspace_v1</span>.
            </p>
            <div className="border-t border-[#1F2330] pt-4 space-y-3">
              <p className="font-medium text-[#E8EAF2]">Reset local workspace</p>
              <p className="text-[#7F879E]">
                Restore the initial demo projects, agents, approvals, and workflow graphs.
              </p>
              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <SecondaryButton onClick={() => setConfirmReset(false)}>Cancel</SecondaryButton>
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoWorkspace();
                      setConfirmReset(false);
                    }}
                    className="rounded-md bg-[#D9534F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#e06561] cursor-pointer"
                  >
                    Confirm reset
                  </button>
                </div>
              ) : (
                <SecondaryButton onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset demo data</span>
                </SecondaryButton>
              )}
            </div>
          </div>
        </Panel>

        {/* Native runtime & database panels */}
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="Desktop Runtime"
            subtitle="Tauri 2 native shell status and cloud AI configuration"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Runtime host</span>
                <span className="font-mono text-[#E8EAF2]">
                  {phantomRuntime?.host === 'tauri-fedora' ? 'tauri-fedora (native)' : 'browser-sandbox (preview)'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Application version</span>
                <span className="font-mono text-[#E8EAF2]">0.1.0</span>
              </div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Cloud AI provider</span>
                <span className="font-mono text-[#E8EAF2]">Google Gemini (server-side)</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#7F879E]">Cloud AI configured</span>
                <StatusText
                  tone={
                    cloudStatus?.cloudAiConfigured ? 'success' : 'warning'
                  }
                  label={
                    cloudStatus?.cloudAiConfigured ? 'Configured' : 'Not configured'
                  }
                />
              </div>
            </div>
            {nativeStatusLoading && (
              <p className="text-xs text-[#7F879E] italic">Loading native host status…</p>
            )}
            {!nativeStatusLoading && phantomRuntime?.host === 'tauri-fedora' && hostStatus && (
              <div className="border border-[#1F2330] rounded-lg p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#636B82] mb-2">
                  Host system
                </p>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-[#7F879E] block">OS</span>
                    <span className="text-[#E8EAF2] font-mono">{hostStatus.os}</span>
                  </div>
                  <div>
                    <span className="text-[#7F879E] block">Version</span>
                    <span className="text-[#E8EAF2] font-mono">{hostStatus.os_version}</span>
                  </div>
                  <div>
                    <span className="text-[#7F879E] block">Arch</span>
                    <span className="text-[#E8EAF2] font-mono">{hostStatus.arch}</span>
                  </div>
                  <div>
                    <span className="text-[#7F879E] block">Hostname</span>
                    <span className="text-[#E8EAF2] font-mono">{hostStatus.hostname}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="xl:col-span-5">
          <PanelHeader
            title="Native Host & ADB"
            subtitle="Fedora-native engineering tool health and Android device discovery"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              {nativeStatusLoading ? (
                <p className="text-[#7F879E] italic">Loading native host status…</p>
              ) : phantomRuntime?.host !== 'tauri-fedora' ? (
                <p className="text-[#7F879E]">
                  Native host not active in browser preview. Open the Tauri 2 desktop app for live
                  ADB, tool health, and device discovery.
                </p>
              ) : hostCapabilities ? (
                <>
                  <div className="space-y-2">
                    {[
                      { id: 'adb', label: 'ADB', available: hostCapabilities.adb },
                      { id: 'scrcpy', label: 'scrcpy', available: hostCapabilities.scrcpy },
                      { id: 'java', label: 'Java', available: hostCapabilities.java },
                      { id: 'jadx', label: 'JADX', available: hostCapabilities.jadx },
                      { id: 'apktool', label: 'Apktool', available: hostCapabilities.apktool },
                      { id: 'frida', label: 'Frida', available: hostCapabilities.frida },
                    ].map((tool) => (
                      <div
                        key={tool.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-[#A4ABBF]">{tool.label}</span>
                        <StatusText
                          tone={tool.available ? 'success' : 'danger'}
                          label={tool.available ? 'Available' : 'Not installed'}
                        />
                      </div>
                    ))}
                  </div>
                  {adbDiscovery && (
                    <div className="mt-4 border-t border-[#1F2330] pt-3">
                      <p className="text-[10px] uppercase tracking-wider text-[#636B82] mb-2">
                        ADB discovery
                      </p>
                      <p className="text-[#7F879E] text-[10px] mb-1">
                        {adbDiscovery.adb_installed ? `v${adbDiscovery.adb_version}` : 'Not installed'}
                      </p>
                      <p className="text-[#7F879E] text-[10px]">
                        {adbDiscovery.devices.length} device record{adbDiscovery.devices.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[#7F879E] italic">Host capabilities unavailable.</p>
              )}
            </div>
            <div className="flex justify-end pt-2">
              <SecondaryButton
                onClick={() => void refreshNativeStatus()}
                disabled={nativeStatusLoading}
              >
                {nativeStatusLoading ? 'Loading…' : 'Refresh native host'}
              </SecondaryButton>
            </div>
          </div>
        </Panel>

        <Panel className="xl:col-span-6">
          <PanelHeader
            title="Database"
            subtitle="SQLite persistent memory (WAL, foreign keys, schema migrations)"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Backend</span>
                <span className="font-mono text-[#E8EAF2]">
                  {phantomRuntime?.host === 'tauri-fedora' ? 'SQLite (native)' : 'Browser localStorage (preview)'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Journal mode</span>
                <span className="font-mono text-[#E8EAF2]">WAL</span>
              </div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Foreign keys</span>
                <span className="font-mono text-[#E8EAF2]">Enforced</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#7F879E]">Schema version</span>
                <span className="font-mono text-[#E8EAF2]">1</span>
              </div>
            </div>
            <p className="text-[#7F879E] leading-relaxed">
              Memory scopes are enforced on the backend: global, project, agent, application (APK),
              and session. Cross-project and cross-agent access is blocked without an explicit grant.
            </p>
          </div>
        </Panel>

        <Panel className="xl:col-span-6">
          <PanelHeader
            title="Data Migration"
            subtitle="Migrate legacy browser storage (phantom_workspace_v1) into SQLite"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              <p className="text-[#7F879E] text-[10px] mb-2">Migration status</p>
              <p className="text-[#E8EAF2] font-mono text-xs">
                {phantomRuntime?.host === 'tauri-fedora' ? 'Ready for import' : 'Browser preview — not applicable'}
              </p>
              <p className="mt-2 text-[10px] text-[#7F879E] leading-relaxed">
                Legacy data is never deleted automatically. The wizard creates a recoverable backup,
                previews record counts, imports into SQLite, then validates counts and checksums before
                switching the runtime read path.
              </p>
            </div>
          </div>
        </Panel>

        <Panel className="xl:col-span-6">
          <PanelHeader
            title="Backup & Restore"
            subtitle="Verified SQLite backups with SHA-256 checksums and integrity validation"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Mechanism</span>
                <span className="font-mono text-[#E8EAF2]">SQLite online backup API</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#7F879E]">Checksum</span>
                <span className="font-mono text-[#E8EAF2]">SHA-256</span>
              </div>
              <p className="mt-3 text-[10px] text-[#7F879E] leading-relaxed">
                Backups are created via SQLite's online backup API (never a raw copy of a live WAL
                file), checksummed with SHA-256, integrity-checked, and recorded with a manifest.
                Restore validates a staged backup before replacing the active database.
              </p>
            </div>
          </div>
        </Panel>

        <Panel className="xl:col-span-6">
          <PanelHeader
            title="Runtime Diagnostics"
            subtitle="Native events, health monitoring, and security boundary status"
          />
          <div className="p-5 space-y-4 text-xs">
            <div className="border border-[#1F2330] rounded-lg p-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Event system</span>
                <span className="font-mono text-[#E8EAF2]">Tauri events</span>
              </div>
              <div className="flex items-center justify-between gap-4 mb-3">
                <span className="text-[#7F879E]">Security boundary</span>
                <span className="font-mono text-[#E8EAF2]">Capability-scoped</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#7F879E]">Unrestricted shell</span>
                <span className="font-mono text-[#D9534F]">Disabled</span>
              </div>
            </div>
            <p className="text-[#7F879E] leading-relaxed">
              Phantom emits typed native events (runtime, database, device, task, security) and never
              exposes a general-purpose unrestricted shell executor to the frontend or AI agents.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
