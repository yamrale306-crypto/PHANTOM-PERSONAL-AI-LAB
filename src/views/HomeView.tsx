import {
  ArrowUpRight,
  Bot,
  Check,
  FolderPlus,
  GitBranch,
  PackageSearch,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import { computeDashboardCounts } from '../state/storeLogic';
import {
  EmptyState,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';

export function HomeView() {
  const {
    state,
    cloudStatus,
    cloudStatusLoading,
    refreshCloudStatus,
    refreshNativeStatus,
    nativeStatusLoading,
    adbDiscovery,
    hostCapabilities,
    setActiveNav,
    setSelectedProjectId,
    decideApproval,
  } = useWorkspace();

  const counts = computeDashboardCounts(state);
  const pendingApprovals = state.approvals.filter((a) => a.status === 'Pending');
  const recentProjects = state.projects.slice(0, 5);
  const recentActivities = state.activities.slice(0, 6);

  const connectedDevices = adbDiscovery?.devices.filter((d) => d.state === 'device').length ?? 0;
  const adbInstalled = adbDiscovery?.adb_installed ?? false;
  const adbError = adbDiscovery?.error ?? null;

  const cloudLabel = cloudStatusLoading
    ? 'Checking'
    : cloudStatus?.cloudAiConfigured
      ? 'Configured'
      : 'Unconfigured';
  const cloudTone = cloudStatusLoading
    ? 'muted'
    : cloudStatus?.cloudAiConfigured
      ? 'success'
      : 'warning';

  const quickActions = [
    { label: 'New project', icon: FolderPlus, onClick: () => setActiveNav('projects') },
    { label: 'Open assistant', icon: Bot, onClick: () => setActiveNav('assistant') },
    { label: 'Inspect APK sample', icon: PackageSearch, onClick: () => setActiveNav('apk-studio') },
    { label: 'Device Lab status', icon: Smartphone, onClick: () => setActiveNav('device-lab') },
    { label: 'Workflow builder', icon: GitBranch, onClick: () => setActiveNav('automation-studio') },
    { label: 'Security findings', icon: ShieldAlert, onClick: () => setActiveNav('security-centre') },
  ];

  return (
    <div className="space-y-6">
      {/* Minimal welcome header */}
      <div className="flex flex-col gap-4 border-b border-[#1F2330] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-[#9A8FF6]">
            Think. Plan. Execute. Verify.
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#E8EAF2]">
            Welcome to PHANTOM
          </h1>
          <p className="mt-1.5 text-sm text-[#A4ABBF] max-w-2xl">
            Private AI engineering, reverse engineering, automation, and security workspace for
            Fedora Linux and your planned OPPO Android companion.
          </p>
          {state.settings.showDemoIndicators && (
            <p className="mt-2 text-xs text-[#7F879E]">
              Sample projects, agents, and approvals are labelled demo data. Native hardware bridges
              report disconnected inside the browser preview.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <SecondaryButton onClick={() => void refreshCloudStatus()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Check status</span>
          </SecondaryButton>
          {nativeStatusLoading ? (
            <SecondaryButton disabled>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Loading native host…</span>
            </SecondaryButton>
          ) : (
            <SecondaryButton onClick={() => void refreshNativeStatus()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh native host</span>
            </SecondaryButton>
          )}
          <PrimaryButton onClick={() => setActiveNav('assistant')}>
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start session</span>
          </PrimaryButton>
        </div>
      </div>

      {/* 5-metric flat hairline strip */}
      <div
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-px overflow-hidden rounded-lg border border-[#1F2330] bg-[#1F2330]"
        aria-label="Workspace overview metrics"
      >
        <div className="bg-[#12141C] px-5 py-4">
          <p className="text-xs text-[#7F879E]">Active projects</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#E8EAF2] tabular-nums font-mono">
            {counts.activeProjects}
          </p>
          <p className="mt-1 text-xs text-[#7F879E] tabular-nums">
            {counts.totalProjects} total in workspace
          </p>
        </div>
        <div className="bg-[#12141C] px-5 py-4">
          <p className="text-xs text-[#7F879E]">Running AI agents</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#E8EAF2] tabular-nums font-mono">
            {counts.runningAgents}
          </p>
          <p className="mt-1 text-xs text-[#7F879E] tabular-nums">
            {counts.totalAgents} configured specialists
          </p>
        </div>
        <div className="bg-[#12141C] px-5 py-4">
          <p className="text-xs text-[#7F879E]">Connected devices</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#E8EAF2] tabular-nums font-mono">
            {connectedDevices}
          </p>
          <p className="mt-1 text-xs text-[#7F879E]">
            {adbInstalled
              ? adbDiscovery?.devices.length ?? 0 === 0
                ? 'ADB ready — no device attached'
                : `${connectedDevices} device${connectedDevices === 1 ? '' : 's'} attached`
              : 'ADB not installed — native host required'}
          </p>
        </div>
        <div className="bg-[#12141C] px-5 py-4">
          <p className="text-xs text-[#7F879E]">Cloud AI status</p>
          <div className="mt-2">
            <StatusText tone={cloudTone} label={cloudLabel} />
          </div>
          <p className="mt-1.5 text-xs text-[#7F879E]">
            {cloudStatus?.defaultModel ?? 'NVIDIA Nemotron 3.5 Super VL'}
          </p>
        </div>
        <div className="bg-[#12141C] px-5 py-4 col-span-2 md:col-span-1">
          <p className="text-xs text-[#7F879E]">Pending approvals</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#E8EAF2] tabular-nums font-mono">
            {counts.pendingApprovals}
          </p>
          <p className="mt-1 text-xs text-[#7F879E] tabular-nums">
            {counts.criticalOrHighOpen} high/critical findings open
          </p>
        </div>
      </div>

      {adbError && (
        <div className="rounded-md border border-[#D9534F]/40 bg-[#D9534F]/10 px-4 py-3 text-xs text-[#E8EAF2]">
          <span className="text-[#D9534F] font-medium">ADB discovery error:</span>{' '}
          {adbError}
        </div>
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left column: Approvals + Projects */}
        <div className="space-y-6 xl:col-span-8">
          <Panel>
            <PanelHeader
              title="Pending approvals"
              subtitle="Operator decisions required before sensitive changes are recorded · Demo queue"
              action={
                <span className="text-xs font-mono tabular-nums text-[#A4ABBF]">
                  {pendingApprovals.length} open
                </span>
              }
            />
            {pendingApprovals.length === 0 ? (
              <EmptyState
                title="All approvals cleared"
                description="No pending agent actions require review right now. New requests will appear here when queued."
              />
            ) : (
              <ul className="divide-y divide-[#1F2330]">
                {pendingApprovals.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-[#E8EAF2]">{item.title}</p>
                      <p className="text-xs text-[#A4ABBF]">{item.detail}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7F879E] pt-0.5">
                        <span>{item.agentName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.projectName}</span>
                        <span aria-hidden="true">·</span>
                        <StatusText
                          tone={
                            item.riskLevel === 'High'
                              ? 'danger'
                              : item.riskLevel === 'Medium'
                                ? 'warning'
                                : 'muted'
                          }
                          label={`${item.riskLevel} risk`}
                        />
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatShortTimestamp(item.requestedAt)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                      <SecondaryButton
                        onClick={() => decideApproval(item.id, 'Rejected')}
                        ariaLabel={`Reject ${item.title}`}
                        className="px-3 py-1.5"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => decideApproval(item.id, 'Approved')}
                        aria-label={`Approve ${item.title}`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#7C6EF2]/60 bg-[#7C6EF2]/15 px-3 py-1.5 text-xs font-medium text-[#DEDAFD] transition-colors duration-150 hover:bg-[#7C6EF2]/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C6EF2] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Recent projects"
              subtitle="Workspace tracks across engineering, reverse engineering, automation, and security"
              action={
                <button
                  type="button"
                  onClick={() => setActiveNav('projects')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9A8FF6] hover:text-[#B4ABFA] cursor-pointer whitespace-nowrap"
                >
                  <span>View all</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2330] text-[#7F879E]">
                    <th className="px-5 py-2.5 font-medium">Project</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium text-right">Tasks</th>
                    <th className="px-5 py-2.5 font-medium text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2330]">
                  {recentProjects.map((project) => {
                    const doneCount = project.tasks.filter((t) => t.status === 'Done').length;
                    return (
                      <tr
                        key={project.id}
                        className="hover:bg-[#171A24] transition-colors"
                      >
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectId(project.id);
                              setActiveNav('projects');
                            }}
                            className="text-left focus-visible:outline-2 focus-visible:outline-[#7C6EF2] rounded cursor-pointer"
                          >
                            <span className="block text-[13px] font-medium text-[#E8EAF2] hover:text-[#B4ABFA]">
                              {project.name}
                            </span>
                            <span className="block text-[11px] text-[#7F879E] mt-0.5">
                              {project.targetPlatform}
                              {project.isDemo ? ' · Demo' : ''}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-[#A4ABBF] whitespace-nowrap">
                          {project.category}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText
                            tone={
                              project.status === 'Active'
                                ? 'success'
                                : project.status === 'Paused'
                                  ? 'warning'
                                  : 'muted'
                            }
                            label={project.status}
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#A4ABBF]">
                          {doneCount}/{project.tasks.length}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-[#7F879E] whitespace-nowrap">
                          {formatShortTimestamp(project.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        {/* Right column: Quick actions + Agent activity + Recent activities */}
        <div className="space-y-6 xl:col-span-4">
          <Panel className="overflow-hidden">
            <PanelHeader title="Quick actions" subtitle="Jump directly into core modules" />
            <div className="grid grid-cols-2 gap-px bg-[#1F2330]">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className="flex items-center gap-2.5 bg-[#12141C] px-4 py-3.5 text-left text-xs font-medium text-[#A4ABBF] transition-colors hover:bg-[#171A24] hover:text-[#E8EAF2] cursor-pointer"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#9A8FF6]" aria-hidden="true" />
                    <span className="truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Agent activity"
              subtitle="Specialist team assignments · Demo metrics"
              action={
                <button
                  type="button"
                  onClick={() => setActiveNav('agent-teams')}
                  className="text-xs font-medium text-[#9A8FF6] hover:text-[#B4ABFA] cursor-pointer whitespace-nowrap"
                >
                  Manage
                </button>
              }
            />
            <ul className="divide-y divide-[#1F2330]">
              {state.agents.map((agent) => (
                <li key={agent.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#E8EAF2]">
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
                  </div>
                  <p className="mt-0.5 text-xs text-[#7F879E] truncate">
                    {agent.lastAction}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7F879E] font-mono tabular-nums">
                    {agent.model} · {agent.tasksCompleted} completed
                  </p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <PanelHeader title="Recent activities" subtitle="Latest local workspace events" />
            <ul className="divide-y divide-[#1F2330]">
              {recentActivities.map((event) => (
                <li key={event.id} className="px-5 py-3 space-y-0.5">
                  <p className="text-xs text-[#E8EAF2]">{event.action}</p>
                  <div className="flex items-center gap-2 text-[11px] text-[#7F879E]">
                    <span>{event.actor}</span>
                    <span aria-hidden="true">·</span>
                    <span>{event.module}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatShortTimestamp(event.timestamp)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
