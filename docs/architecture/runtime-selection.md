# Runtime Selection

**Status:** Implemented.

## Design

Phantom supports two clearly separated runtimes. The correct runtime is selected using the official Tauri v2 API — detection of `window.__TAURI__` — and never exposes native operations to ordinary browser execution.

```
Browser Runtime                          Native Tauri Runtime
└── browserPhantomRuntime                └── buildTauriRuntime() → Rust invoke()
     └── honest disconnected adapters       └── typed Rust commands
```

## Files

- `src/services/contracts.ts` — `PhantomRuntime.host` type: `'browser-sandbox' | 'tauri-fedora'`
- `src/services/runtime.ts` — `browserPhantomRuntime`, `buildTauriRuntime()`, `getPhantomRuntime()`
- `src/services/nativeBridge.ts` — `isTauriAvailable()`, `invoke()` wrappers
- `src/state/WorkspaceContext.tsx` — loads runtime on mount via `getPhantomRuntime()`

## Selection logic (`getPhantomRuntime`)

```ts
export async function getPhantomRuntime(): Promise<PhantomRuntime> {
  const { isTauriAvailable } = await import('./nativeBridge');
  if (isTauriAvailable()) {
    try {
      return await buildTauriRuntime(); // Rust invoke() commands
    } catch {
      return browserPhantomRuntime; // honest fallback
    }
  }
  return browserPhantomRuntime; // browser preview
}
```

## Contract preservation

- Browser preview: `browserPhantomRuntime.bridges` reports `disconnected` for adb/scrcpy/jadx/apktool/mobsf/frida/mcp. The UI shows this honestly.
- Tauri: `buildTauriRuntime()` calls `getHostStatus()` / `getHostCapabilities()` / `getAdbDiscovery()` and adapts the results into `BridgeHealth[]`.
- No native connections are fabricated. The browser preview never loads the Tauri `invoke` API.

## Backwards compatibility

Existing browser preview is unchanged. `npm run dev` (Express + Vite) still works. The `npm run tauri:dev` command is additive.
