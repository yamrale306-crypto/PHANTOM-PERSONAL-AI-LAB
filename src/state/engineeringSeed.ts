import type {
  AndroidDeviceRecord,
  ApkAnalysisRun,
  ApkArtifactRecord,
  DeviceLogEntry,
  DeviceScreenshotRecord,
  SecurityAssessmentRecord,
  SecurityScopeRule,
} from './types';

export const DEMO_APK_ARTIFACTS: ApkArtifactRecord[] = [
  {
    id: 'apk-demo-debug-241',
    fileName: 'sample-companion-debug-2.4.1.apk',
    packageName: 'lab.phantom.companion.demo',
    versionName: '2.4.1-demo',
    versionCode: 241,
    minSdk: 28,
    targetSdk: 35,
    sizeBytes: 19293798,
    sizeLabel: '18.4 MB',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
    signatureScheme: 'APK Signature Scheme v2 / v3 (Debug Key)',
    debuggable: true,
    allowBackup: false,
    usesCleartextTraffic: false,
    source: 'demo-sample',
    importedAt: '2026-12-24T16:00:00Z',
    permissions: [
      { name: 'android.permission.INTERNET', risk: 'Normal', note: 'Syncs with paired Fedora workstation over local TLS.' },
      { name: 'android.permission.ACCESS_NETWORK_STATE', risk: 'Normal', note: 'Detects Wi-Fi LAN availability for ADB pairing.' },
      { name: 'android.permission.FOREGROUND_SERVICE', risk: 'Normal', note: 'Keeps telemetry session visible in notification shade.' },
      { name: 'android.permission.POST_NOTIFICATIONS', risk: 'Runtime', note: 'Surfaces approval prompts from Phantom desktop.' },
      { name: 'android.permission.READ_LOGS', risk: 'Signature/Elevated', note: 'Demo finding: should not be requested in release builds.' },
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

    <!-- DEMO SAMPLE — real decoding requires native Apktool via Tauri 2 host -->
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

        <activity android:name=".ui.MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <activity android:name=".debug.InspectorActivity" android:exported="true">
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
    javaFiles: [
      {
        path: 'lab/phantom/companion/demo/bridge/SessionClient.java',
        language: 'java',
        content: `package lab.phantom.companion.demo.bridge;

import java.net.URI;

/**
 * DEMO SAMPLE — representative Java-like view.
 * Real decompilation requires local JADX via Fedora Tauri 2 host.
 */
public final class SessionClient {
    private static final String PROTOCOL = "wss";
    private final URI endpoint;
    private final String pinnedSpkiSha256;

    public SessionClient(URI endpoint, String pinnedSpkiSha256) {
        if (!PROTOCOL.equalsIgnoreCase(endpoint.getScheme())) {
            throw new IllegalArgumentException("Only TLS WebSocket endpoints permitted.");
        }
        this.endpoint = endpoint;
        this.pinnedSpkiSha256 = pinnedSpkiSha256;
    }

    public boolean verifyHostPin(String observedSha256) {
        return pinnedSpkiSha256 != null && pinnedSpkiSha256.equals(observedSha256);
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

/** DEMO SAMPLE — flagged exported debug route. */
public class InspectorActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        if (intent != null && intent.getData() != null) {
            String target = intent.getData().getQueryParameter("target");
            if (target != null && !target.isEmpty()) {
                renderTarget(target);
            }
        }
    }

    private void renderTarget(String target) {
        // Preview stub — no live execution
    }
}`,
      },
    ],
    smaliFiles: [
      {
        path: 'smali/lab/phantom/companion/demo/bridge/SessionClient.smali',
        language: 'smali',
        content: `.class public final Llab/phantom/companion/demo/bridge/SessionClient;
.super Ljava/lang/Object;
.source "SessionClient.java"

# DEMO SAMPLE — representative Smali disassembly (Apktool disconnected)
.field private static final PROTOCOL:Ljava/lang/String; = "wss"
.field private final endpoint:Ljava/net/URI;
.field private final pinnedSpkiSha256:Ljava/lang/String;

.method public verifyHostPin(Ljava/lang/String;)Z
    .registers 3
    .param p1, "observedSha256"    # Ljava/lang/String;

    iget-object v0, p0, Llab/phantom/companion/demo/bridge/SessionClient;->pinnedSpkiSha256:Ljava/lang/String;
    if-eqz v0, :cond_false

    invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v0
    return v0

    :cond_false
    const/4 v0, 0x0
    return v0
.end method`,
      },
      {
        path: 'smali/lab/phantom/companion/demo/debug/InspectorActivity.smali',
        language: 'smali',
        content: `.class public Llab/phantom/companion/demo/debug/InspectorActivity;
.super Landroid/app/Activity;
.source "InspectorActivity.java"

# DEMO SAMPLE — exported deep-link activity entrypoint
.method protected onCreate(Landroid/os/Bundle;)V
    .registers 4
    .param p1, "savedInstanceState"    # Landroid/os/Bundle;

    invoke-super {p0, p1}, Landroid/app/Activity;->onCreate(Landroid/os/Bundle;)V
    invoke-virtual {p0}, Landroid/app/Activity;->getIntent()Landroid/content/Intent;
    move-result-object v0
    if-eqz v0, :cond_done

    invoke-virtual {v0}, Landroid/content/Intent;->getData()Landroid/net/Uri;
    move-result-object v1
    if-eqz v1, :cond_done

    const-string v2, "target"
    invoke-virtual {v1, v2}, Landroid/net/Uri;->getQueryParameter(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v2
    invoke-direct {p0, v2}, Llab/phantom/companion/demo/debug/InspectorActivity;->renderTarget(Ljava/lang/String;)V

    :cond_done
    return-void
.end method`,
      },
    ],
    resources: [
      {
        path: 'res/xml/network_security_config.xml',
        type: 'xml',
        sizeLabel: '412 B',
        preview: `<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /></trust-anchors>
  </base-config>
  <debug-overrides>
    <trust-anchors><certificates src="user" /></trust-anchors>
  </debug-overrides>
</network-security-config>`,
      },
      {
        path: 'res/values/strings.xml',
        type: 'values',
        sizeLabel: '620 B',
        preview: `<resources>
  <string name="app_name">PHANTOM Companion (Demo)</string>
  <string name="pairing_hint">Scan QR code from Fedora desktop</string>
  <string name="channel_sync">Session Sync Service</string>
</resources>`,
      },
      {
        path: 'res/layout/activity_pairing.xml',
        type: 'layout',
        sizeLabel: '1.8 KB',
        preview: `<LinearLayout android:orientation="vertical" android:padding="24dp">
  <TextView android:id="@+id/title" android:text="@string/pairing_hint" />
  <SurfaceView android:id="@+id/qr_preview" android:layout_width="match_parent" android:layout_height="280dp" />
</LinearLayout>`,
      },
      {
        path: 'lib/arm64-v8a/libphantom_crypto.so',
        type: 'lib',
        sizeLabel: '1.4 MB',
        preview: 'Binary ELF shared object (arm64-v8a). Native inspection requires readelf/objdump via Fedora host.',
      },
    ],
    analysisSummary: [
      { category: 'Manifest & Exports', severity: 'High', note: 'InspectorActivity is exported with a deep-link filter and no custom permission guard.' },
      { category: 'Build Flags', severity: 'Medium', note: 'android:debuggable="true" enabled in sample debug archive.' },
      { category: 'Permissions', severity: 'Medium', note: 'READ_LOGS requested; strip from release manifest.' },
      { category: 'Transport Security', severity: 'Low', note: 'Cleartext traffic disabled globally; debug-overrides trusts user CAs.' },
    ],
  },
  {
    id: 'apk-demo-release-250',
    fileName: 'sample-companion-release-2.5.0.apk',
    packageName: 'lab.phantom.companion.demo',
    versionName: '2.5.0-demo',
    versionCode: 250,
    minSdk: 29,
    targetSdk: 35,
    sizeBytes: 17196646,
    sizeLabel: '16.4 MB',
    sha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    sha1: '7b52009b64fd0a2a49e6d8a939753077792b0554',
    signatureScheme: 'APK Signature Scheme v3 (Release Profile Demo)',
    debuggable: false,
    allowBackup: false,
    usesCleartextTraffic: false,
    source: 'demo-sample',
    importedAt: '2026-12-25T08:10:00Z',
    permissions: [
      { name: 'android.permission.INTERNET', risk: 'Normal', note: 'Syncs with paired Fedora workstation over local TLS.' },
      { name: 'android.permission.ACCESS_NETWORK_STATE', risk: 'Normal', note: 'Detects Wi-Fi LAN availability for ADB pairing.' },
      { name: 'android.permission.FOREGROUND_SERVICE', risk: 'Normal', note: 'Keeps telemetry session visible in notification shade.' },
      { name: 'android.permission.POST_NOTIFICATIONS', risk: 'Runtime', note: 'Surfaces approval prompts from Phantom desktop.' },
      { name: 'android.permission.USE_BIOMETRIC', risk: 'Normal', note: 'Added to protect sensitive approval confirmations.' },
    ],
    activities: [
      { name: '.ui.MainActivity', exported: true, intentFilter: 'MAIN / LAUNCHER' },
      { name: '.ui.PairingActivity', exported: false, intentFilter: 'None' },
      { name: '.debug.InspectorActivity', exported: false, intentFilter: 'Removed from release manifest' },
    ],
    manifestXml: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="lab.phantom.companion.demo"
    android:versionCode="250"
    android:versionName="2.5.0-demo">

    <!-- DEMO RELEASE SAMPLE — compare against 2.4.1 debug build -->
    <uses-sdk android:minSdkVersion="29" android:targetSdkVersion="35" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.USE_BIOMETRIC" />

    <application
        android:name=".PhantomApp"
        android:allowBackup="false"
        android:debuggable="false"
        android:networkSecurityConfig="@xml/network_security_config"
        android:usesCleartextTraffic="false">
        <activity android:name=".ui.MainActivity" android:exported="true" />
        <activity android:name=".debug.InspectorActivity" android:exported="false" />
    </application>
</manifest>`,
    javaFiles: [
      {
        path: 'lab/phantom/companion/demo/bridge/SessionClient.java',
        language: 'java',
        content: `package lab.phantom.companion.demo.bridge;

/** DEMO RELEASE SAMPLE — adds strict SPKI length guard. */
public final class SessionClient {
    public boolean verifyHostPin(String observedSha256, String pinnedSha256) {
        return pinnedSha256 != null && pinnedSha256.length() == 64 && pinnedSha256.equals(observedSha256);
    }
}`,
      },
    ],
    smaliFiles: [
      {
        path: 'smali/lab/phantom/companion/demo/bridge/SessionClient.smali',
        language: 'smali',
        content: `.class public final Llab/phantom/companion/demo/bridge/SessionClient;
.super Ljava/lang/Object;
# DEMO RELEASE SAMPLE — stripped debug symbols`,
      },
    ],
    resources: [
      {
        path: 'res/xml/network_security_config.xml',
        type: 'xml',
        sizeLabel: '228 B',
        preview: `<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /></trust-anchors>
  </base-config>
</network-security-config>`,
      },
      {
        path: 'res/values/strings.xml',
        type: 'values',
        sizeLabel: '640 B',
        preview: `<resources>
  <string name="app_name">PHANTOM Companion</string>
  <string name="biometric_prompt">Confirm privileged approval</string>
</resources>`,
      },
    ],
    analysisSummary: [
      { category: 'Manifest & Exports', severity: 'Low', note: 'InspectorActivity set exported="false" in release sample.' },
      { category: 'Build Flags', severity: 'Low', note: 'android:debuggable="false" verified in demo release profile.' },
      { category: 'Permissions', severity: 'Low', note: 'READ_LOGS removed; USE_BIOMETRIC added for approval prompts.' },
    ],
  },
];

export const DEMO_APK_ANALYSIS_HISTORY: ApkAnalysisRun[] = [
  {
    id: 'ANL-102',
    apkId: 'apk-demo-release-250',
    fileName: 'sample-companion-release-2.5.0.apk',
    tool: 'Static Comparison Baseline',
    status: 'Simulated',
    dataOrigin: 'simulated-demo',
    timestamp: '2026-12-25T08:12:00Z',
    summary: 'Loaded hardened release baseline for comparison against debug build 2.4.1.',
  },
  {
    id: 'ANL-101',
    apkId: 'apk-demo-debug-241',
    fileName: 'sample-companion-debug-2.4.1.apk',
    tool: 'JADX / Apktool / MobSF (Disconnected)',
    status: 'Simulated',
    dataOrigin: 'simulated-demo',
    timestamp: '2026-12-24T16:04:00Z',
    summary: 'Seeded demo debug sample; live decompilation awaits Fedora Tauri 2 host.',
  },
];

export const DEMO_ANDROID_DEVICES: AndroidDeviceRecord[] = [
  {
    id: 'dev-oppo-primary',
    label: 'OPPO Companion Target (Planned)',
    model: 'CPH-series (ColorOS)',
    manufacturer: 'OPPO',
    androidVersion: 'Android 15',
    sdkInt: 35,
    serial: 'Unassigned (USB pending)',
    transport: 'usb',
    endpoint: 'usb:oppo-primary',
    connectionState: 'unpaired',
    screenResolution: '1080 × 2400',
    dpi: '420 dpi',
    abi: 'arm64-v8a',
    notes: 'Primary companion device slot. Pair via authorized USB ADB before enabling wireless TLS.',
    isDemo: true,
  },
  {
    id: 'dev-oppo-wifi',
    label: 'OPPO Wireless Debug Slot',
    model: 'CPH-series (ColorOS)',
    manufacturer: 'OPPO',
    androidVersion: 'Android 15',
    sdkInt: 35,
    serial: 'Unpaired',
    transport: 'wifi-tls',
    endpoint: '192.168.1.42:37891',
    connectionState: 'disconnected',
    screenResolution: '1080 × 2400',
    dpi: '420 dpi',
    abi: 'arm64-v8a',
    notes: 'Planned wireless ADB debugging endpoint over trusted home LAN.',
    isDemo: true,
  },
  {
    id: 'dev-appium-slot',
    label: 'Appium Runner Slot',
    model: 'External WebDriver',
    manufacturer: 'N/A',
    androidVersion: 'Any supported',
    sdkInt: 35,
    serial: 'Not configured',
    transport: 'wifi-tls',
    endpoint: '127.0.0.1:4723',
    connectionState: 'not-configured',
    screenResolution: 'Dynamic',
    dpi: 'Dynamic',
    abi: 'N/A',
    notes: 'UI automation runner placeholder awaiting local Appium server.',
    isDemo: true,
  },
];

export const DEMO_DEVICE_SCREENSHOTS: DeviceScreenshotRecord[] = [
  {
    id: 'shot-1',
    deviceId: 'dev-oppo-primary',
    label: 'Companion pairing placeholder',
    capturedAt: '2026-12-24T19:30:00Z',
    resolution: '1080 × 2400',
    source: 'demo-placeholder',
    note: 'Wireframe placeholder — live PNG capture requires connected scrcpy/ADB bridge.',
  },
  {
    id: 'shot-2',
    deviceId: 'dev-oppo-primary',
    label: 'Approval prompt mockup',
    capturedAt: '2026-12-24T19:45:00Z',
    resolution: '1080 × 2400',
    source: 'demo-placeholder',
    note: 'Demonstrates screenshot gallery layout inside Device Lab.',
  },
];

export const DEMO_DEVICE_LOGS: DeviceLogEntry[] = [
  { id: 'log-1', deviceId: 'dev-oppo-primary', timestamp: '12-25 09:14:02.104', level: 'I', tag: 'PhantomDemo', message: 'Sample logcat buffer — no physical device attached', source: 'demo-sample' },
  { id: 'log-2', deviceId: 'dev-oppo-primary', timestamp: '12-25 09:14:02.218', level: 'W', tag: 'BridgeHost', message: 'Waiting for native Fedora ADB daemon via Tauri 2 IPC', source: 'demo-sample' },
  { id: 'log-3', deviceId: 'dev-oppo-primary', timestamp: '12-25 09:14:02.502', level: 'I', tag: 'PairingUI', message: 'Target profile ready: OPPO ColorOS (Android 15)', source: 'demo-sample' },
  { id: 'log-4', deviceId: 'dev-oppo-wifi', timestamp: '12-25 09:14:03.001', level: 'D', tag: 'WirelessADB', message: 'mDNS discovery unavailable inside browser sandbox', source: 'demo-sample' },
  { id: 'log-5', deviceId: 'dev-oppo-wifi', timestamp: '12-25 09:14:03.410', level: 'E', tag: 'Transport', message: 'TCP handshake not attempted — host adapter disconnected', source: 'demo-sample' },
];

export const DEMO_SECURITY_SCOPES: SecurityScopeRule[] = [
  {
    id: 'scope-apk-demo',
    targetPattern: 'lab.phantom.companion.demo',
    kind: 'Package',
    authorized: true,
    allowsIntrusive: true,
    authorizedBy: 'Lab Operator',
    notes: 'Personal companion debug package — passive and approval-gated dynamic checks permitted.',
  },
  {
    id: 'scope-local-api',
    targetPattern: '127.0.0.1:3000',
    kind: 'Host',
    authorized: true,
    allowsIntrusive: false,
    authorizedBy: 'Lab Operator',
    notes: 'Local dev proxy — passive validation checks only.',
  },
  {
    id: 'scope-oppo-device',
    targetPattern: 'usb:oppo-primary',
    kind: 'Device',
    authorized: true,
    allowsIntrusive: true,
    authorizedBy: 'Lab Operator',
    notes: 'Owned personal OPPO device — requires operator approval for Frida/shell hooks.',
  },
  {
    id: 'scope-external-blocked',
    targetPattern: 'api.external-prod.example',
    kind: 'Host',
    authorized: false,
    allowsIntrusive: false,
    authorizedBy: 'Unauthorised',
    notes: 'Example out-of-scope target illustrating policy gate blocking.',
  },
];

export const DEMO_SECURITY_ASSESSMENTS: SecurityAssessmentRecord[] = [
  {
    id: 'ASM-201',
    title: 'Companion APK Debug Surface Review',
    projectId: 'proj-apk-triage',
    targetScope: 'lab.phantom.companion.demo',
    mode: 'Passive',
    status: 'Simulated',
    dataOrigin: 'simulated-demo',
    summary: 'Static manifest, permission, and debug-override review against OWASP MASVS baseline.',
    createdAt: '2026-12-24T16:05:00Z',
  },
  {
    id: 'ASM-202',
    title: 'Frida SSL Context Pinning Probe (Gated)',
    projectId: 'proj-apk-triage',
    targetScope: 'usb:oppo-primary',
    mode: 'Active (Intrusive)',
    status: 'Pending Approval',
    dataOrigin: 'simulated-demo',
    summary: 'Requires paired native ADB/Frida host plus explicit operator approval before execution.',
    createdAt: '2026-12-25T08:42:00Z',
  },
];
