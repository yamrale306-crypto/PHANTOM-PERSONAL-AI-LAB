import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bot,
  Boxes,
  Cpu,
  Database,
  FolderKanban,
  GitBranch,
  Home,
  Library,
  PackageSearch,
  Settings,
  ShieldAlert,
  Smartphone,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { NavId } from '../state/types';

export interface NavItemConfig {
  id: NavId;
  label: string;
  group: 'Workspace' | 'Engineering' | 'Intelligence' | 'Management';
  icon: LucideIcon;
  description: string;
}

export const NAV_GROUPS: Array<NavItemConfig['group']> = [
  'Workspace',
  'Engineering',
  'Intelligence',
  'Management',
];

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'home',
    label: 'Home',
    group: 'Workspace',
    icon: Home,
    description: 'Lab overview, approvals, active projects, and quick actions',
  },
  {
    id: 'assistant',
    label: 'Phantom Assistant',
    group: 'Workspace',
    icon: Bot,
    description: 'Cloud AI chat with model selection, project context, and agent assignment',
  },
  {
    id: 'agent-teams',
    label: 'Agent Teams',
    group: 'Workspace',
    icon: Boxes,
    description: 'Specialist agent roster, configuration, and permission scopes',
  },
  {
    id: 'projects',
    label: 'Projects',
    group: 'Workspace',
    icon: FolderKanban,
    description: 'Project creation, tasks, history, and engineering deliverables',
  },
  {
    id: 'workbench',
    label: 'Developer Workbench',
    group: 'Workspace',
    icon: Terminal,
    description: 'Service bridge contracts, command playbooks, and scratchpad',
  },
  {
    id: 'apk-studio',
    label: 'APK Studio',
    group: 'Engineering',
    icon: PackageSearch,
    description: 'APK import interface, metadata, manifest viewer, and decompiler preview',
  },
  {
    id: 'device-lab',
    label: 'Device Lab',
    group: 'Engineering',
    icon: Smartphone,
    description: 'Android device management, mirroring viewport, and logcat viewer',
  },
  {
    id: 'automation-studio',
    label: 'Automation Studio',
    group: 'Engineering',
    icon: GitBranch,
    description: 'Interactive visual workflow builder with step-through dry-run controls',
  },
  {
    id: 'security-centre',
    label: 'Security Centre',
    group: 'Engineering',
    icon: ShieldAlert,
    description: 'Findings triage, severity filtering, evidence, and remediation verification',
  },
  {
    id: 'mcp-tools',
    label: 'MCP & Tools',
    group: 'Intelligence',
    icon: Wrench,
    description: 'Model Context Protocol servers, tool discovery, and permissions',
  },
  {
    id: 'skills-library',
    label: 'Skills Library',
    group: 'Intelligence',
    icon: Library,
    description: 'Reusable analysis skills and specialist agent assignment',
  },
  {
    id: 'memory-centre',
    label: 'Memory Centre',
    group: 'Intelligence',
    icon: Database,
    description: 'Project memory, agent instructions, and persistent lab notes',
  },
  {
    id: 'model-gateway',
    label: 'AI Model Gateway',
    group: 'Intelligence',
    icon: Cpu,
    description: 'Cloud AI providers, models, server status, and sample usage',
  },
  {
    id: 'reports-logs',
    label: 'Reports & Logs',
    group: 'Management',
    icon: Activity,
    description: 'Execution, verification, and dry-run audit history',
  },
  {
    id: 'settings',
    label: 'Settings',
    group: 'Management',
    icon: Settings,
    description: 'Workstation preferences, companion profile, and workspace data',
  },
];

export function getNavItem(id: NavId): NavItemConfig {
  return NAV_ITEMS.find((item) => item.id === id) ?? NAV_ITEMS[0];
}
