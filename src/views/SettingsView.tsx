import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui';

export function SettingsView() {
  const { state, updateSettings, resetDemoWorkspace } = useWorkspace();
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
      </div>
    </div>
  );
}
