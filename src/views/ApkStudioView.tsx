import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Code2,
  Copy,
  FileCode,
  FileDiff,
  FolderOpen,
  History,
  Info,
  PlugZap,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';
import { compareApkArtifacts } from '../state/engineeringLogic';
import { browserEngineeringAdapters, computeFileHashes } from '../services/engineeringAdapters';
import type { ApkArtifactRecord } from '../state/types';

type ApkTab =
  | 'overview'
  | 'manifest'
  | 'java'
  | 'smali'
  | 'resources'
  | 'compare'
  | 'history';

function formatBytes(bytes: number): string {
  const abs = Math.abs(bytes);
  if (abs < 1024) return `${abs} B`;
  if (abs < 1024 * 1024) return `${(abs / 1024).toFixed(1)} KB`;
  return `${(abs / (1024 * 1024)).toFixed(2)} MB`;
}

export function ApkStudioView() {
  const { state, importApkArtifact, recordApkAnalysis, logReport, notify } = useWorkspace();
  const [tab, setTab] = useState<ApkTab>('overview');
  const [selectedApkId, setSelectedApkId] = useState<string>(
    state.apkArtifacts[0]?.id ?? '',
  );
  const [baseCompareId, setBaseCompareId] = useState<string>(
    state.apkArtifacts[0]?.id ?? '',
  );
  const [targetCompareId, setTargetCompareId] = useState<string>(
    state.apkArtifacts[1]?.id ?? state.apkArtifacts[0]?.id ?? '',
  );
  const [javaIndex, setJavaIndex] = useState(0);
  const [smaliIndex, setSmaliIndex] = useState(0);
  const [resFilter, setResFilter] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [hashing, setHashing] = useState(false);
  const [adapterNotice, setAdapterNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeApk = useMemo(
    () => state.apkArtifacts.find((a) => a.id === selectedApkId) ?? state.apkArtifacts[0],
    [selectedApkId, state.apkArtifacts],
  );

  const baseApk = useMemo(
    () => state.apkArtifacts.find((a) => a.id === baseCompareId) ?? state.apkArtifacts[0],
    [baseCompareId, state.apkArtifacts],
  );

  const targetApk = useMemo(
    () =>
      state.apkArtifacts.find((a) => a.id === targetCompareId) ??
      state.apkArtifacts[1] ??
      state.apkArtifacts[0],
    [targetCompareId, state.apkArtifacts],
  );

  const comparison = useMemo(
    () => (baseApk && targetApk ? compareApkArtifacts(baseApk, targetApk) : null),
    [baseApk, targetApk],
  );

  const filteredResources = useMemo(() => {
    if (!activeApk) return [];
    const q = resFilter.trim().toLowerCase();
    if (!q) return activeApk.resources;
    return activeApk.resources.filter(
      (r) =>
        r.path.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.preview.toLowerCase().includes(q),
    );
  }, [activeApk, resFilter]);

  const bridgeRows = useMemo(() => browserEngineeringAdapters.getHealthSummary().filter((b) =>
    ['jadx', 'apktool', 'mobsf', 'frida'].includes(b.id),
  ), []);

  const handleFileImport = async (file: File | null | undefined) => {
    if (!file) return;
    setHashing(true);
    try {
      const digest = await computeFileHashes(file);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const artifactId = `apk-import-${Date.now()}`;
      const newArtifact: ApkArtifactRecord = {
        id: artifactId,
        fileName: safeName,
        packageName: 'pending.native.decode',
        versionName: 'unparsed (requires Apktool)',
        versionCode: 0,
        minSdk: 0,
        targetSdk: 0,
        sizeBytes: digest.sizeBytes,
        sizeLabel: formatBytes(digest.sizeBytes),
        sha256: digest.sha256,
        sha1: digest.sha1,
        signatureScheme: 'Unverified in browser — requires apksigner on Fedora host',
        debuggable: false,
        allowBackup: false,
        usesCleartextTraffic: false,
        source: 'local-import',
        importedAt: digest.computedAt,
        permissions: [],
        activities: [],
        manifestXml: `<!--\n  Local file imported: ${safeName}\n  Size: ${formatBytes(digest.sizeBytes)} (${digest.sizeBytes} bytes)\n  Actual SHA-256 (Web Crypto): ${digest.sha256}\n  Actual SHA-1   (Web Crypto): ${digest.sha1}\n\n  Binary AndroidManifest.xml decoding requires native Apktool on Fedora Tauri 2 host.\n  No file contents left your browser.\n-->`,
        javaFiles: [
          {
            path: 'NOTICE_DECOMPILER_DISCONNECTED.xml',
            language: 'xml',
            content:
              'JADX decompilation adapter is disconnected in browser preview.\n\nActual cryptographic digests were computed locally via Web Crypto API:\n' +
              `SHA-256: ${digest.sha256}\nSHA-1:   ${digest.sha1}\n\nConnect the Fedora-native Tauri 2 host to run JADX, Apktool, and MobSF against this archive.`,
          },
        ],
        smaliFiles: [
          {
            path: 'NOTICE_BAKSMALI_DISCONNECTED.smali',
            language: 'smali',
            content:
              '# Apktool/baksmali disassembly requires local JVM runtime on Fedora host.\n# File was hashed client-side only; zero bytes uploaded.',
          },
        ],
        resources: [],
        analysisSummary: [
          {
            category: 'Cryptographic Digest',
            severity: 'Low',
            note: 'SHA-256 and SHA-1 computed client-side via Web Crypto API (actual hash).',
          },
          {
            category: 'Native Analysis Pending',
            severity: 'Medium',
            note: 'Manifest XML, Java/Smali decompilation, and signature checks require Fedora Tauri 2 host adapters.',
          },
        ],
      };

      importApkArtifact(newArtifact, {
        id: `RUN-${Math.floor(100 + Math.random() * 899)}`,
        apkId: artifactId,
        fileName: safeName,
        tool: 'Web Crypto Hash',
        status: 'Hashed',
        dataOrigin: 'actual-hash',
        summary: `Computed real SHA-256 (${digest.sha256.slice(0, 12)}…) and SHA-1 locally. Zero bytes uploaded.`,
        timestamp: digest.computedAt,
      });

      setSelectedApkId(artifactId);
      setJavaIndex(0);
      setSmaliIndex(0);
      setTab('overview');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to hash selected file.';
      notify(msg, 'warning');
    } finally {
      setHashing(false);
    }
  };

  const handleCopyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(`Copied ${label} to clipboard.`, 'info');
    } catch {
      notify('Clipboard unavailable in this browser context.', 'warning');
    }
  };

  const handleProbeAdapter = async (id: string, name: string) => {
    setAdapterNotice(null);
    try {
      if (id === 'jadx') await browserEngineeringAdapters.jadx.decompileApk(activeApk?.fileName ?? '', '/tmp/phantom-jadx');
      if (id === 'apktool') await browserEngineeringAdapters.apktool.decodeResources(activeApk?.fileName ?? '', '/tmp/phantom-apktool');
      if (id === 'mobsf') await browserEngineeringAdapters.mobsf.submitStaticScan(activeApk?.fileName ?? '');
      if (id === 'frida') await browserEngineeringAdapters.frida.listProcesses('unpaired');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `${name} unavailable.`;
      setAdapterNotice(msg);
      if (activeApk) {
        recordApkAnalysis({
          apkId: activeApk.id,
          fileName: activeApk.fileName,
          tool: name,
          status: 'Unavailable',
          dataOrigin: 'bridge-unavailable',
          summary: msg,
        });
      }
      logReport({
        module: 'APK Studio',
        summary: `Probed ${name} adapter — unavailable in browser preview`,
        duration: '0.0s',
        status: 'Failed',
        environment: 'Browser sandbox',
      });
    }
  };

  if (!activeApk) return null;

  const isActualImport = activeApk.source === 'local-import';
  const javaFile = activeApk.javaFiles[javaIndex] ?? activeApk.javaFiles[0];
  const smaliFile = activeApk.smaliFiles[smaliIndex] ?? activeApk.smaliFiles[0];

  const tabs: Array<{ id: ApkTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Metadata & Hashes', icon: <Archive className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'manifest', label: 'Manifest', icon: <FileCode className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'java', label: 'Java Viewer', icon: <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'smali', label: 'Smali Viewer', icon: <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'resources', label: 'Resources', icon: <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'compare', label: 'Compare APKs', icon: <FileDiff className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'history', label: 'History & Adapters', icon: <History className="h-3.5 w-3.5" aria-hidden="true" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="APK Studio"
        subtitle="Static Android package inspection workspace with genuine local SHA-256/SHA-1 hashing, manifest review, Java/Smali viewers, resource browser, build comparison, and native Fedora tool adapters."
        demoNotice="JADX, Apktool, MobSF, and Frida adapters are disconnected in browser preview. Sample APKs are clearly marked Demo; imported files compute real client-side Web Crypto digests without leaving your device."
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".apk,.aab,.zip,.xapk"
              className="hidden"
              onChange={(e) => {
                void handleFileImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <PrimaryButton
              disabled={hashing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {hashing ? 'Hashing…' : 'Import APK / ZIP'}
            </PrimaryButton>
          </>
        }
      />

      {/* Artifact selector + Drop zone */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[#1F2330] rounded-lg border border-[#1F2330] overflow-hidden">
          <div className="bg-[#12141C] px-4 py-3 col-span-2 sm:col-span-2">
            <label htmlFor="apk-active-select" className="text-[11px] uppercase tracking-wider text-[#7F879E] block">
              Active Artifact
            </label>
            <select
              id="apk-active-select"
              value={activeApk.id}
              onChange={(e) => {
                setSelectedApkId(e.target.value);
                setJavaIndex(0);
                setSmaliIndex(0);
              }}
              className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-1.5 text-xs font-mono text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              {state.apkArtifacts.map((apk) => (
                <option key={apk.id} value={apk.id}>
                  {apk.fileName} ({apk.source === 'local-import' ? 'Actual hash' : 'Demo'})
                </option>
              ))}
            </select>
          </div>
          <div className="bg-[#12141C] px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Origin</p>
            <p className="mt-1.5">
              <StatusText
                tone={isActualImport ? 'success' : 'warning'}
                label={isActualImport ? 'Actual hash (local)' : 'Demo sample'}
              />
            </p>
          </div>
          <div className="bg-[#12141C] px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">SDK / Size</p>
            <p className="mt-1.5 text-xs font-mono text-[#E8EAF2]">
              {activeApk.minSdk > 0 ? `API ${activeApk.minSdk}–${activeApk.targetSdk}` : 'Unparsed'} · {activeApk.sizeLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFileImport(e.dataTransfer.files?.[0]);
          }}
          className={`flex items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-left transition-colors cursor-pointer ${
            dragActive
              ? 'border-[#7C6EF2] bg-[#1A1830]'
              : 'border-[#2B3042] bg-[#12141C] hover:border-[#3A4158]'
          }`}
        >
          <Upload className="h-4 w-4 text-[#A297F9] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#E8EAF2]">Drop .apk / .aab / .zip</p>
            <p className="text-[11px] text-[#7F879E] truncate">
              Computes local SHA-256 &amp; SHA-1 via Web Crypto
            </p>
          </div>
        </button>
      </div>

      {/* Tabs */}
      <div
        className="flex items-center gap-1 overflow-x-auto border-b border-[#1F2330] pb-px"
        role="tablist"
        aria-label="APK Studio sections"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-[#7C6EF2] text-[#E8EAF2]'
                : 'border-transparent text-[#7F879E] hover:text-[#E8EAF2]'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel>
            <PanelHeader
              title="Package Metadata & Cryptographic Hashes"
              subtitle={isActualImport ? 'Real Web Crypto digest computed locally.' : 'Simulated metadata for UI preview.'}
            />
            <dl className="divide-y divide-[#1F2330] text-xs">
              {[
                ['File name', activeApk.fileName],
                ['Package', activeApk.packageName],
                ['Version', activeApk.versionCode > 0 ? `${activeApk.versionName} (${activeApk.versionCode})` : activeApk.versionName],
                ['Archive size', `${activeApk.sizeLabel} (${activeApk.sizeBytes.toLocaleString()} bytes)`],
                ['Signature', activeApk.signatureScheme],
                ['Debuggable', activeApk.debuggable ? 'true (review required)' : 'false'],
                ['allowBackup', String(activeApk.allowBackup)],
                ['Cleartext traffic', String(activeApk.usesCleartextTraffic)],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_1fr] gap-3 px-5 py-2.5">
                  <dt className="text-[#7F879E]">{k}</dt>
                  <dd className="font-mono text-[#E8EAF2] break-all">{v}</dd>
                </div>
              ))}
              <div className="grid grid-cols-[140px_1fr_auto] items-start gap-3 px-5 py-2.5">
                <dt className="text-[#7F879E]">
                  SHA-256 ({isActualImport ? 'actual' : 'demo'})
                </dt>
                <dd className="font-mono text-[#A297F9] break-all">{activeApk.sha256}</dd>
                <button
                  type="button"
                  onClick={() => void handleCopyText('SHA-256', activeApk.sha256)}
                  aria-label="Copy SHA-256 hash"
                  className="text-[#7F879E] hover:text-[#E8EAF2] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-[140px_1fr_auto] items-start gap-3 px-5 py-2.5">
                <dt className="text-[#7F879E]">
                  SHA-1 ({isActualImport ? 'actual' : 'demo'})
                </dt>
                <dd className="font-mono text-[#5A8BE0] break-all">{activeApk.sha1}</dd>
                <button
                  type="button"
                  onClick={() => void handleCopyText('SHA-1', activeApk.sha1)}
                  aria-label="Copy SHA-1 hash"
                  className="text-[#7F879E] hover:text-[#E8EAF2] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </dl>
          </Panel>

          <div className="space-y-5">
            <Panel>
              <PanelHeader
                title="Declared Permissions"
                subtitle={`${activeApk.permissions.length} permission entries`}
              />
              {activeApk.permissions.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#7F879E]">
                  Binary manifest permissions are not parsed in browser preview. Connect Apktool on the Fedora host to extract permissions.
                </p>
              ) : (
                <div className="divide-y divide-[#1F2330]">
                  {activeApk.permissions.map((perm) => (
                    <div key={perm.name} className="px-5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[#E8EAF2] break-all">{perm.name}</span>
                        <StatusText
                          tone={perm.risk === 'Signature/Elevated' ? 'danger' : perm.risk === 'Runtime' ? 'warning' : 'muted'}
                          label={perm.risk}
                        />
                      </div>
                      <p className="mt-1 text-xs text-[#7F879E]">{perm.note}</p>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel>
              <PanelHeader title="Static Triage Summary" subtitle="High-level observations for this artifact" />
              <div className="divide-y divide-[#1F2330]">
                {activeApk.analysisSummary.map((row) => (
                  <div key={row.category} className="px-5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#E8EAF2]">{row.category}</span>
                      <StatusText
                        tone={row.severity === 'High' ? 'danger' : row.severity === 'Medium' ? 'warning' : 'info'}
                        label={row.severity}
                      />
                    </div>
                    <p className="mt-1 text-xs text-[#7F879E]">{row.note}</p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'manifest' && (
        <Panel>
          <PanelHeader
            title="AndroidManifest.xml"
            subtitle={isActualImport ? 'Placeholder notice — real decode requires native Apktool.' : 'Demo XML sample for layout and audit preview.'}
            action={
              <SecondaryButton onClick={() => void handleCopyText('Manifest XML', activeApk.manifestXml)}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy XML
              </SecondaryButton>
            }
          />
          <pre className="overflow-x-auto p-5 text-[12px] leading-relaxed font-mono text-[#D1D6E6] bg-[#0D0F16] rounded-b-lg">
            <code>{activeApk.manifestXml}</code>
          </pre>
        </Panel>
      )}

      {tab === 'java' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <Panel>
            <PanelHeader title="Decompiled Classes" subtitle="JADX adapter preview" />
            <div className="divide-y divide-[#1F2330]">
              {activeApk.javaFiles.map((file, idx) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setJavaIndex(idx)}
                  className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    idx === javaIndex ? 'bg-[#1A1830] text-[#E8EAF2]' : 'text-[#A4ABBF] hover:bg-[#171A24]'
                  }`}
                >
                  <p className="font-mono text-[11px] break-all">{file.path}</p>
                  <p className="mt-0.5 text-[11px] text-[#7F879E]">{file.language}</p>
                </button>
              ))}
            </div>
          </Panel>
          <Panel>
            <PanelHeader
              title={javaFile.path}
              subtitle={isActualImport ? 'Decompiler disconnected' : 'Representative Java-like demo source'}
              action={
                <SecondaryButton onClick={() => void handleCopyText(javaFile.path, javaFile.content)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy
                </SecondaryButton>
              }
            />
            <pre className="overflow-x-auto p-5 text-[12px] leading-relaxed font-mono text-[#D1D6E6] bg-[#0D0F16] rounded-b-lg">
              <code>{javaFile.content}</code>
            </pre>
          </Panel>
        </div>
      )}

      {tab === 'smali' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <Panel>
            <PanelHeader title="Smali Disassembly" subtitle="Apktool / baksmali preview" />
            <div className="divide-y divide-[#1F2330]">
              {activeApk.smaliFiles.map((file, idx) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSmaliIndex(idx)}
                  className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    idx === smaliIndex ? 'bg-[#1A1830] text-[#E8EAF2]' : 'text-[#A4ABBF] hover:bg-[#171A24]'
                  }`}
                >
                  <p className="font-mono text-[11px] break-all">{file.path}</p>
                  <p className="mt-0.5 text-[11px] text-[#7F879E]">smali</p>
                </button>
              ))}
            </div>
          </Panel>
          <Panel>
            <PanelHeader
              title={smaliFile.path}
              subtitle={isActualImport ? 'Baksmali disconnected' : 'Representative Dalvik bytecode sample'}
              action={
                <SecondaryButton onClick={() => void handleCopyText(smaliFile.path, smaliFile.content)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy
                </SecondaryButton>
              }
            />
            <pre className="overflow-x-auto p-5 text-[12px] leading-relaxed font-mono text-[#D1D6E6] bg-[#0D0F16] rounded-b-lg">
              <code>{smaliFile.content}</code>
            </pre>
          </Panel>
        </div>
      )}

      {tab === 'resources' && (
        <Panel>
          <PanelHeader
            title="Resource Browser"
            subtitle="Decoded res/ XML, strings, and archive asset inventory"
            action={
              <input
                type="search"
                value={resFilter}
                onChange={(e) => setResFilter(e.target.value)}
                placeholder="Filter path or type…"
                aria-label="Filter APK resources"
                className="w-48 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#636B82] focus:border-[#7C6EF2] focus:outline-none"
              />
            }
          />
          {filteredResources.length === 0 ? (
            <p className="px-5 py-8 text-xs text-[#7F879E]">
              {activeApk.resources.length === 0
                ? 'No decoded resources available for this imported file in browser preview.'
                : 'No resources match the current filter.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1F2330] text-[11px] uppercase tracking-wider text-[#7F879E]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Resource Path</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Size</th>
                    <th className="px-5 py-2.5 font-medium">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2330]">
                  {filteredResources.map((res) => (
                    <tr key={res.path} className="hover:bg-[#171A24]/60">
                      <td className="px-5 py-2.5 font-mono text-[#E8EAF2]">{res.path}</td>
                      <td className="px-4 py-2.5 text-[#A4ABBF]">{res.type}</td>
                      <td className="px-4 py-2.5 font-mono text-[#7F879E]">{res.sizeLabel}</td>
                      <td className="px-5 py-2.5 text-[#7F879E] font-mono break-all">{res.preview}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'compare' && comparison && baseApk && targetApk && (
        <div className="space-y-5">
          <Panel>
            <PanelHeader
              title="Build Comparison"
              subtitle="Diff permissions, exported activities, manifest security flags, SDK levels, and archive size."
            />
            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div>
                <label htmlFor="apk-base-select" className="text-[11px] uppercase tracking-wider text-[#7F879E]">
                  Base Build
                </label>
                <select
                  id="apk-base-select"
                  value={baseApk.id}
                  onChange={(e) => setBaseCompareId(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  {state.apkArtifacts.map((a) => (
                    <option key={a.id} value={a.id}>{a.fileName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="apk-target-select" className="text-[11px] uppercase tracking-wider text-[#7F879E]">
                  Target Build
                </label>
                <select
                  id="apk-target-select"
                  value={targetApk.id}
                  onChange={(e) => setTargetCompareId(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  {state.apkArtifacts.map((a) => (
                    <option key={a.id} value={a.id}>{a.fileName}</option>
                  ))}
                </select>
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F2330] rounded-lg border border-[#1F2330] overflow-hidden">
            <div className="bg-[#12141C] px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Size Delta</p>
              <p className="mt-1 text-sm font-mono text-[#E8EAF2]">
                {comparison.sizeDeltaBytes >= 0 ? '+' : '-'}
                {formatBytes(comparison.sizeDeltaBytes)}
              </p>
            </div>
            <div className="bg-[#12141C] px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Permissions Diff</p>
              <p className="mt-1 text-sm font-mono text-[#E8EAF2]">
                <span className="text-[#D9534F]">+{comparison.addedPermissions.length}</span>{' / '}
                <span className="text-[#2EB872]">-{comparison.removedPermissions.length}</span>
              </p>
            </div>
            <div className="bg-[#12141C] px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Exported Activities</p>
              <p className="mt-1 text-sm font-mono text-[#E8EAF2]">
                <span className="text-[#D9534F]">+{comparison.newlyExportedActivities.length}</span>{' / '}
                <span className="text-[#2EB872]">-{comparison.restrictedActivities.length}</span>
              </p>
            </div>
            <div className="bg-[#12141C] px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Manifest Flags</p>
              <p className="mt-1 text-sm font-mono text-[#A297F9]">{comparison.flagChanges.length} changed</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Permission & Export Changes" />
              <div className="divide-y divide-[#1F2330] text-xs">
                {comparison.removedPermissions.map((p) => (
                  <div key={`rm-${p}`} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#2EB872] break-all">- {p}</span>
                    <StatusText tone="success" label="Removed" />
                  </div>
                ))}
                {comparison.addedPermissions.map((p) => (
                  <div key={`add-${p}`} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#D9534F] break-all">+ {p}</span>
                    <StatusText tone="danger" label="Added" />
                  </div>
                ))}
                {comparison.restrictedActivities.map((a) => (
                  <div key={`ra-${a}`} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#2EB872] break-all">{a}</span>
                    <StatusText tone="success" label="No longer exported" />
                  </div>
                ))}
                {comparison.newlyExportedActivities.map((a) => (
                  <div key={`na-${a}`} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#D9534F] break-all">{a}</span>
                    <StatusText tone="danger" label="Newly exported" />
                  </div>
                ))}
                {comparison.removedPermissions.length === 0 &&
                  comparison.addedPermissions.length === 0 &&
                  comparison.restrictedActivities.length === 0 &&
                  comparison.newlyExportedActivities.length === 0 && (
                    <p className="px-5 py-6 text-[#7F879E]">No permission or exported-activity differences detected.</p>
                  )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Security Flags & SDK Changes" />
              <div className="divide-y divide-[#1F2330] text-xs">
                {comparison.flagChanges.map((fc) => (
                  <div key={fc.flag} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#E8EAF2]">{fc.flag}</span>
                    <span className="font-mono text-[#A4ABBF]">
                      {String(fc.base)} → <strong className={fc.target === false ? 'text-[#2EB872]' : 'text-[#D99B26]'}>{String(fc.target)}</strong>
                    </span>
                  </div>
                ))}
                {comparison.sdkChanges.map((sc) => (
                  <div key={sc.field} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <span className="font-mono text-[#E8EAF2]">{sc.field}</span>
                    <span className="font-mono text-[#A4ABBF]">
                      {sc.base} → {sc.target}
                    </span>
                  </div>
                ))}
                {comparison.flagChanges.length === 0 && comparison.sdkChanges.length === 0 && (
                  <p className="px-5 py-6 text-[#7F879E]">No manifest security flag or SDK level differences detected.</p>
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
          <Panel>
            <PanelHeader
              title="Analysis History"
              subtitle="Recorded Web Crypto hashes, demo triage runs, and adapter probes"
            />
            <div className="divide-y divide-[#1F2330]">
              {state.apkAnalysisHistory.map((run) => (
                <div key={run.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-[#7F879E]">{run.id}</span>
                      <span className="mx-2 text-[#2B3042]">·</span>
                      <span className="text-xs font-medium text-[#E8EAF2]">{run.tool}</span>
                      <span className="ml-2 font-mono text-[11px] text-[#A4ABBF]">{run.fileName}</span>
                    </div>
                    <StatusText
                      tone={
                        run.status === 'Hashed'
                          ? 'success'
                          : run.status === 'Unavailable'
                            ? 'danger'
                            : 'warning'
                      }
                      label={run.status === 'Hashed' ? 'Actual Hash' : run.status === 'Unavailable' ? 'Unavailable' : 'Simulated'}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[#7F879E] break-words">{run.summary}</p>
                  <p className="mt-1 text-[11px] font-mono text-[#636B82]">
                    {formatShortTimestamp(run.timestamp)}
                  </p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Reverse Engineering Adapters"
              subtitle="Tauri 2 host bridge interfaces (unconnected)"
            />
            {adapterNotice && (
              <div className="mx-4 mt-4 flex items-start gap-2 rounded-md border border-[#D9534F]/40 bg-[#D9534F]/10 p-3 text-xs text-[#E8EAF2]">
                <AlertTriangle className="h-4 w-4 text-[#D9534F] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{adapterNotice}</span>
              </div>
            )}
            <div className="divide-y divide-[#1F2330] mt-2">
              {bridgeRows.map((bridge) => (
                <div key={bridge.id} className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E8EAF2]">{bridge.name}</span>
                    <StatusText
                      tone={bridge.state === 'not-configured' ? 'warning' : 'danger'}
                      label={bridge.state === 'not-configured' ? 'Not configured' : 'Disconnected'}
                    />
                  </div>
                  <p className="font-mono text-[11px] text-[#636B82]">{bridge.binaryHint}</p>
                  <p className="text-xs text-[#7F879E]">{bridge.detail}</p>
                  <SecondaryButton
                    className="w-full"
                    onClick={() => void handleProbeAdapter(bridge.id, bridge.name)}
                  >
                    <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
                    Test {bridge.name} Adapter
                  </SecondaryButton>
                </div>
              ))}
            </div>
            <div className="border-t border-[#1F2330] px-4 py-3 flex items-start gap-2 text-[11px] text-[#7F879E]">
              <Info className="h-3.5 w-3.5 text-[#5A8BE0] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Frida dynamic instrumentation also requires an authorized scope rule and approval gate in Security Centre.
              </span>
            </div>
          </Panel>
        </div>
      )}

      {/* Honest footer warning when viewing demo data */}
      {!isActualImport && (
        <div className="flex items-center gap-2 text-xs text-[#7F879E]">
          <ShieldAlert className="h-3.5 w-3.5 text-[#D99B26] shrink-0" aria-hidden="true" />
          <span>
            Viewing simulated demo sample (<span className="font-mono">{activeApk.fileName}</span>). Import a local file above to compute real client-side SHA-256 and SHA-1 digests.
          </span>
        </div>
      )}
    </div>
  );
}
