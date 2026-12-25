import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  Monitor,
  PlugZap,
  Plus,
  RefreshCw,
  ScrollText,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui';
import { filterDeviceLogs, validateDeviceInput } from '../state/engineeringLogic';
import { browserEngineeringAdapters } from '../services/engineeringAdapters';
import {
  scrcpyStart,
  scrcpyStop,
  scrcpyListSessions,
  adbScreenshot,
  adbTap,
  adbSwipe,
  adbInputText,
  adbKeyEvent,
  adbLaunchApp,
  adbStopApp,
  adbListPackages,
  isTauriAvailable,
  getDeviceProperties,
  adaptAdbDevices,
} from '../services/nativeBridge';
import type { AndroidDeviceRecord, DeviceLogEntry } from '../state/types';

type DeviceTab = 'inventory' | 'mirroring' | 'screenshots' | 'logcat' | 'adapters';

export function DeviceLabView() {
  const {
    state,
    addDevice,
    removeDevice,
    addDeviceLog,
    logReport,
    notify,
    adbDiscovery,
    refreshNativeStatus,
    nativeStatusLoading,
  } = useWorkspace();
  const [tab, setTab] = useState<DeviceTab>('inventory');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(state.devices[0]?.id ?? '');
  const [probeError, setProbeError] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [nativeScreenshots, setNativeScreenshots] = useState<Array<{
    id: string;
    capturedAt: string;
    sizeBytes: number;
    pngBase64: string;
  }>>([]);
  const [scrcpySession, setScrcpySession] = useState<{
    sessionId: string;
    serial: string;
    pid: number;
    status: string;
    reason: string | null;
  } | null>(null);
  const [deviceProps, setDeviceProps] = useState<Array<{ key: string; value: string }>>([]);
  const [installedPackages, setInstalledPackages] = useState<string[]>([]);
  const [controlResult, setControlResult] = useState<{ tool: string; success: boolean; output: any; error?: string } | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);

  // Add device form
  const [label, setLabel] = useState('');
  const [model, setModel] = useState('');
  const [manufacturer, setManufacturer] = useState('OPPO');
  const [androidVersion, setAndroidVersion] = useState('Android 15 (ColorOS)');
  const [transport, setTransport] = useState<'usb' | 'wifi-tls'>('usb');
  const [endpoint, setEndpoint] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Mirroring settings (prepared for scrcpy adapter)
  const [maxSize, setMaxSize] = useState('1280');
  const [maxFps, setMaxFps] = useState('60');
  const [bitrateMbps, setBitrateMbps] = useState('8');
  const [stayAwake, setStayAwake] = useState(true);
  const [controlEnabled, setControlEnabled] = useState(false);
  const [mirrorError, setMirrorError] = useState<string | null>(null);

  // Logcat filters
  const [logDeviceFilter, setLogDeviceFilter] = useState<string>('All');
  const [logLevelFilter, setLogLevelFilter] = useState<DeviceLogEntry['level'] | 'All'>('All');
  const [logQuery, setLogQuery] = useState('');

  const selectedDevice = useMemo(
    () => state.devices.find((d) => d.id === selectedDeviceId) ?? state.devices[0],
    [selectedDeviceId, state.devices],
  );

  const filteredLogs = useMemo(
    () => filterDeviceLogs(state.deviceLogs, logDeviceFilter, logLevelFilter, logQuery),
    [state.deviceLogs, logDeviceFilter, logLevelFilter, logQuery],
  );

  const adapterRows = useMemo(
    () =>
      browserEngineeringAdapters
        .getHealthSummary()
        .filter((b) => ['adb', 'scrcpy', 'frida'].includes(b.id)),
    [],
  );

  const handleProbeAdb = async () => {
    setProbeError(null);
    try {
      await refreshNativeStatus();
      const count = adbDiscovery?.devices.length ?? 0;
      notify(`ADB probe complete — ${count} device record${count === 1 ? '' : 's'} found.`, 'info');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ADB probe failed.';
      setProbeError(msg);
      notify('ADB probe failed — see error details.', 'warning');
    }
  };

  const handleStartScrcpy = useCallback(async () => {
    setMirrorError(null);
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      if (isTauriAvailable()) {
        // Native Tauri path: launch scrcpy via Rust command
        const session = await scrcpyStart({
          serial: selectedDevice.serial,
          max_size: Number(maxSize) || 1280,
          max_fps: Number(maxFps) || 60,
          bit_rate_mbps: Number(bitrateMbps) || 8,
          stay_awake: true,
          control: controlEnabled,
        });
        setScrcpySession({
          sessionId: session.session_id,
          serial: session.serial,
          pid: session.pid,
          status: controlEnabled ? 'controlling' : 'mirroring',
          reason: null,
        });
        notify(
          `scrcpy ${controlEnabled ? 'control' : 'mirroring'} started for ${selectedDevice.label} (session ${session.session_id}).`,
          'success'
        );
      } else {
        // Browser sandbox: honestly report disconnected
        await browserEngineeringAdapters.scrcpy.startStream(selectedDevice.endpoint, {
          maxSize: Number(maxSize) || 1280,
          maxFps: Number(maxFps) || 60,
          bitRateMbps: Number(bitrateMbps) || 8,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'scrcpy start failed.';
      setMirrorError(msg);
      logReport({
        module: 'Device Lab',
        summary: `Attempted scrcpy start (${maxSize}px @ ${maxFps}fps) — ${msg}`,
        duration: '0.0s',
        status: 'Failed',
        environment: isTauriAvailable() ? 'Tauri native' : 'Browser sandbox',
      });
    }
  }, [selectedDevice, maxSize, maxFps, bitrateMbps, notify, logReport]);

  const handleCaptureScreenshot = useCallback(async () => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      if (isTauriAvailable()) {
        const result = await adbScreenshot({ serial: selectedDevice.serial });
        setNativeScreenshots((prev) => [
          {
            id: `shot-${Date.now()}`,
            capturedAt: result.captured_at,
            sizeBytes: result.size_bytes,
            pngBase64: result.png_base64,
          },
          ...prev,
        ].slice(0, 20));
        notify(`Screenshot captured: ${result.size_bytes} bytes.`, 'success');
      } else {
        setMirrorError('Screenshot capture requires Tauri native host.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Screenshot capture failed.';
      setMirrorError(msg);
      notify(`Screenshot failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleStopScrcpy = useCallback(async () => {
    if (!scrcpySession) return;
    try {
      if (isTauriAvailable()) {
        const result = await scrcpyStop({ session_id: scrcpySession.sessionId });
        if (result.stopped) {
          setScrcpySession(null);
          notify(`scrcpy mirroring stopped for ${scrcpySession.serial}.`, 'info');
        } else {
          setMirrorError('No active scrcpy session to stop.');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'scrcpy stop failed.';
      setMirrorError(msg);
    }
  }, [scrcpySession]);

  // Reconcile the local scrcpy session with the native registry so a device
  // disconnect or scrcpy exit is reflected in the UI without user action.
  useEffect(() => {
    if (!scrcpySession || !isTauriAvailable()) return;
    const interval = setInterval(async () => {
      try {
        const sessions = await scrcpyListSessions();
        const stillActive = sessions.some(
          (s) => s.session_id === scrcpySession.sessionId
        );
        const ended = sessions.find(
          (s) => s.session_id === scrcpySession.sessionId
        );
        if (!stillActive) {
          setScrcpySession(null);
          return;
        }
        if (ended && ['disconnected', 'failed', 'stopped'].includes(ended.status)) {
          setScrcpySession((prev) =>
            prev
              ? { ...prev, status: ended.status, reason: ended.reason ?? null }
              : null
          );
        }
      } catch {
        // Best-effort reconciliation; ignore transient errors.
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [scrcpySession]);

  const handleGetDeviceProperties = useCallback(async () => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const keys = [
        'ro.product.manufacturer', 'ro.product.model', 'ro.product.device',
        'ro.build.version.release', 'ro.build.version.sdk', 'ro.product.cpu.abi',
      ];
      const result = await getDeviceProperties({ serial: selectedDevice.serial, keys });
      setDeviceProps(result.properties);
      notify(`Retrieved ${result.properties.length} device properties.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to read device properties.';
      setMirrorError(msg);
      notify(`Device properties failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleListPackages = useCallback(async () => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbListPackages({ serial: selectedDevice.serial });
      setInstalledPackages(result.packages);
      notify(`Found ${result.packages.length} installed packages.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to list packages.';
      setMirrorError(msg);
      notify(`Package list failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleTap = useCallback(async (x: number, y: number) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbTap({ serial: selectedDevice.serial, x, y });
      setControlResult({ tool: 'adb_tap', success: result.success, output: { x, y } });
      setControlError(null);
      notify(`Tap at (${x}, ${y}) ${result.success ? 'sent' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Tap failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Tap failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleSwipe = useCallback(async (x1: number, y1: number, x2: number, y2: number) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbSwipe({ serial: selectedDevice.serial, x1, y1, x2, y2 });
      setControlResult({ tool: 'adb_swipe', success: result.success, output: { x1, y1, x2, y2 } });
      setControlError(null);
      notify(`Swipe sent ${result.success ? 'successfully' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Swipe failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Swipe failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleInputText = useCallback(async (text: string) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbInputText({ serial: selectedDevice.serial, text });
      setControlResult({ tool: 'adb_input_text', success: result.success, output: { text } });
      setControlError(null);
      notify(`Text input ${result.success ? 'sent' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Text input failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Text input failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleKeyEvent = useCallback(async (keycode: number) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbKeyEvent({ serial: selectedDevice.serial, keycode });
      const keyName = keycode === 3 ? 'HOME' : keycode === 4 ? 'BACK' : `keycode ${keycode}`;
      setControlResult({ tool: 'adb_keyevent', success: result.success, output: { keycode, keyName } });
      setControlError(null);
      notify(`Key event ${keyName} ${result.success ? 'sent' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Key event failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Key event failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleLaunchApp = useCallback(async (packageName: string) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbLaunchApp({ serial: selectedDevice.serial, package: packageName });
      setControlResult({ tool: 'adb_launch_app', success: result.success, output: { package: packageName } });
      setControlError(null);
      notify(`Launch ${packageName} ${result.success ? 'sent' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Launch failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Launch failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleStopApp = useCallback(async (packageName: string) => {
    if (!selectedDevice) {
      setMirrorError('No device selected.');
      return;
    }
    try {
      const result = await adbStopApp({ serial: selectedDevice.serial, package: packageName });
      setControlResult({ tool: 'adb_stop_app', success: result.success, output: { package: packageName } });
      setControlError(null);
      notify(`Stop ${packageName} ${result.success ? 'sent' : 'failed'}.`, result.success ? 'success' : 'warning');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Stop failed.';
      setControlError(msg);
      setControlResult(null);
      notify(`Stop failed: ${msg}`, 'warning');
    }
  }, [selectedDevice]);

  const handleCreateDevice = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateDeviceInput({ label, model, endpoint });
    if (!check.valid) {
      setFormError(check.error ?? 'Invalid device profile.');
      return;
    }
    setFormError(null);
    const next: Omit<AndroidDeviceRecord, 'id'> = {
      label: label.trim(),
      manufacturer: manufacturer.trim() || 'Android',
      model: model.trim(),
      androidVersion: androidVersion.trim() || 'Android 15',
      sdkInt: 35,
      serial: transport === 'usb' ? endpoint.trim() : 'unpaired-wifi',
      transport,
      endpoint: endpoint.trim(),
      screenResolution: 'Unreported (offline)',
      dpi: 'Unreported',
      abi: 'arm64-v8a',
      connectionState: transport === 'wifi-tls' ? 'disconnected' : 'unpaired',
      notes: notes.trim() || `Planned ${transport === 'wifi-tls' ? 'Wi-Fi TLS' : 'USB'} target configured in Device Lab.`,
      isDemo: false,
    };
    addDevice(next);
    setLabel('');
    setModel('');
    setEndpoint('');
    setNotes('');
    setShowAddForm(false);
  };

  const tabs: Array<{ id: DeviceTab; label: string; icon: React.ReactNode }> = [
    { id: 'inventory', label: 'Inventory & Connections', icon: <Smartphone className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'mirroring', label: 'Screen Mirroring', icon: <Monitor className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'screenshots', label: 'Screenshots', icon: <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'logcat', label: 'Logcat Buffer', icon: <ScrollText className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'adapters', label: 'ADB / scrcpy Adapters', icon: <PlugZap className="h-3.5 w-3.5" aria-hidden="true" /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Device Lab"
        subtitle="Android device inventory, USB and wireless TLS connection profiles, scrcpy mirroring controls, screenshot frames, and bounded logcat viewer for your OPPO companion device."
        demoNotice="No real Android device, ADB daemon, or scrcpy stream is connected in browser preview. Demo logs and screenshot placeholders are clearly labelled."
        actions={
          <>
            <SecondaryButton onClick={() => void handleProbeAdb()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Probe ADB Bridge
            </SecondaryButton>
            <PrimaryButton
              onClick={() => {
                setTab('inventory');
                setShowAddForm((prev) => !prev);
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Device Profile
            </PrimaryButton>
          </>
        }
      />

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F2330] rounded-lg border border-[#1F2330] overflow-hidden">
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Live Connected</p>
          <p className="mt-1 text-lg font-semibold font-mono text-[#E8EAF2]">0</p>
          <p className="text-[11px] text-[#7F879E]">Browser sandbox mode</p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Saved Profiles</p>
          <p className="mt-1 text-lg font-semibold font-mono text-[#E8EAF2]">{state.devices.length}</p>
          <p className="text-[11px] text-[#7F879E]">USB &amp; Wi-Fi TLS slots</p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">ADB / scrcpy</p>
          <p className="mt-1.5">
            {nativeStatusLoading ? (
              <StatusText tone="muted" label="Loading…" />
            ) : adbDiscovery?.adb_installed ? (
              <>
                <StatusText
                  tone={
                    adbDiscovery.devices.some((d) => d.state === 'device')
                      ? 'success'
                      : 'warning'
                  }
                  label={
                    adbDiscovery.devices.some((d) => d.state === 'device')
                      ? 'ADB ready'
                      : 'No device attached'
                  }
                />
              </>
            ) : (
              <StatusText tone="danger" label="Not installed" />
            )}
          </p>
          <p className="text-[11px] text-[#7F879E] mt-0.5">
            {adbDiscovery?.adb_version ? adbDiscovery.adb_version : 'Native host required'}
          </p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Logcat Entries</p>
          <p className="mt-1 text-lg font-semibold font-mono text-[#E8EAF2]">{state.deviceLogs.length}</p>
          <p className="text-[11px] text-[#D99B26]">Demo sample buffer</p>
        </div>
      </div>

      {probeError && (
        <div className="rounded-md border border-[#D99B26]/40 bg-[#D99B26]/10 px-4 py-3 text-xs text-[#E8EAF2]">
          <strong className="text-[#D99B26]">ADB Probe Result:</strong> {probeError}
        </div>
      )}

      {/* Tabs */}
      <div
        className="flex items-center gap-1 overflow-x-auto border-b border-[#1F2330] pb-px"
        role="tablist"
        aria-label="Device Lab sections"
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

      {tab === 'inventory' && (
        <div className="space-y-5">
          {showAddForm && (
            <Panel>
              <PanelHeader title="Register USB or Wireless Device Profile" subtitle="Stored locally in workspace — does not pair or connect automatically." />
              <form onSubmit={handleCreateDevice} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="dev-label" className="text-xs text-[#A4ABBF]">Profile Label *</label>
                  <input
                    id="dev-label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. OPPO Find X8 Lab"
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="dev-model" className="text-xs text-[#A4ABBF]">Model *</label>
                  <input
                    id="dev-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g. CPH2651"
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="dev-mfg" className="text-xs text-[#A4ABBF]">Manufacturer</label>
                  <input
                    id="dev-mfg"
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="dev-transport" className="text-xs text-[#A4ABBF]">Transport</label>
                  <select
                    id="dev-transport"
                    value={transport}
                    onChange={(e) => setTransport(e.target.value as 'usb' | 'wifi-tls')}
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  >
                    <option value="usb">USB</option>
                    <option value="wifi-tls">Wi-Fi TLS (adb pair)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dev-endpoint" className="text-xs text-[#A4ABBF]">
                    {transport === 'usb' ? 'USB Serial *' : 'Host:Port *'}
                  </label>
                  <input
                    id="dev-endpoint"
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder={transport === 'usb' ? 'e.g. 8A4F2C10' : 'e.g. 192.168.1.42:5555'}
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="dev-os" className="text-xs text-[#A4ABBF]">OS Version</label>
                  <input
                    id="dev-os"
                    value={androidVersion}
                    onChange={(e) => setAndroidVersion(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="dev-notes" className="text-xs text-[#A4ABBF]">Notes</label>
                  <input
                    id="dev-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Pairing checklist, udev vendor ID, or LAN subnet notes"
                    className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                  />
                </div>
                {formError && (
                  <p className="sm:col-span-2 lg:col-span-3 text-xs text-[#D9534F]">{formError}</p>
                )}
                <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2">
                  <PrimaryButton type="submit">Save Device Profile</PrimaryButton>
                  <SecondaryButton onClick={() => setShowAddForm(false)}>Cancel</SecondaryButton>
                </div>
              </form>
            </Panel>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
            <Panel>
              <PanelHeader title="Device Inventory" subtitle="Select a profile to inspect connection parameters" />
              <div className="divide-y divide-[#1F2330]">
                {state.devices.map((dev) => (
                  <div
                    key={dev.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 transition-colors ${
                      selectedDevice?.id === dev.id ? 'bg-[#171A26]' : 'hover:bg-[#171A24]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDeviceId(dev.id)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {dev.transport === 'wifi-tls' ? (
                          <Wifi className="h-3.5 w-3.5 text-[#5A8BE0] shrink-0" aria-hidden="true" />
                        ) : (
                          <Smartphone className="h-3.5 w-3.5 text-[#A297F9] shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-sm font-medium text-[#E8EAF2]">{dev.label}</span>
                        <StatusText
                          tone={dev.isDemo ? 'warning' : 'info'}
                          label={dev.isDemo ? 'Demo slot' : 'Operator profile'}
                        />
                      </div>
                      <p className="mt-1 text-xs font-mono text-[#7F879E] break-all">
                        {dev.manufacturer} {dev.model} · {dev.transport === 'wifi-tls' ? 'Wi-Fi TLS' : 'USB'} · {dev.endpoint}
                      </p>
                    </button>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusText
                        tone={dev.connectionState === 'not-configured' ? 'warning' : 'danger'}
                        label={dev.connectionState === 'unpaired' ? 'Unpaired' : dev.connectionState === 'not-configured' ? 'Not configured' : 'Disconnected'}
                      />
                      {!dev.isDemo && (
                        <button
                          type="button"
                          onClick={() => removeDevice(dev.id)}
                          aria-label={`Remove ${dev.label}`}
                          className="text-[#7F879E] hover:text-[#D9534F] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            {selectedDevice && (
              <>
                <Panel>
                  <PanelHeader title="Device Details" subtitle={selectedDevice.label} />
                  <dl className="divide-y divide-[#1F2330] text-xs">
                    {[
                      ['Manufacturer', selectedDevice.manufacturer],
                      ['Model', selectedDevice.model],
                      ['OS / API', `${selectedDevice.androidVersion} (API ${selectedDevice.sdkInt})`],
                      ['ABI', selectedDevice.abi],
                      ['Transport', selectedDevice.transport === 'wifi-tls' ? 'Wi-Fi TLS' : 'USB'],
                      ['Endpoint', selectedDevice.endpoint],
                      ['Bridge state', selectedDevice.connectionState],
                    ].map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[110px_1fr] gap-2 px-5 py-2.5">
                        <dt className="text-[#7F879E]">{k}</dt>
                        <dd className="font-mono text-[#E8EAF2] break-all">{v}</dd>
                      </div>
                    ))}
                    <div className="px-5 py-3 text-[#7F879E] leading-relaxed">{selectedDevice.notes}</div>
                  </dl>
                </Panel>

                <Panel>
                  <PanelHeader
                    title="Device Properties"
                    subtitle="Live properties from ADB getprop"
                    action={
                      <SecondaryButton onClick={() => void handleGetDeviceProperties()}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Refresh
                      </SecondaryButton>
                    }
                  />
                  {deviceProps.length > 0 ? (
                    <div className="divide-y divide-[#1F2330]">
                      {deviceProps.map((prop) => (
                        <div key={prop.key} className="grid grid-cols-[140px_1fr] gap-2 px-5 py-2.5">
                          <dt className="text-[#7F879E] font-mono text-[10px]">{prop.key}</dt>
                          <dd className="font-mono text-[10px] text-[#E8EAF2] break-all">{prop.value}</dd>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="px-5 py-4 text-xs text-[#7F879E] text-center">
                      No properties retrieved yet. Click Refresh to read from device.
                    </p>
                  )}
                </Panel>

                <Panel>
                  <PanelHeader title="Installed Packages" subtitle="From `pm list packages`" />
                  <div className="px-5 py-3">
                    {installedPackages.length > 0 ? (
                      <div className="max-h-48 overflow-y-auto divide-y divide-[#1F2330]">
                        {installedPackages.map((pkg) => (
                          <div key={pkg} className="flex justify-between gap-4 px-2 py-2">
                            <span className="font-mono text-[10px] text-[#E8EAF2]">{pkg}</span>
                            <div className="flex items-center gap-2">
                              <SecondaryButton
                                onClick={() => void handleStopApp(pkg)}
                                disabled={!isTauriAvailable()}
                              >
                                Stop
                              </SecondaryButton>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#7F879E] text-center">
                        No packages retrieved yet. Add packages below.
                      </p>
                    )}
                    <div className="mt-4 flex items-center gap-2">
                      <input
                        id="pkg-input"
                        type="text"
                        placeholder="Package name (e.g., com.example.app)"
                        className="flex-1 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                      />
                      <SecondaryButton
                        onClick={() => {
                          const inputEl = document.getElementById('pkg-input');
                          const input = inputEl as HTMLInputElement | null;
                          const pkg = input?.value.trim();
                          if (pkg && input) {
                            void handleLaunchApp(pkg);
                            input.value = '';
                          }
                        }}
                        disabled={!isTauriAvailable()}
                      >
                        Launch
                      </SecondaryButton>
                    </div>
                  </div>
                </Panel>

                <Panel>
                  <PanelHeader title="Interactive Controls" subtitle="Validated ADB operations on the selected device" />
                  <div className="p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => void handleTap(100, 100)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        Tap (100,100)
                      </button>
                      <button
                        onClick={() => void handleTap(360, 640)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        Tap Center
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => void handleSwipe(360, 640, 360, 300)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        Swipe Up
                      </button>
                      <button
                        onClick={() => void handleSwipe(360, 300, 360, 640)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        Swipe Down
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="text-input"
                        type="text"
                        placeholder="Text to type"
                        className="flex-1 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                      />
                      <SecondaryButton
                        onClick={() => {
                          const inputEl = document.getElementById('text-input');
                          const input = inputEl as HTMLInputElement | null;
                          const text = input?.value.trim();
                          if (text && input) {
                            void handleInputText(text);
                            input.value = '';
                          }
                        }}
                        disabled={!isTauriAvailable()}
                      >
                        Input Text
                      </SecondaryButton>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => void handleKeyEvent(3)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        HOME
                      </button>
                      <button
                        onClick={() => void handleKeyEvent(4)}
                        disabled={!isTauriAvailable()}
                        className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] hover:bg-[#1E2230] disabled:opacity-50"
                      >
                        BACK
                      </button>
                    </div>
                    {controlError && (
                      <p className="text-xs text-[#D9534F]">{controlError}</p>
                    )}
                    {controlResult && (
                      <div className="rounded-md border border-[#2EB872]/40 bg-[#2EB872]/10 px-3 py-2 text-xs">
                        <p className="text-[#2EB872] font-medium">{controlResult.tool}</p>
                        <p className="text-[#E8EAF2] text-[10px] mt-1">
                          {controlResult.success ? 'SUCCESS' : 'FAILED'}{' · '}
                          {JSON.stringify(controlResult.output).slice(0, 100)}
                        </p>
                      </div>
                    )}
                  </div>
                </Panel>
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'mirroring' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
          <Panel>
            <PanelHeader
              title="scrcpy Mirroring Viewport"
              subtitle={selectedDevice ? `Target: ${selectedDevice.label}` : 'No target selected'}
            />
            <div className="p-6 flex flex-col items-center justify-center">
              {scrcpySession ? (
                <div className="w-full max-w-[260px] aspect-[9/19] rounded-2xl border flex flex-col items-center justify-center p-6 text-center">
                  <Monitor
                    className={`h-8 w-8 mb-3 ${scrcpySession.status === 'disconnected' || scrcpySession.status === 'failed' ? 'text-[#D9534F]' : 'text-[#2EB872]'}`}
                    aria-hidden="true"
                  />
                  <p className={`text-xs font-medium ${scrcpySession.status === 'disconnected' || scrcpySession.status === 'failed' ? 'text-[#D9534F]' : 'text-[#2EB872]'}`}>
                    {scrcpySession.status === 'controlling'
                      ? 'Control Active'
                      : scrcpySession.status === 'mirroring'
                        ? 'Mirroring Active'
                        : scrcpySession.status === 'disconnected'
                          ? 'Disconnected'
                          : scrcpySession.status === 'failed'
                            ? 'Failed'
                            : scrcpySession.status}
                  </p>
                  <p className="mt-1 text-[11px] text-[#7F879E] font-mono">
                    {scrcpySession.serial} · PID {scrcpySession.pid}
                  </p>
                  {scrcpySession.reason && (
                    <p className="mt-1 text-[10px] text-[#7F879E]">
                      {scrcpySession.reason}
                    </p>
                  )}
                </div>
              ) : (
                <div className="w-full max-w-[260px] aspect-[9/19] rounded-2xl border border-[#2B3042] bg-[#0B0C12] flex flex-col items-center justify-center p-6 text-center">
                  <Monitor className="h-8 w-8 text-[#636B82] mb-3" aria-hidden="true" />
                  <p className="text-xs font-medium text-[#E8EAF2]">Stream Disconnected</p>
                  <p className="mt-1.5 text-[11px] text-[#7F879E] leading-relaxed">
                    Real video decoding requires local <span className="font-mono">scrcpy</span> via the Fedora-native Tauri 2 host.
                  </p>
                </div>
              )}
              {mirrorError && (
                <p className="mt-4 max-w-md text-center text-xs text-[#D99B26]">{mirrorError}</p>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Stream Configuration" subtitle="Prepared for ScrcpyBridge contract" />
            <div className="space-y-4 p-5 text-xs">
              <div>
                <label htmlFor="scrcpy-size" className="text-[#A4ABBF]">Max Resolution (px)</label>
                <select
                  id="scrcpy-size"
                  value={maxSize}
                  onChange={(e) => setMaxSize(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  <option value="1024">1024</option>
                  <option value="1280">1280 (Recommended)</option>
                  <option value="1600">1600</option>
                </select>
              </div>
              <div>
                <label htmlFor="scrcpy-fps" className="text-[#A4ABBF]">Max Frame Rate</label>
                <select
                  id="scrcpy-fps"
                  value={maxFps}
                  onChange={(e) => setMaxFps(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  <option value="30">30 fps</option>
                  <option value="60">60 fps</option>
                </select>
              </div>
              <div>
                <label htmlFor="scrcpy-bitrate" className="text-[#A4ABBF]">Video Bitrate (Mbps)</label>
                <input
                  id="scrcpy-bitrate"
                  type="number"
                  min={2}
                  max={24}
                  value={bitrateMbps}
                  onChange={(e) => setBitrateMbps(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
                />
              </div>
              <label className="flex items-center gap-2 text-[#A4ABBF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={stayAwake}
                  onChange={(e) => setStayAwake(e.target.checked)}
                  className="accent-[#7C6EF2]"
                />
                Keep screen awake during USB sessions
              </label>
              <label className="flex items-center gap-2 text-[#A4ABBF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={controlEnabled}
                  onChange={(e) => setControlEnabled(e.target.checked)}
                  className="accent-[#7C6EF2]"
                />
                Interactive control (enable ADB input)
              </label>
              {scrcpySession ? (
                <PrimaryButton className="w-full" onClick={() => void handleStopScrcpy()}>
                  Stop scrcpy Stream
                </PrimaryButton>
              ) : (
                <PrimaryButton className="w-full" onClick={() => void handleStartScrcpy()}>
                  Start scrcpy Stream
                </PrimaryButton>
              )}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'screenshots' && (
        <Panel>
          <PanelHeader
            title="Captured Screenshots"
            subtitle="Live device screenshots captured via ADB screencap."
            action={
              <SecondaryButton onClick={() => void handleCaptureScreenshot()}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Capture Frame (ADB)
              </SecondaryButton>
            }
          />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {nativeScreenshots.length > 0 ? (
              nativeScreenshots.map((shot) => (
                <div key={shot.id} className="rounded-lg border border-[#1F2330] bg-[#0D0F16] overflow-hidden">
                  <div className="aspect-[9/16] bg-[#12151F] border-b border-[#1F2330] flex flex-col items-center justify-center p-4 text-center">
                    <img
                      src={`data:image/png;base64,${shot.pngBase64}`}
                      alt="Device screenshot"
                      className="max-w-full max-h-32 object-contain"
                      loading="lazy"
                    />
                    <p className="mt-2 text-[11px] font-mono text-[#2EB872]">LIVE CAPTURE</p>
                    <p className="mt-0.5 text-[11px] text-[#7F879E]">{shot.sizeBytes} bytes</p>
                  </div>
                  <div className="p-3.5">
                    <p className="text-xs font-medium text-[#E8EAF2]">{shot.id}</p>
                    <p className="mt-1 text-[11px] text-[#7F879E]">{shot.capturedAt}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
                <ImageIcon className="h-8 w-8 text-[#636B82] mb-2" aria-hidden="true" />
                <p className="text-xs text-[#7F879E]">No live screenshots captured yet.</p>
                <p className="mt-1 text-[11px] text-[#A4ABBF]">Select a device and click Capture Frame (ADB).</p>
              </div>
            )}
            {state.deviceScreenshots.length > 0 && (
              <div className="col-span-full mt-6 border-t border-[#1F2330] pt-4">
                <p className="text-[10px] text-[#7F879E] uppercase tracking-wider mb-2">Demo Placeholders</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {state.deviceScreenshots.map((shot) => (
                    <div key={shot.id} className="rounded-lg border border-[#1F2330] bg-[#0D0F16] overflow-hidden">
                      <div className="aspect-[16/10] bg-[#12151F] border-b border-[#1F2330] flex flex-col items-center justify-center p-4 text-center">
                        <ImageIcon className="h-6 w-6 text-[#636B82]" aria-hidden="true" />
                        <p className="mt-2 text-[11px] font-mono text-[#D99B26]">DEMO PLACEHOLDER</p>
                        <p className="mt-0.5 text-[11px] text-[#7F879E]">{shot.resolution}</p>
                      </div>
                      <div className="p-3.5">
                        <p className="text-xs font-medium text-[#E8EAF2]">{shot.label}</p>
                        <p className="mt-1 text-[11px] text-[#7F879E]">{shot.capturedAt}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Panel>
      )}

      {tab === 'logcat' && (
        <Panel>
          <PanelHeader
            title="Logcat Buffer (Demo Sample)"
            subtitle="Bounded preview of Android logcat filtering — live tail requires native ADB."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter logs by device"
                  value={logDeviceFilter}
                  onChange={(e) => setLogDeviceFilter(e.target.value)}
                  className="rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-1.5 text-xs text-[#E8EAF2]"
                >
                  <option value="All">All devices</option>
                  {state.devices.map((d) => (
                    <option key={d.id} value={d.id}>{d.label}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter logs by level"
                  value={logLevelFilter}
                  onChange={(e) => setLogLevelFilter(e.target.value as DeviceLogEntry['level'] | 'All')}
                  className="rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-1.5 text-xs text-[#E8EAF2]"
                >
                  <option value="All">All levels</option>
                  <option value="D">Debug (D)</option>
                  <option value="I">Info (I)</option>
                  <option value="W">Warning (W)</option>
                  <option value="E">Error (E)</option>
                </select>
                <input
                  type="search"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Search tag or message…"
                  aria-label="Search logcat entries"
                  className="w-44 rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#636B82]"
                />
              </div>
            }
          />
          <div className="divide-y divide-[#1F2330] font-mono text-[11px] bg-[#0D0F16] overflow-x-auto">
            {filteredLogs.length === 0 ? (
              <p className="px-5 py-8 text-xs font-sans text-[#7F879E]">No log entries match your filters.</p>
            ) : (
              filteredLogs.map((entry) => (
                <div key={entry.id} className="grid grid-cols-[84px_28px_130px_1fr] gap-3 px-5 py-2 min-w-[600px]">
                  <span className="text-[#636B82]">{entry.timestamp}</span>
                  <span
                    className={
                      entry.level === 'E'
                        ? 'text-[#D9534F] font-semibold'
                        : entry.level === 'W'
                          ? 'text-[#D99B26] font-semibold'
                          : entry.level === 'I'
                            ? 'text-[#5A8BE0]'
                            : 'text-[#7F879E]'
                    }
                  >
                    {entry.level}
                  </span>
                  <span className="text-[#A297F9] truncate">{entry.tag}</span>
                  <span className="text-[#D1D6E6] break-words">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </Panel>
      )}

      {tab === 'adapters' && (
        <>
          <Panel>
            <PanelHeader
              title="Device Bridge Adapters"
              subtitle="Replaceable TypeScript contracts prepared for Fedora Tauri 2 Rust invoke() backends."
            />
            <div className="divide-y divide-[#1F2330]">
              {adapterRows.map((bridge) => {
                const isAdbReady =
                  bridge.id === 'adb' &&
                  adbDiscovery?.adb_installed &&
                  adbDiscovery.devices.some((d) => d.state === 'device');
                return (
                  <div
                    key={bridge.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-medium text-[#E8EAF2]">{bridge.name}</span>
                        {isAdbReady ? (
                          <StatusText tone="success" label="Ready" />
                        ) : adbDiscovery?.adb_installed && bridge.id === 'adb' ? (
                          <StatusText tone="warning" label="No device attached" />
                        ) : (
                          <StatusText tone="danger" label="Disconnected" />
                        )}
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#636B82]">
                        {bridge.binaryHint}
                      </p>
                      <p className="mt-1 text-xs text-[#7F879E]">{bridge.detail}</p>
                    </div>
                    <SecondaryButton onClick={() => void handleProbeAdb()}>
                      <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
                      Probe Bridge
                    </SecondaryButton>
                  </div>
                );
              })}
            </div>
          </Panel>

          {adbDiscovery && (
            <Panel>
              <PanelHeader
                title="Native ADB Discovery"
                subtitle="Read-only `adb devices -l` result from the Fedora Tauri 2 host."
                action={
                  <SecondaryButton onClick={() => void handleProbeAdb()}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Refresh
                  </SecondaryButton>
                }
              />
              <div className="p-4 space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-4 text-[#7F879E] font-mono">
                  <div>
                    <p className="text-[10px] text-[#636B82]">ADB installed</p>
                    <p className="text-xs">
                      {adbDiscovery.adb_installed ? 'Yes' : 'No'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#636B82]">Version</p>
                    <p className="text-xs">{adbDiscovery.adb_version ?? '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#636B82]">Devices</p>
                    <p className="text-xs">{adbDiscovery.devices.length}</p>
                  </div>
                </div>
                {adbDiscovery.error && (
                  <p className="text-[#D9534F]">{adbDiscovery.error}</p>
                )}
                <ul className="divide-y divide-[#1F2330]">
                  {adbDiscovery.devices.map((d) => (
                    <li key={d.serial} className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#E8EAF2]">{d.serial}</span>
                        <StatusText
                          tone={d.state === 'device' ? 'success' : 'warning'}
                          label={d.state}
                        />
                        <span className="ml-auto text-[10px] text-[#7F879E]">{d.model}</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#636B82]">
                        {d.transport} · {d.detail ?? ''}
                      </p>
                    </li>
                  ))}
                  {adbDiscovery.devices.length === 0 && !adbDiscovery.error && (
                    <p className="px-2 py-2 text-[11px] text-[#7F879E]">
                      No ADB devices detected.
                    </p>
                  )}
                </ul>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
