import type {
  AdbBridge,
  AdbDeviceDescriptor,
  ApktoolBridge,
  BridgeHealth,
  FridaBridge,
  JadxBridge,
  MobSfBridge,
  ScrcpyBridge,
} from './contracts';

export interface FileHashResult {
  sha256: string;
  sha1: string;
  sizeBytes: number;
  computedAt: string;
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Genuine client-side Web Crypto digest computation for imported APK/ZIP files.
 * No file bytes ever leave the browser.
 */
export async function computeFileHashes(file: File): Promise<FileHashResult> {
  const buffer = await file.arrayBuffer();
  const [sha256Buf, sha1Buf] = await Promise.all([
    crypto.subtle.digest('SHA-256', buffer),
    crypto.subtle.digest('SHA-1', buffer),
  ]);
  return {
    sha256: bytesToHex(sha256Buf),
    sha1: bytesToHex(sha1Buf),
    sizeBytes: file.size,
    computedAt: new Date().toISOString(),
  };
}

export interface EngineeringAdaptersBundle {
  readonly mode: 'browser-sandbox';
  readonly isNativeConnected: false;
  readonly jadx: JadxBridge;
  readonly apktool: ApktoolBridge;
  readonly mobsf: MobSfBridge;
  readonly frida: FridaBridge;
  readonly adb: AdbBridge;
  readonly scrcpy: ScrcpyBridge;
  getHealthSummary(): BridgeHealth[];
}

function unavailableError(tool: string, reason: string): Error {
  return new Error(`${tool} adapter disconnected in browser preview: ${reason}`);
}

/**
 * Replaceable browser-sandbox adapter stubs for native Fedora Linux / Android tools.
 * When migrating to Tauri 2, swap this bundle with Rust `invoke()` implementations
 * satisfying the exact same interfaces in `src/services/contracts.ts`.
 *
 * Every method honestly reports disconnected state and NEVER fakes native execution.
 */
export const browserEngineeringAdapters: EngineeringAdaptersBundle = {
  mode: 'browser-sandbox',
  isNativeConnected: false,

  jadx: {
    async decompileApk(): Promise<{ classesCount: number; outputDir: string }> {
      throw unavailableError('JADX', 'requires local /opt/jadx/bin/jadx via Tauri 2 host.');
    },
    async readSourceFile(): Promise<string> {
      throw unavailableError('JADX', 'cannot read local decompiled source trees from browser.');
    },
  },

  apktool: {
    async decodeResources(): Promise<{ manifestPath: string }> {
      throw unavailableError('Apktool', 'requires local JVM runtime and apktool binary.');
    },
    async extractMetadata(): Promise<{
      packageName: string;
      versionName: string;
      minSdk: number;
      targetSdk: number;
    }> {
      throw unavailableError('Apktool', 'manifest binary decoding requires Fedora native host.');
    },
  },

  mobsf: {
    async submitStaticScan(): Promise<{ scanHash: string }> {
      throw unavailableError('MobSF', 'local endpoint http://127.0.0.1:8000 is not configured.');
    },
    async fetchReport(): Promise<{ findingsCount: number; summary: string }> {
      throw unavailableError('MobSF', 'no active MobSF server connected.');
    },
  },

  frida: {
    async listProcesses(): Promise<Array<{ pid: number; name: string }>> {
      throw unavailableError('Frida', 'requires frida-server on an authorized Android device.');
    },
    async attachScript(): Promise<{ sessionId: string }> {
      throw unavailableError('Frida', 'dynamic instrumentation is gated and unavailable in browser.');
    },
    async detach(): Promise<void> {
      throw unavailableError('Frida', 'no active instrumentation session.');
    },
  },

  adb: {
    async listDevices(): Promise<AdbDeviceDescriptor[]> {
      throw unavailableError('ADB', 'USB/wireless daemon access requires Fedora Tauri 2 host.');
    },
    async getLogcatSnapshot(): Promise<string[]> {
      throw unavailableError('ADB', 'live logcat streaming is disconnected in browser preview.');
    },
    async executeShell(): Promise<{ stdout: string; stderr: string; exitCode: number }> {
      throw unavailableError('ADB', 'remote shell execution is disabled without native host and approval.');
    },
  },

  scrcpy: {
    async startStream(): Promise<{ sessionId: string }> {
      throw unavailableError('scrcpy', 'screen mirroring video bridge requires Fedora Tauri 2 host.');
    },
    async stopStream(): Promise<void> {
      throw unavailableError('scrcpy', 'no active mirroring stream.');
    },
  },

  getHealthSummary(): BridgeHealth[] {
    return [
      { id: 'jadx', name: 'JADX', state: 'disconnected', binaryHint: '/opt/jadx/bin/jadx', detail: 'DEX-to-Java decompiler requires Fedora Tauri 2 host.' },
      { id: 'apktool', name: 'Apktool', state: 'disconnected', binaryHint: '/usr/local/bin/apktool', detail: 'Manifest & Smali decoder requires local JVM runtime.' },
      { id: 'mobsf', name: 'MobSF', state: 'not-configured', binaryHint: 'http://127.0.0.1:8000', detail: 'Static scanner API endpoint not configured.' },
      { id: 'frida', name: 'Frida', state: 'disconnected', binaryHint: 'frida-server (device)', detail: 'Dynamic instrumentation requires paired device + approval gate.' },
      { id: 'adb', name: 'ADB', state: 'disconnected', binaryHint: '/usr/bin/adb', detail: 'USB & wireless debugging daemon unavailable in browser.' },
      { id: 'scrcpy', name: 'scrcpy', state: 'disconnected', binaryHint: '/usr/bin/scrcpy', detail: 'Screen mirroring & frame capture unavailable in browser.' },
    ];
  },
};
