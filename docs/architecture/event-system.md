# Event System

**Status:** Implemented (Rust emission + TypeScript subscription); end-to-end verification pending Tauri binary build.

## Design

Phantom prefers **Tauri events** for desktop-native event delivery. No second event system is introduced. The future mobile companion may use an authenticated WebSocket service when required.

```
Rust command handler
      |
      v
app.handle().emit("phantom://<category>", payload)
      |
      v
Tauri IPC event
      |
      v
TypeScript listen() + cleanup
      |
      v
React UI activity display
```

## Event categories

| Event | Meaning |
|-------|---------|
| `phantom://runtime/ready` | Native host started (app version) |
| `phantom://runtime/error` | Native host error |
| `phantom://database/ready` | SQLite initialized + migrated |
| `phantom://database/migrated` | Migration applied |
| `phantom://database/backup-created` | Verified backup created |
| `phantom://device/discovered` | ADB device discovery result |
| `phantom://device/connected` | Device connected |
| `phantom://device/disconnected` | Device disconnected |
| `phantom://device/error` | Device error |
| `phantom://task/created|started|progress|completed|failed|cancelled` | Task lifecycle |
| `phantom://security/approval-required` | Security approval gate |
| `phantom://memory/created|updated|deleted` | Memory CRUD |

## Payload contract

Every event payload is typed and validated:

```ts
interface PhantomEvent {
  event: string;           // full phantom://... name
  timestamp: string;       // RFC3339
  correlation_id?: string; // for tracing
  status: string;          // safe status metadata
  payload: unknown;        // limited, safe metadata
}
```

**Never emitted:** API keys, credentials, passwords, private project contents, full memory bodies.

## Frontend subscription service

`src/services/nativeBridge.ts` → `subscribeToPhantomEvents(onEvent)`:
- Subscribes to each known Phantom channel via Tauri `listen()`
- Returns an `unlisten` function for cleanup on unmount
- Prevents duplicate listeners (one subscription per channel)
- Handles failed connections gracefully (emit errors are swallowed, not surfaced as crashes)

In `WorkspaceContext`, native host status is loaded on mount and refreshed via `refreshNativeStatus()`. Genuine host events are reflected in the Device Lab, Settings, and Dashboard. **No live native activity is simulated.**

## Files

- `src-tauri/src/events/mod.rs` — `emit_with_handle()`, `EventPayload`
- `src-tauri/src/commands/{host,adb,memory,backup}.rs` — emit events on operations
- `src-tauri/src/lib.rs` — emits `phantom://runtime/ready` on setup
- `src/services/nativeBridge.ts` — `subscribeToPhantomEvents()`, `PhantomEvent` type
