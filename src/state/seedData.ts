import type { WorkspaceState } from './types';
import {
  DEMO_ANDROID_DEVICES,
  DEMO_APK_ANALYSIS_HISTORY,
  DEMO_APK_ARTIFACTS,
  DEMO_DEVICE_LOGS,
  DEMO_DEVICE_SCREENSHOTS,
  DEMO_SECURITY_ASSESSMENTS,
  DEMO_SECURITY_SCOPES,
} from './engineeringSeed';

export const DEMO_APK_SAMPLE = {
  fileName: 'sample-companion-debug-2.4.1.apk',
  packageName: 'lab.phantom.companion.demo',
  versionName: '2.4.1-demo',
  versionCode: 241,
  minSdk: 28,
  targetSdk: 35,
  sizeLabel: '18.4 MB',
  sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  signatureScheme: 'APK Signature Scheme v2 / v3 (Debug Key)',
  permissions: [
    { name: 'android.permission.INTERNET', risk: 'Normal', note: 'Syncs with paired Fedora workstation over local TLS.' },
    { name: 'android.permission.ACCESS_NETWORK_STATE', risk: 'Normal', note: 'Detects Wi-Fi LAN availability for ADB pairing.' },
    { name: 'android.permission.FOREGROUND_SERVICE', risk: 'Normal', note: 'Keeps telemetry session visible in notification shade.' },
    { name: 'android.permission.POST_NOTIFICATIONS', risk: 'Runtime', note: 'Surfaces approval prompts from Phantom desktop.' },
    { name: 'android.permission.READ_LOGS', risk: 'Signature/Elevated', note: 'Demo finding: should not be requested in production builds.' },
  ],
  activities: [
    { name: '.ui.MainActivity', exported: true, intentFilter: 'MAIN / LAUNCHER' },
    { name: '.ui.PairingActivity', exported: false, intentFilter: 'None' },
    { name: '.debug.InspectorActivity', exported: true, intentFilter: 'VIEW phantom://inspect (review recommended)' },
  ],
  manifestXml: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="lab.phantom.companion.demo"
    android:versionCode="241"
    android:versionName="2.4.1-demo">

    <!-- Demo manifest sample for UI preview only -->
    <uses-sdk android:minSdkVersion="28" android:targetSdkVersion="35" />

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.READ_LOGS" />

    <application
        android:name=".PhantomApp"
        android:allowBackup="false"
        android:debuggable="true"
        android:networkSecurityConfig="@xml/network_security_config"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".ui.MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <activity
            android:name=".debug.InspectorActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <data android:scheme="phantom" android:host="inspect" />
            </intent-filter>
        </activity>

        <service
            android:name=".bridge.SessionSyncService"
            android:exported="false"
            android:foregroundServiceType="connectedDevice" />
    </application>
</manifest>`,
  decompiledFiles: [
    {
      path: 'lab/phantom/companion/demo/bridge/SessionClient.java',
      language: 'java',
      content: `package lab.phantom.companion.demo.bridge;

import java.net.URI;
import javax.net.ssl.SSLContext;

/**
 * DEMO SAMPLE — representative decompiled class preview.
 * Real decompilation requires local JADX execution via Tauri 2 host.
 */
public final class SessionClient {
    private static final String PROTOCOL = "wss";
    private final URI endpoint;
    private final String pinnedSpkiSha256;

    public SessionClient(URI endpoint, String pinnedSpkiSha256) {
        if (!PROTOCOL.equalsIgnoreCase(endpoint.getScheme())) {
            throw new IllegalArgumentException("Only TLS WebSocket endpoints are permitted.");
        }
        this.endpoint = endpoint;
        this.pinnedSpkiSha256 = pinnedSpkiSha256;
    }

    public boolean verifyHostPin(String observedSha256) {
        return pinnedSpkiSha256 != null && pinnedSpkiSha256.equals(observedSha256);
    }

    public String getEndpointHost() {
        return endpoint.getHost();
    }
}`,
    },
    {
      path: 'lab/phantom/companion/demo/debug/InspectorActivity.java',
      language: 'java',
      content: `package lab.phantom.companion.demo.debug;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * DEMO SAMPLE — flagged by static analysis for exported debug route.
 */
public class InspectorActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        if (intent != null && intent.getData() != null) {
            String target = intent.getData().getQueryParameter("target");
            // Verify caller signature before handling external deep links.
            if (target != null && !target.isEmpty()) {
                renderTarget(target);
            }
        }
    }

    private void renderTarget(String target) {
        // Preview stub
    }
}`,
    },
    {
      path: 'res/xml/network_security_config.xml',
      language: 'xml',
      content: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <debug-overrides>
        <trust-anchors>
            <certificates src="user" />
        </trust-anchors>
    </debug-overrides>
</network-security-config>`,
    },
  ],
  analysisSummary: [
    { category: 'Manifest & Exports', severity: 'High', note: 'InspectorActivity is exported with a deep-link filter and no custom permission guard.' },
    { category: 'Build Flags', severity: 'Medium', note: 'android:debuggable="true" enabled in sample debug archive.' },
    { category: 'Permissions', severity: 'Medium', note: 'READ_LOGS requested; strip from release manifest.' },
    { category: 'Transport Security', severity: 'Low', note: 'Cleartext traffic disabled globally; debug-overrides trusts user CAs.' },
  ],
};

export function createInitialWorkspaceState(): WorkspaceState {
  return {
    projects: [
      {
        id: 'proj-oppo-companion',
        name: 'OPPO Companion Bridge',
        category: 'AI Engineering',
        targetPlatform: 'Android 15 (ColorOS) · Fedora 42',
        status: 'Active',
        description:
          'Architecture specification and companion pairing protocol connecting the Fedora desktop shell to the OPPO Android device over authenticated local TLS.',
        updatedAt: '2026-12-25T09:15:00Z',
        isDemo: true,
        tasks: [
          {
            id: 'task-101',
            title: 'Define mutual-TLS pairing QR handshake schema',
            status: 'Done',
            assigneeAgentId: 'agent-architect',
            priority: 'High',
          },
          {
            id: 'task-102',
            title: 'Draft Tauri 2 IPC command traits for ADB and scrcpy',
            status: 'In Progress',
            assigneeAgentId: 'agent-builder',
            priority: 'High',
          },
          {
            id: 'task-103',
            title: 'Verify exported component rules in companion manifest',
            status: 'Todo',
            assigneeAgentId: 'agent-sentinel',
            priority: 'Medium',
          },
        ],
        history: [
          {
            id: 'hist-1',
            timestamp: '2026-12-25T09:15:00Z',
            summary: 'Updated pairing transport notes to enforce WSS certificate pinning.',
            actor: 'Architect',
          },
          {
            id: 'hist-2',
            timestamp: '2026-12-24T19:40:00Z',
            summary: 'Created sample project workspace for initial desktop prototype.',
            actor: 'Operator',
          },
        ],
      },
      {
        id: 'proj-apk-triage',
        name: 'APK Static Triage Pipeline',
        category: 'Reverse Engineering',
        targetPlatform: 'Android APK · JADX / Apktool',
        status: 'Active',
        description:
          'Repeatable triage workflow combining Apktool manifest extraction, JADX source indexing, and MobSF rule checks into structured Markdown findings.',
        updatedAt: '2026-12-24T16:10:00Z',
        isDemo: true,
        tasks: [
          {
            id: 'task-201',
            title: 'Normalize AndroidManifest exported-component parser output',
            status: 'Done',
            assigneeAgentId: 'agent-reverser',
            priority: 'High',
          },
          {
            id: 'task-202',
            title: 'Map MobSF severity levels to Phantom finding taxonomy',
            status: 'In Progress',
            assigneeAgentId: 'agent-sentinel',
            priority: 'Medium',
          },
        ],
        history: [
          {
            id: 'hist-3',
            timestamp: '2026-12-24T16:10:00Z',
            summary: 'Attached demo manifest sample for APK Studio layout verification.',
            actor: 'Reverser',
          },
        ],
      },
      {
        id: 'proj-fedora-automation',
        name: 'Fedora Lab Provisioning',
        category: 'Automation',
        targetPlatform: 'Fedora Linux x86_64',
        status: 'Active',
        description:
          'Automated setup checklist and verification scripts for installing SDK Platform Tools, scrcpy, JADX, Frida CLI, and isolated Python virtualenvs.',
        updatedAt: '2026-12-23T11:30:00Z',
        isDemo: true,
        tasks: [
          {
            id: 'task-301',
            title: 'Verify udev rules template for USB vendor debugging',
            status: 'Todo',
            assigneeAgentId: 'agent-automator',
            priority: 'Medium',
          },
          {
            id: 'task-302',
            title: 'Document Wayland scrcpy clipboard and audio flags',
            status: 'Done',
            assigneeAgentId: 'agent-automator',
            priority: 'Low',
          },
        ],
        history: [
          {
            id: 'hist-4',
            timestamp: '2026-12-23T11:30:00Z',
            summary: 'Drafted initial workflow graph for environment health check.',
            actor: 'Automator',
          },
        ],
      },
      {
        id: 'proj-tls-audit',
        name: 'Local API Hardening Audit',
        category: 'Cybersecurity',
        targetPlatform: 'Express · Tauri 2 IPC',
        status: 'Paused',
        description:
          'Threat model and input validation review covering local RPC endpoints, cloud API proxy guards, and credential boundary isolation.',
        updatedAt: '2026-12-21T08:05:00Z',
        isDemo: true,
        tasks: [
          {
            id: 'task-401',
            title: 'Audit request size limits and model allowlist on /api/assistant',
            status: 'Done',
            assigneeAgentId: 'agent-sentinel',
            priority: 'High',
          },
        ],
        history: [
          {
            id: 'hist-5',
            timestamp: '2026-12-21T08:05:00Z',
            summary: 'Paused pending Tauri 2 capability manifest generation.',
            actor: 'Operator',
          },
        ],
      },
    ],
    chiefAgent: {
      id: 'agent-chief',
      name: 'Phantom Chief',
      title: 'Chief Orchestrator & Delegation Coordinator',
      status: 'Ready',
      model: 'gemini-helium',
      routingMode: 'Auto-recommend',
      requireApprovalForDelegation: true,
      enforceProjectPermissions: true,
      maxConcurrentDelegations: 4,
      systemPrompt:
        'Coordinate PHANTOM specialists systematically: Think, Plan, Execute, Verify. Decompose operator goals into scoped tasks, respect each specialist project boundary and MCP tool permissions, require approval before write or device actions, and never claim live execution inside browser sandbox mode.',
      updatedAt: '2026-12-25T09:15:00Z',
    },
    agents: [
      {
        id: 'agent-architect',
        name: 'Architect',
        role: 'Systems & Protocol Planner',
        specialty: 'Tauri 2 architecture, threat modeling, IPC contracts',
        status: 'Active',
        model: 'gemini-helium',
        permissionScope: 'Read-only',
        systemPrompt:
          'Think systematically before execution. Break engineering requests into concrete architecture boundaries, failure modes, and verifiable acceptance criteria.',
        assignedSkillIds: ['skill-threat-model', 'skill-tauri-ipc'],
        teamId: 'team-core-arch',
        projectAccessMode: 'All',
        allowedProjectIds: ['proj-oppo-companion', 'proj-apk-triage', 'proj-fedora-automation', 'proj-tls-audit'],
        assignedMcpServerIds: ['mcp-filesystem'],
        assignedMcpTools: ['mcp-filesystem:read_project_file', 'mcp-filesystem:list_artifacts'],
        tasksCompleted: 14,
        lastAction: 'Reviewed WSS pinning contract for OPPO Companion Bridge',
        isDemo: true,
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-25T09:15:00Z',
      },
      {
        id: 'agent-reverser',
        name: 'Reverser',
        role: 'Android & Binary Analyst',
        specialty: 'APK manifests, DEX analysis, JADX/Apktool triage',
        status: 'Active',
        model: 'gemini-4-hydrogen',
        permissionScope: 'Approval required',
        systemPrompt:
          'Analyze Android manifests, permissions, exported components, and decompiled Java/Kotlin snippets carefully. Cite exact lines and distinguish facts from hypotheses.',
        assignedSkillIds: ['skill-manifest-audit', 'skill-jadx-notes'],
        teamId: 'team-re-sec',
        projectAccessMode: 'Restricted',
        allowedProjectIds: ['proj-apk-triage', 'proj-oppo-companion'],
        assignedMcpServerIds: ['mcp-android', 'mcp-mobsf'],
        assignedMcpTools: ['mcp-android:apktool_decode', 'mcp-mobsf:mobsf_scan_summary'],
        tasksCompleted: 9,
        lastAction: 'Flagged exported InspectorActivity deep-link surface',
        isDemo: true,
        createdAt: '2026-12-20T10:05:00Z',
        updatedAt: '2026-12-25T08:42:00Z',
      },
      {
        id: 'agent-sentinel',
        name: 'Sentinel',
        role: 'Security & Verification Lead',
        specialty: 'OWASP MASVS, remediation verification, policy checks',
        status: 'Active',
        model: 'gemini-helium',
        permissionScope: 'Approval required',
        systemPrompt:
          'Evaluate findings against OWASP MASVS and secure coding baselines. Provide minimal, testable remediations and explicit verification steps.',
        assignedSkillIds: ['skill-masvs-check', 'skill-threat-model'],
        teamId: 'team-re-sec',
        projectAccessMode: 'All',
        allowedProjectIds: ['proj-oppo-companion', 'proj-apk-triage', 'proj-fedora-automation', 'proj-tls-audit'],
        assignedMcpServerIds: ['mcp-filesystem', 'mcp-mobsf'],
        assignedMcpTools: ['mcp-filesystem:read_project_file', 'mcp-mobsf:mobsf_scan_summary'],
        tasksCompleted: 17,
        lastAction: 'Scored sample findings in Security Centre',
        isDemo: true,
        createdAt: '2026-12-20T10:10:00Z',
        updatedAt: '2026-12-25T07:55:00Z',
      },
      {
        id: 'agent-automator',
        name: 'Automator',
        role: 'Workflow & Device Engineer',
        specialty: 'ADB flows, Appium scripts, Fedora shell automation',
        status: 'Idle',
        model: 'gemini-3.5-flash-lite',
        permissionScope: 'Workspace write',
        systemPrompt:
          'Design deterministic, idempotent automation steps for Fedora Linux and Android devices. Always include dry-run previews and rollback guidance.',
        assignedSkillIds: ['skill-adb-check', 'skill-fedora-prep'],
        teamId: 'team-lab-auto',
        projectAccessMode: 'Restricted',
        allowedProjectIds: ['proj-fedora-automation', 'proj-oppo-companion'],
        assignedMcpServerIds: ['mcp-android', 'mcp-filesystem'],
        assignedMcpTools: ['mcp-android:adb_list_devices', 'mcp-android:adb_logcat_tail', 'mcp-filesystem:write_report'],
        tasksCompleted: 11,
        lastAction: 'Updated Fedora Wayland scrcpy profile notes',
        isDemo: true,
        createdAt: '2026-12-20T10:15:00Z',
        updatedAt: '2026-12-24T22:18:00Z',
      },
      {
        id: 'agent-builder',
        name: 'Builder',
        role: 'Full-Stack & Rust/TS Engineer',
        specialty: 'React, TypeScript, Express APIs, Tauri Rust bridges',
        status: 'Idle',
        model: 'gemini-4-hydrogen',
        permissionScope: 'Workspace write',
        systemPrompt:
          'Write clean, typed TypeScript and Rust interfaces with explicit error handling and minimal dependencies. Never hardcode secrets or fake external connections.',
        assignedSkillIds: ['skill-tauri-ipc'],
        teamId: 'team-core-arch',
        projectAccessMode: 'Restricted',
        allowedProjectIds: ['proj-oppo-companion', 'proj-tls-audit'],
        assignedMcpServerIds: ['mcp-filesystem'],
        assignedMcpTools: ['mcp-filesystem:read_project_file', 'mcp-filesystem:write_report'],
        tasksCompleted: 22,
        lastAction: 'Drafted PhantomRuntime service interface contracts',
        isDemo: true,
        createdAt: '2026-12-20T10:20:00Z',
        updatedAt: '2026-12-24T17:10:00Z',
      },
    ],
    agentTeams: [
      {
        id: 'team-core-arch',
        name: 'Core Architecture',
        description: 'System boundaries, Tauri 2 IPC bridge contracts, and desktop/companion protocol engineering.',
        leadAgentId: 'agent-architect',
        memberAgentIds: ['agent-architect', 'agent-builder'],
        defaultScope: 'Read-only',
        allowedProjectIds: ['proj-oppo-companion', 'proj-tls-audit'],
        createdAt: '2026-12-20T10:30:00Z',
        isDemo: true,
      },
      {
        id: 'team-re-sec',
        name: 'Mobile RE & Security',
        description: 'Static APK triage, manifest export review, OWASP MASVS mapping, and remediation verification.',
        leadAgentId: 'agent-sentinel',
        memberAgentIds: ['agent-reverser', 'agent-sentinel'],
        defaultScope: 'Approval required',
        allowedProjectIds: ['proj-apk-triage', 'proj-oppo-companion', 'proj-tls-audit'],
        createdAt: '2026-12-20T10:35:00Z',
        isDemo: true,
      },
      {
        id: 'team-lab-auto',
        name: 'Lab Automation',
        description: 'Fedora workstation setup checks, ADB preflight routines, and repeatable workflow pipelines.',
        leadAgentId: 'agent-automator',
        memberAgentIds: ['agent-automator'],
        defaultScope: 'Workspace write',
        allowedProjectIds: ['proj-fedora-automation', 'proj-oppo-companion'],
        createdAt: '2026-12-20T10:40:00Z',
        isDemo: true,
      },
    ],
    delegations: [
      {
        id: 'DLG-104',
        title: 'Audit exported InspectorActivity deep-link surface',
        objective: 'Inspect AndroidManifest.xml export flags and deep-link filters for phantom://inspect.',
        requestedBy: 'Phantom Chief',
        targetAgentId: 'agent-reverser',
        teamId: 'team-re-sec',
        projectId: 'proj-apk-triage',
        linkedTaskId: 'task-201',
        priority: 'High',
        status: 'Simulated',
        executionMode: 'demo-simulated',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        modelAssigned: 'gemini-4-hydrogen',
        rationale: 'Matched binary/APK analysis keywords (manifest, exported) via deterministic demo routing.',
        traceSteps: [
          '[DLG-104] Validated target specialist Reverser (Approval required).',
          'Recorded model slot assignment: gemini-4-hydrogen.',
          'Snapshot skills: Manifest Export Audit, JADX Entry-Point Mapping',
          'Snapshot MCP tools: mcp-android:apktool_decode, mcp-mobsf:mobsf_scan_summary',
          'Stopped at browser sandbox boundary — awaiting live cloud or Tauri 2 orchestrator adapter.',
        ],
        skillsSnapshot: ['Manifest Export Audit', 'JADX Entry-Point Mapping'],
        mcpToolsSnapshot: ['mcp-android:apktool_decode', 'mcp-mobsf:mobsf_scan_summary'],
        note: 'Demo record for inspecting delegation flow.',
        createdAt: '2026-12-25T08:40:00Z',
        updatedAt: '2026-12-25T08:42:00Z',
      },
      {
        id: 'DLG-103',
        title: 'Map Tauri 2 IPC trait boundary for ADB & scrcpy',
        objective: 'Review TypeScript service contracts in src/services/contracts.ts and note Rust invoke mappings.',
        requestedBy: 'Phantom Chief',
        targetAgentId: 'agent-architect',
        teamId: 'team-core-arch',
        projectId: 'proj-oppo-companion',
        linkedTaskId: 'task-102',
        priority: 'High',
        status: 'Completed',
        executionMode: 'demo-simulated',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        modelAssigned: 'gemini-helium',
        rationale: 'Matched architecture & planning keywords (tauri, ipc, contract) via deterministic demo routing.',
        traceSteps: [
          '[DLG-103] Validated target specialist Architect (Read-only).',
          'Recorded model slot assignment: gemini-helium.',
          'Snapshot skills: IPC & API Threat Modelling, Tauri 2 Command Contract',
          'Marked Completed after manual operator review.',
        ],
        skillsSnapshot: ['IPC & API Threat Modelling', 'Tauri 2 Command Contract'],
        mcpToolsSnapshot: ['mcp-filesystem:read_project_file', 'mcp-filesystem:list_artifacts'],
        note: 'Verified manually by Lab Operator.',
        createdAt: '2026-12-24T17:12:00Z',
        updatedAt: '2026-12-25T09:05:00Z',
      },
      {
        id: 'DLG-102',
        title: 'Check udev permissions checklist for OPPO USB transport',
        objective: 'Document vendor 0x22d9 verification steps prior to pairing on Fedora 42.',
        requestedBy: 'Lab Operator',
        targetAgentId: 'agent-automator',
        teamId: 'team-lab-auto',
        projectId: 'proj-fedora-automation',
        linkedTaskId: 'task-301',
        priority: 'Medium',
        status: 'Queued',
        executionMode: 'demo-simulated',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        modelAssigned: 'gemini-3.5-flash-lite',
        rationale: 'Matched device & workflow automation keywords (oppo, usb, udev, fedora).',
        traceSteps: [
          '[DLG-102] Queued for Automator (Workspace write).',
          'Awaiting operator approval or native Fedora bridge availability.',
        ],
        skillsSnapshot: ['ADB Device Preflight', 'Fedora Lab Environment Check'],
        mcpToolsSnapshot: ['mcp-android:adb_list_devices'],
        createdAt: '2026-12-24T14:20:00Z',
        updatedAt: '2026-12-24T14:20:00Z',
      },
    ],
    agentExecutions: [
      {
        id: 'EXE-305',
        delegationId: 'DLG-103',
        timestamp: '2026-12-25T09:05:00Z',
        actor: 'Lab Operator',
        agentId: 'agent-architect',
        agentName: 'Architect',
        teamName: 'Core Architecture',
        projectName: 'OPPO Companion Bridge',
        model: 'gemini-helium',
        action: 'Delegation marked Completed after review: Map Tauri 2 IPC trait boundary',
        outcome: 'Completed',
        duration: '0.1s',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        detail: 'Operator reviewed dry-run delegation record and confirmed completion inside local demo history.',
        skillsUsed: ['IPC & API Threat Modelling', 'Tauri 2 Command Contract'],
        mcpToolsUsed: ['mcp-filesystem:read_project_file', 'mcp-filesystem:list_artifacts'],
      },
      {
        id: 'EXE-304',
        delegationId: 'DLG-104',
        timestamp: '2026-12-25T08:42:00Z',
        actor: 'Phantom Chief',
        agentId: 'agent-reverser',
        agentName: 'Reverser',
        teamName: 'Mobile RE & Security',
        projectName: 'APK Static Triage Pipeline',
        model: 'gemini-4-hydrogen',
        action: 'Simulated dispatch: Audit exported InspectorActivity deep-link surface',
        outcome: 'Simulated',
        duration: '0.1s',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        detail: 'Dry-run delegation recorded with APK analysis skill and MCP tool snapshot. No live LLM inference executed.',
        skillsUsed: ['Manifest Export Audit', 'JADX Entry-Point Mapping'],
        mcpToolsUsed: ['mcp-android:apktool_decode', 'mcp-mobsf:mobsf_scan_summary'],
      },
      {
        id: 'EXE-303',
        timestamp: '2026-12-25T07:55:00Z',
        actor: 'Lab Operator',
        agentId: 'agent-sentinel',
        agentName: 'Sentinel',
        teamName: 'Mobile RE & Security',
        projectName: 'APK Static Triage Pipeline',
        model: 'gemini-helium',
        action: 'Updated permission scope to Approval required',
        outcome: 'Config',
        duration: '0.0s',
        adapterLabel: 'Local Workspace Store',
        detail: 'Policy update persisted in browser sandbox state.',
        skillsUsed: ['OWASP MASVS Review', 'IPC & API Threat Modelling'],
        mcpToolsUsed: ['mcp-mobsf:mobsf_scan_summary'],
      },
      {
        id: 'EXE-302',
        delegationId: 'DLG-102',
        timestamp: '2026-12-24T14:20:00Z',
        actor: 'Lab Operator',
        agentId: 'agent-automator',
        agentName: 'Automator',
        teamName: 'Lab Automation',
        projectName: 'Fedora Lab Provisioning',
        model: 'gemini-3.5-flash-lite',
        action: 'Queued delegation: Check udev permissions checklist for OPPO USB transport',
        outcome: 'Queued',
        duration: '0.1s',
        adapterLabel: 'Demo Orchestrator Adapter (No live AI)',
        detail: 'Delegation placed in queue pending USB transport bridge or manual verification.',
        skillsUsed: ['ADB Device Preflight', 'Fedora Lab Environment Check'],
        mcpToolsUsed: ['mcp-android:adb_list_devices'],
      },
    ],
    approvals: [
      {
        id: 'appr-1',
        title: 'Attach Frida script template to OPPO debug checklist',
        agentName: 'Reverser',
        projectName: 'APK Static Triage Pipeline',
        actionType: 'Script Template Change',
        riskLevel: 'High',
        requestedAt: '2026-12-25T08:42:00Z',
        detail:
          'Proposes adding a read-only SSL context inspection snippet to the local analysis playbook. No device execution will occur in browser preview.',
        status: 'Pending',
      },
      {
        id: 'appr-2',
        title: 'Restrict InspectorActivity export flag in sample manifest',
        agentName: 'Sentinel',
        projectName: 'OPPO Companion Bridge',
        actionType: 'Remediation Proposal',
        riskLevel: 'Medium',
        requestedAt: '2026-12-25T07:55:00Z',
        detail:
          'Recommend changing android:exported="true" to "false" on .debug.InspectorActivity for release builds and gating with a signature permission.',
        status: 'Pending',
      },
      {
        id: 'appr-3',
        title: 'Export static triage summary to Reports & Logs',
        agentName: 'Automator',
        projectName: 'Fedora Lab Provisioning',
        actionType: 'Report Export',
        riskLevel: 'Low',
        requestedAt: '2026-12-24T22:18:00Z',
        detail:
          'Stores a timestamped local snapshot of the demo workflow execution trace inside the browser workspace history.',
        status: 'Pending',
      },
    ],
    activities: [
      {
        id: 'act-1',
        timestamp: '2026-12-25T09:15:00Z',
        actor: 'Architect',
        action: 'Updated TLS pinning notes in OPPO Companion Bridge',
        module: 'Projects',
        outcome: 'Completed',
      },
      {
        id: 'act-2',
        timestamp: '2026-12-25T08:42:00Z',
        actor: 'Reverser',
        action: 'Queued approval for Frida template addition',
        module: 'APK Studio',
        outcome: 'Warning',
      },
      {
        id: 'act-3',
        timestamp: '2026-12-25T07:55:00Z',
        actor: 'Sentinel',
        action: 'Opened remediation proposal for InspectorActivity',
        module: 'Security Centre',
        outcome: 'Info',
      },
      {
        id: 'act-4',
        timestamp: '2026-12-24T22:18:00Z',
        actor: 'Automator',
        action: 'Saved draft APK triage workflow graph',
        module: 'Automation Studio',
        outcome: 'Completed',
      },
      {
        id: 'act-5',
        timestamp: '2026-12-24T19:40:00Z',
        actor: 'Operator',
        action: 'Initialised demo workspace state (browser sandbox)',
        module: 'Settings',
        outcome: 'Info',
      },
    ],
    chatMessages: [
      {
        id: 'msg-welcome',
        role: 'assistant',
        content:
          'PHANTOM Assistant ready. Select a project context, specialist agent, and cloud model to begin. This session uses the server-side cloud AI gateway exclusively — no local LLM inference runs on your device, and no native Fedora tools are executed from the browser preview.',
        timestamp: '2026-12-25T09:00:00Z',
        model: 'System',
        agentName: 'Phantom Orchestrator',
      },
    ],
    apkArtifacts: DEMO_APK_ARTIFACTS,
    apkAnalysisHistory: DEMO_APK_ANALYSIS_HISTORY,
    devices: DEMO_ANDROID_DEVICES,
    deviceScreenshots: DEMO_DEVICE_SCREENSHOTS,
    deviceLogs: DEMO_DEVICE_LOGS,
    securityScopes: DEMO_SECURITY_SCOPES,
    securityAssessments: DEMO_SECURITY_ASSESSMENTS,
    findings: [
      {
        id: 'FND-001',
        title: 'Exported debug activity accepts unguarded deep links',
        severity: 'High',
        status: 'Open',
        component: 'lab.phantom.companion.demo/.debug.InspectorActivity',
        projectId: 'proj-apk-triage',
        assessmentId: 'ASM-201',
        dataOrigin: 'simulated-demo',
        evidence:
          'AndroidManifest.xml declares android:exported="true" with VIEW intent filter for phantom://inspect and no android:permission requirement.',
        remediation:
          'Set android:exported="false" in release variants or move InspectorActivity to the debug sourceSet only.',
        discoveredAt: '2026-12-24T16:05:00Z',
      },
      {
        id: 'FND-002',
        title: 'android:debuggable enabled in sample APK archive',
        severity: 'Medium',
        status: 'Open',
        component: 'AndroidManifest.xml (<application>)',
        projectId: 'proj-apk-triage',
        assessmentId: 'ASM-201',
        dataOrigin: 'simulated-demo',
        evidence:
          'Application element specifies android:debuggable="true", allowing runtime debugger attachment and heap inspection.',
        remediation:
          'Enforce debuggable false on release buildTypes in build.gradle.kts and verify via apksigner/aapt2 in CI.',
        discoveredAt: '2026-12-24T16:06:00Z',
      },
      {
        id: 'FND-003',
        title: 'Excessive READ_LOGS permission declared in manifest',
        severity: 'Medium',
        status: 'Remediated',
        component: 'AndroidManifest.xml (<uses-permission>)',
        projectId: 'proj-oppo-companion',
        assessmentId: 'ASM-201',
        dataOrigin: 'simulated-demo',
        evidence:
          'Demo manifest requests android.permission.READ_LOGS which is restricted to signature/privileged apps on modern Android.',
        remediation:
          'Remove READ_LOGS from the companion app and stream logcat from the Fedora desktop host over authorized ADB.',
        discoveredAt: '2026-12-23T14:20:00Z',
      },
      {
        id: 'FND-004',
        title: 'Server-side AI request body limit and model allowlist verified',
        severity: 'Low',
        status: 'Verified',
        component: 'server.ts (/api/assistant)',
        projectId: 'proj-tls-audit',
        dataOrigin: 'simulated-demo',
        evidence:
          'POST /api/assistant enforces a 16,000-character message limit and validates model identifiers against ALLOWED_MODELS.',
        remediation: 'Continue enforcing strict schema validation when adding future cloud endpoints.',
        verificationNote: 'Reviewed server.ts route guard and payload boundary during Turn 1 setup.',
        discoveredAt: '2026-12-21T08:02:00Z',
        verifiedAt: '2026-12-21T08:05:00Z',
      },
      {
        id: 'FND-005',
        title: 'User CA trust override present in network security config',
        severity: 'Critical',
        status: 'Open',
        component: 'res/xml/network_security_config.xml',
        projectId: 'proj-apk-triage',
        assessmentId: 'ASM-202',
        dataOrigin: 'simulated-demo',
        requiresApproval: true,
        evidence:
          'debug-overrides block trusts user-installed certificates, acceptable only for non-production test builds.',
        remediation:
          'Confirm release builds strip debug-overrides and pin workstation TLS SPKI hash during pairing.',
        discoveredAt: '2026-12-24T16:10:00Z',
      },
    ],
    workflows: [
      {
        id: 'wf-apk-triage',
        name: 'Android APK Static Triage (Demo)',
        description:
          'Example visual workflow illustrating how a future Tauri 2 host chains Apktool, JADX, Sentinel review, and human approval.',
        variables: {
          apk_package: 'lab.phantom.companion.demo',
          build_variant: 'debug',
          target_sdk: '35',
        },
        nodes: [
          {
            id: 'n-import',
            label: 'Import APK Artifact',
            kind: 'Trigger',
            detail: 'Select local APK file and compute SHA-256 digest',
            x: 32,
            y: 120,
          },
          {
            id: 'n-apktool',
            label: 'Apktool Decode',
            kind: 'Tool',
            detail: 'Extract AndroidManifest.xml and resources (native host required)',
            x: 244,
            y: 40,
          },
          {
            id: 'n-jadx',
            label: 'JADX Decompile',
            kind: 'Tool',
            detail: 'Index DEX classes to Java source tree (native host required)',
            x: 244,
            y: 200,
          },
          {
            id: 'n-reverser',
            label: 'Reverser Analysis',
            kind: 'Agent',
            detail: 'Summarize exported components, permissions, and pinned endpoints',
            x: 460,
            y: 120,
          },
          {
            id: 'n-gate',
            label: 'Operator Approval',
            kind: 'Gate',
            detail: 'Pause for human review before storing or escalating findings',
            x: 672,
            y: 120,
          },
          {
            id: 'n-report',
            label: 'Write Finding Report',
            kind: 'Output',
            detail: 'Save structured report to Security Centre and Reports & Logs',
            x: 884,
            y: 120,
          },
        ],
        edges: [
          { id: 'e1', from: 'n-import', to: 'n-apktool' },
          { id: 'e2', from: 'n-import', to: 'n-jadx' },
          { id: 'e3', from: 'n-apktool', to: 'n-reverser' },
          { id: 'e4', from: 'n-jadx', to: 'n-reverser' },
          { id: 'e5', from: 'n-reverser', to: 'n-gate' },
          { id: 'e6', from: 'n-gate', to: 'n-report' },
        ],
      },
      {
        id: 'wf-conditional-audit',
        name: 'Conditional Risk Gate & ABI Loop (Demo)',
        description:
          'Demonstrates variable-driven branching (Condition) and bounded iteration (Loop) for dry-run security triage.',
        variables: {
          risk_level: 'High',
          abi_count: '2',
          target_scope: 'lab.phantom.companion.demo',
        },
        nodes: [
          {
            id: 'c-start',
            label: 'Start Assessment',
            kind: 'Trigger',
            detail: 'Load authorized scope variables and artifact hashes',
            x: 32,
            y: 140,
          },
          {
            id: 'c-cond',
            label: 'Check Risk Level',
            kind: 'Condition',
            detail: 'Branch based on evaluated risk_level variable',
            conditionExpr: 'risk_level == High',
            x: 248,
            y: 140,
          },
          {
            id: 'c-gate',
            label: 'Approval Escalation',
            kind: 'Gate',
            detail: 'Require human sign-off for High/Critical scope',
            x: 472,
            y: 48,
          },
          {
            id: 'c-pass',
            label: 'Passive Summary',
            kind: 'Output',
            detail: 'Skip escalation and log passive check',
            x: 472,
            y: 232,
          },
          {
            id: 'c-loop',
            label: 'Iterate ABI Targets',
            kind: 'Loop',
            detail: 'Inspect native lib directories per ABI slice',
            loopCount: 2,
            x: 696,
            y: 48,
          },
          {
            id: 'c-inspect',
            label: 'Inspect .so Slice',
            kind: 'Tool',
            detail: 'Check ELF hardening flags for loop_index ABI',
            x: 916,
            y: 48,
          },
          {
            id: 'c-done',
            label: 'Store Audit Trace',
            kind: 'Output',
            detail: 'Append simulated trace to Reports & Logs',
            x: 916,
            y: 204,
          },
        ],
        edges: [
          { id: 'ce1', from: 'c-start', to: 'c-cond', branch: 'always' },
          { id: 'ce2', from: 'c-cond', to: 'c-gate', branch: 'true', label: 'true' },
          { id: 'ce3', from: 'c-cond', to: 'c-pass', branch: 'false', label: 'false' },
          { id: 'ce4', from: 'c-gate', to: 'c-loop', branch: 'always' },
          { id: 'ce5', from: 'c-loop', to: 'c-inspect', branch: 'loop-body', label: 'loop-body' },
          { id: 'ce6', from: 'c-loop', to: 'c-done', branch: 'always', label: 'after loop' },
        ],
      },
      {
        id: 'wf-device-preflight',
        name: 'OPPO Device Preflight Check (Demo)',
        description:
          'Dry-run checklist verifying ADB authorization, scrcpy compatibility, and workspace memory snapshot.',
        variables: {
          transport: 'usb',
          target_device: 'OPPO-CPH-PLAN',
        },
        nodes: [
          {
            id: 'd-start',
            label: 'Manual Start',
            kind: 'Trigger',
            detail: 'Triggered from Device Lab or quick action',
            x: 60,
            y: 120,
          },
          {
            id: 'd-adb',
            label: 'Check ADB Transport',
            kind: 'Tool',
            detail: 'Query usb/wifi transport via AdbBridge contract',
            x: 320,
            y: 120,
          },
          {
            id: 'd-sentinel',
            label: 'Policy Verification',
            kind: 'Agent',
            detail: 'Validate target serial matches paired OPPO profile',
            x: 580,
            y: 120,
          },
          {
            id: 'd-out',
            label: 'Log Session Ready',
            kind: 'Output',
            detail: 'Record result in Reports & Logs',
            x: 840,
            y: 120,
          },
        ],
        edges: [
          { id: 'de1', from: 'd-start', to: 'd-adb' },
          { id: 'de2', from: 'd-adb', to: 'd-sentinel' },
          { id: 'de3', from: 'd-sentinel', to: 'd-out' },
        ],
      },
    ],
    mcpServers: [
      {
        id: 'mcp-filesystem',
        name: 'Local Workspace FS (Planned)',
        transport: 'stdio',
        endpoint: 'phantom-mcp-fs --root ~/phantom-lab',
        connectionState: 'disconnected',
        tools: [
          { name: 'read_project_file', description: 'Read text files inside allowed workspace root', permission: 'Allow' },
          { name: 'list_artifacts', description: 'Enumerate APK and report artifacts', permission: 'Allow' },
          { name: 'write_report', description: 'Write generated Markdown reports', permission: 'Ask' },
        ],
      },
      {
        id: 'mcp-android',
        name: 'Android Analysis Bridge (Planned)',
        transport: 'stdio',
        endpoint: 'phantom-mcp-android',
        connectionState: 'disconnected',
        tools: [
          { name: 'adb_list_devices', description: 'List authorized ADB devices', permission: 'Allow' },
          { name: 'adb_logcat_tail', description: 'Fetch bounded logcat lines', permission: 'Ask' },
          { name: 'apktool_decode', description: 'Decode APK resources into temp workspace', permission: 'Ask' },
          { name: 'frida_attach', description: 'Attach instrumentation script to PID', permission: 'Deny' },
        ],
      },
      {
        id: 'mcp-mobsf',
        name: 'MobSF Static API (Not configured)',
        transport: 'SSE',
        endpoint: 'http://127.0.0.1:8000/mcp',
        connectionState: 'not-configured',
        tools: [
          { name: 'mobsf_scan_summary', description: 'Fetch static scan findings summary', permission: 'Allow' },
          { name: 'mobsf_upload', description: 'Submit archive for static analysis', permission: 'Ask' },
        ],
      },
    ],
    skills: [
      {
        id: 'skill-manifest-audit',
        name: 'Manifest Export Audit',
        category: 'Reverse Engineering',
        description: 'Inspect exported activities, services, receivers, and content providers for missing permission guards.',
        commandPattern: 'Inspect AndroidManifest.xml exported flags and deep-link filters',
        assignedAgentIds: ['agent-reverser'],
        enabled: true,
      },
      {
        id: 'skill-threat-model',
        name: 'IPC & API Threat Modelling',
        category: 'Cybersecurity',
        description: 'Enumerate trust boundaries, input validation gaps, and credential storage paths.',
        commandPattern: 'Map data flows, trust boundaries, and mitigation tests',
        assignedAgentIds: ['agent-architect', 'agent-sentinel'],
        enabled: true,
      },
      {
        id: 'skill-masvs-check',
        name: 'OWASP MASVS Review',
        category: 'Cybersecurity',
        description: 'Cross-check Android findings against MASVS storage, crypto, network, and platform controls.',
        commandPattern: 'Evaluate finding evidence against MASVS control IDs',
        assignedAgentIds: ['agent-sentinel'],
        enabled: true,
      },
      {
        id: 'skill-tauri-ipc',
        name: 'Tauri 2 Command Contract',
        category: 'AI Engineering',
        description: 'Generate strongly typed TypeScript interfaces aligned with Rust Tauri command handlers.',
        commandPattern: 'Define typed request/response bridge contracts for native host',
        assignedAgentIds: ['agent-architect', 'agent-builder'],
        enabled: true,
      },
      {
        id: 'skill-adb-check',
        name: 'ADB Device Preflight',
        category: 'Automation',
        description: 'Verify transport authorization, Android SDK level, and screen mirroring options.',
        commandPattern: 'Verify adb devices -l and scrcpy compatibility flags',
        assignedAgentIds: ['agent-automator'],
        enabled: true,
      },
      {
        id: 'skill-jadx-notes',
        name: 'JADX Entry-Point Mapping',
        category: 'Reverse Engineering',
        description: 'Trace application startup, networking clients, and certificate pinning helpers.',
        commandPattern: 'Locate Application subclass and TLS client initialization',
        assignedAgentIds: ['agent-reverser'],
        enabled: false,
      },
      {
        id: 'skill-fedora-prep',
        name: 'Fedora Lab Environment Check',
        category: 'Automation',
        description: 'Document installed Fedora package versions and udev rule compliance.',
        commandPattern: 'Verify platform-tools, java, python3, and scrcpy availability',
        assignedAgentIds: ['agent-automator'],
        enabled: true,
      },
    ],
    memories: [
      {
        id: 'mem-1',
        scope: 'Project',
        refLabel: 'OPPO Companion Bridge',
        title: 'Target device transport preference',
        content:
          'Primary Android test target is an OPPO device running ColorOS (Android 15). Prefer USB debugging during Frida/ADB sessions and paired wireless TLS only on trusted LAN.',
        updatedAt: '2026-12-25T09:10:00Z',
        tags: ['oppo', 'adb', 'tls'],
      },
      {
        id: 'mem-2',
        scope: 'Agent',
        refLabel: 'Architect',
        title: 'Cloud-only inference policy',
        content:
          'Never schedule or recommend local LLM runtimes (Ollama, llama.cpp, etc.) on the Fedora laptop. Route all reasoning tasks through configured server-side cloud AI gateways.',
        updatedAt: '2026-12-24T18:22:00Z',
        tags: ['policy', 'cloud-ai'],
      },
      {
        id: 'mem-3',
        scope: 'Knowledge',
        refLabel: 'Tauri 2 Migration',
        title: 'Host bridge separation pattern',
        content:
          'All UI modules consume interfaces from src/services/contracts.ts. When moving into a Fedora-native Tauri 2 shell, replace browserPhantomRuntime with Rust invoke() adapters.',
        updatedAt: '2026-12-23T15:00:00Z',
        tags: ['tauri', 'fedora', 'architecture'],
      },
      {
        id: 'mem-4',
        scope: 'Knowledge',
        refLabel: 'Android RE Notes',
        title: 'Debug-only CA trust checklist',
        content:
          'Confirm network_security_config.xml keeps debug-overrides outside release builds and enforces cleartextTrafficPermitted="false" at base-config level.',
        updatedAt: '2026-12-22T12:15:00Z',
        tags: ['android', 'tls', 'masvs'],
      },
    ],
    models: [
      {
        id: 'gemini-helium',
        provider: 'Google Gemini',
        displayName: 'Gemini Helium',
        tier: 'Default · Fast Reasoning',
        contextWindow: '1M tokens',
        capabilities: ['Chat', 'Code', 'Reasoning', 'JSON'],
        liveAvailability: 'Server-side live',
        demoRequests30d: 142,
        demoTokens30d: '684K',
      },
      {
        id: 'gemini-4-hydrogen',
        provider: 'Google Gemini',
        displayName: 'Gemini 4 Hydrogen',
        tier: 'Deep Technical',
        contextWindow: '1M tokens',
        capabilities: ['Chat', 'Code', 'Architecture'],
        liveAvailability: 'Server-side live',
        demoRequests30d: 58,
        demoTokens30d: '412K',
      },
      {
        id: 'gemini-3.5-flash-lite',
        provider: 'Google Gemini',
        displayName: 'Gemini 3.5 Flash Lite',
        tier: 'Low-Latency Utility',
        contextWindow: '1M tokens',
        capabilities: ['Chat', 'Triage', 'Summaries'],
        liveAvailability: 'Server-side live',
        demoRequests30d: 214,
        demoTokens30d: '295K',
      },
      {
        id: 'external-claude-slot',
        provider: 'Anthropic (Adapter Slot)',
        displayName: 'Cloud Provider Slot A',
        tier: 'Future adapter',
        contextWindow: 'Configurable',
        capabilities: ['Code Review', 'Long Context'],
        liveAvailability: 'Not configured',
        demoRequests30d: 0,
        demoTokens30d: '0',
      },
      {
        id: 'external-openai-slot',
        provider: 'OpenAI (Adapter Slot)',
        displayName: 'Cloud Provider Slot B',
        tier: 'Future adapter',
        contextWindow: 'Configurable',
        capabilities: ['Reasoning', 'Tool Calling'],
        liveAvailability: 'Planned',
        demoRequests30d: 0,
        demoTokens30d: '0',
      },
    ],
    reports: [
      {
        id: 'RPT-204',
        timestamp: '2026-12-25T09:14:00Z',
        module: 'Security Centre',
        summary: 'Demo static audit review for sample-companion-debug-2.4.1.apk (5 findings indexed)',
        duration: '0.4s',
        status: 'Warning',
        environment: 'Demo data · Browser sandbox',
      },
      {
        id: 'RPT-203',
        timestamp: '2026-12-24T22:20:00Z',
        module: 'Automation Studio',
        summary: 'Dry-run graph trace for Android APK Static Triage (6 nodes ordered)',
        duration: '1.2s',
        status: 'Simulated',
        environment: 'Demo data · Browser sandbox',
      },
      {
        id: 'RPT-202',
        timestamp: '2026-12-24T17:00:00Z',
        module: 'AI Model Gateway',
        summary: 'Validated server-side /api/assistant model allowlist & payload cap',
        duration: '0.2s',
        status: 'Passed',
        environment: 'Express server',
      },
      {
        id: 'RPT-201',
        timestamp: '2026-12-23T11:32:00Z',
        module: 'Device Lab',
        summary: 'Probed ADB host bridge — disconnected (expected outside Tauri 2 Fedora host)',
        duration: '0.1s',
        status: 'Failed',
        environment: 'Browser sandbox',
      },
    ],
    settings: {
      operatorName: 'Lab Operator',
      hostLabel: 'Fedora Linux Workstation (Planned Tauri 2 Host)',
      androidCompanionTarget: 'OPPO Android Companion (Unpaired)',
      defaultModel: 'gemini-helium',
      requireApprovalForWrite: true,
      showDemoIndicators: true,
      compactTables: false,
    },
  };
}
