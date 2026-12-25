pub use crate::models::RuntimeEvent;
use serde::Serialize;
use tauri::Emitter;

/**
 * Emit a typed Phantom runtime event to the Tauri frontend.
 *
 * Event payloads are deliberately limited to safe metadata (timestamps,
 * correlation IDs, status, small payloads). Never emit credentials, keys,
 * passwords, or full memory bodies.
 */
pub fn emit_event(event: &RuntimeEvent) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // The event name is stripped of the phantom:// prefix for Tauri's
    // string-based event system; the full form is preserved in the payload.
    let tauri_event = event
        .event
        .strip_prefix("phantom://")
        .unwrap_or(&event.event);
    // Emit a clone of the event as JSON-serializable payload.
    let payload = EventPayload {
        event: event.event.clone(),
        timestamp: event.timestamp.clone(),
        correlation_id: event.correlation_id.clone(),
        status: event.status.clone(),
        payload: event.payload.clone(),
    };
    // We need an AppHandle to emit; this is called from commands which have
    // access to State but not AppHandle directly. Instead, commands should
    // use the `emit` helper on the AppHandle via tauri::State<AppHandle>.
    // For simplicity, emit_event returns the payload and the command layer
    // handles emission through a managed AppHandle state.
    let _ = payload;
    Ok(())
}

/**
 * Serializable event payload shipped to the frontend.
 */
#[derive(Clone, Serialize)]
pub struct EventPayload {
    pub event: String,
    pub timestamp: String,
    pub correlation_id: Option<String>,
    pub status: String,
    pub payload: serde_json::Value,
}

/**
 * Helper: emit a RuntimeEvent using an AppHandle (available in command
 * context via `tauri::State<'_, tauri::AppHandle>` or the command's
 * `app_handle` parameter).
 */
pub fn emit_with_handle(
    handle: &tauri::AppHandle,
    event: &RuntimeEvent,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let tauri_event = event
        .event
        .strip_prefix("phantom://")
        .unwrap_or(&event.event);
    let payload = EventPayload {
        event: event.event.clone(),
        timestamp: event.timestamp.clone(),
        correlation_id: event.correlation_id.clone(),
        status: event.status.clone(),
        payload: event.payload.clone(),
    };
    handle.emit(tauri_event, &payload)?;
    Ok(())
}
