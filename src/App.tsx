import { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ToastBanner } from './components/ui';
import { WorkspaceProvider, useWorkspace } from './state/WorkspaceContext';
import { computeDashboardCounts } from './state/storeLogic';
import { HomeView } from './views/HomeView';
import { AssistantView } from './views/AssistantView';
import { AgentTeamsView } from './views/AgentTeamsView';
import { ProjectsView } from './views/ProjectsView';
import { WorkbenchView } from './views/WorkbenchView';
import { ApkStudioView } from './views/ApkStudioView';
import { DeviceLabView } from './views/DeviceLabView';
import { AutomationStudioView } from './views/AutomationStudioView';
import { SecurityCentreView } from './views/SecurityCentreView';
import { McpToolsView } from './views/McpToolsView';
import { SkillsLibraryView } from './views/SkillsLibraryView';
import { MemoryCentreView } from './views/MemoryCentreView';
import { ModelGatewayView } from './views/ModelGatewayView';
import { ReportsLogsView } from './views/ReportsLogsView';
import { SettingsView } from './views/SettingsView';

function PhantomShell() {
  const {
    state,
    activeNav,
    setActiveNav,
    cloudStatus,
    toast,
    dismissToast,
  } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { pendingApprovals } = computeDashboardCounts(state);

  const renderView = () => {
    switch (activeNav) {
      case 'home':
        return <HomeView />;
      case 'assistant':
        return <AssistantView />;
      case 'agent-teams':
        return <AgentTeamsView />;
      case 'projects':
        return <ProjectsView />;
      case 'workbench':
        return <WorkbenchView />;
      case 'apk-studio':
        return <ApkStudioView />;
      case 'device-lab':
        return <DeviceLabView />;
      case 'automation-studio':
        return <AutomationStudioView />;
      case 'security-centre':
        return <SecurityCentreView />;
      case 'mcp-tools':
        return <McpToolsView />;
      case 'skills-library':
        return <SkillsLibraryView />;
      case 'memory-centre':
        return <MemoryCentreView />;
      case 'model-gateway':
        return <ModelGatewayView />;
      case 'reports-logs':
        return <ReportsLogsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0A0B0F] text-[#E8EAF2]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#7C6EF2] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar
        activeNav={activeNav}
        onSelect={setActiveNav}
        pendingApprovals={pendingApprovals}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col h-full">
        <TopBar
          activeNav={activeNav}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onQuickAssistant={() => setActiveNav('assistant')}
          cloudAiConfigured={cloudStatus ? cloudStatus.cloudAiConfigured : null}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 overflow-y-auto px-4 py-6 lg:px-8 lg:py-7 focus:outline-none"
        >
          <div className="mx-auto w-full max-w-[1360px] h-full">{renderView()}</div>
        </main>
      </div>

      {toast && (
        <ToastBanner
          text={toast.text}
          tone={toast.tone}
          onDismiss={dismissToast}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <PhantomShell />
    </WorkspaceProvider>
  );
}
