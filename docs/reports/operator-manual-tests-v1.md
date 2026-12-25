# PHANTOM — OPERATOR MANUAL TESTS v1

**Project:** Phantom — Your Personal AI Lab  
**Date:** Fri Dec 25 2026  
**Android test device:** OPPO A37fw, Android 5.1.1, API 22, ARM64  

This document contains the three operator-facing physical checks that could **not** be completed in this headless, automated milestone. They remain `NOT TESTED` until an operator performs them.

---

## 1. Physical USB disconnect & reconnect (scrcpy session)

**Status:** NOT TESTED  
**Preconditions:**
- OPPO A37fw connected via USB and ADB-authorized (`adb devices -l` shows it).
- Phantom production binary built and launched (`src-tauri/target/release/phantom`).
- Device Lab view accessible.

**Procedure:**
1. Connect the OPPO A37fw through USB. Confirm it is detected and authorized in Device Lab.
2. Open Phantom Device Lab → Mirroring tab.
3. Start a normal scrcpy mirroring session (control disabled). Confirm session status becomes `Mirroring Active` and the scrcpy process is alive.
4. Physically disconnect the USB cable from the OPPO device. (The operator must perform this action — do not simulate via software.)
5. Observe Device Lab: the session status should transition to `Disconnected` with a reason, and a `phantom://device/mirroring-disconnected` event should be emitted.
6. Confirm the scrcpy process terminates (no orphan scrcpy process; check via `ps aux | grep scrcpy`).
7. Reconnect the USB cable.
8. Wait for fresh ADB discovery. Confirm the device reappears as authorized.
9. Confirm the old session does **not** automatically restart — a new explicit operator action (`Start scrcpy Stream`) is required to begin a fresh mirroring session.

**Evidence to record:**
- Test start timestamp.
- Session state before removal (`Mirroring Active`).
- Device-disconnect event / status after removal (`Disconnected` + reason).
- Process termination result (scrcpy gone, no orphan).
- Device discovery after reconnection (authorized).
- Fresh authorization result.
- Fresh session startup result (operator-initiated).

**Avoid disclosing:** the physical device serial in ordinary screenshots/reports unless strictly necessary.

---

## 2. Interactive scrcpy input verification

**Status:** NOT TESTED  
**Preconditions:**
- OPPO A37fw connected via USB and ADB-authorized.
- Phantom production binary built and launched.
- Device Lab view accessible.

**Procedure:**
1. Connect and authorize the OPPO device.
2. Start scrcpy **with control disabled**. Verify the phone screen is visible (mirroring). Confirm Phantom identifies the session as `Mirroring Active` (not `Controlling Active`).
3. Stop the session.
4. Start a new session **with control explicitly enabled** (`Interactive control` checkbox / `control: true`). Confirm the UI reports `Controlling Active`.
5. Use the scrcpy window to perform **one harmless touch interaction** — e.g., opening a normal Settings screen or navigating between safe, non-destructive screens.
6. Confirm the expected reaction on the physical phone (screen changes in response to the touch).
7. Stop the session through Phantom. Confirm the process terminates cleanly (no orphan scrcpy process).

**Required proof:**
A valid control test requires evidence of **actual input reaching the phone**. A running scrcpy process, an ADB connection, or `--stay-awake` acceptance is **not sufficient**. Capture the screen state before and after the interaction where possible.

**Do not:** trigger a reset, installation, uninstall, account operation, or destructive setting change.

**Avoid disclosing:** the physical device serial in ordinary screenshots/reports unless strictly necessary.

---

## 3. scrcpy video-frame verification

**Status:** NOT TESTED  
**Preconditions:**
- OPPO A37fw connected via USB and ADB-authorized.
- Phantom production binary built and launched.
- Device Lab mirroring session running (control enabled or disabled — frame capture does not require control).

**Procedure:**
1. Determine the least invasive supported method to capture a frame from the existing scrcpy session (e.g., reading the scrcpy video stream surface or a frame-grab API exposed by the Tauri integration).
2. Verify:
   - Frame data is present (non-empty).
   - Image decoding succeeds (decodable image format).
   - Dimensions are valid (e.g., 720×1280 for the OPPO A37fw).
   - The frame corresponds to the connected OPPO device (content matches the device screen).
   - Frame capture does **not** require an unapproved control operation.

**Do not:** claim the stream works based solely on process liveness. An ADB screenshot **cannot** substitute for a scrcpy stream frame.

**If the environment is headless** (no visible rendering session) or the chosen implementation cannot expose a frame, document the limitation and leave visual verification as `NOT TESTED`. Do not introduce a large video framework just to force this test to pass.

---

## Test result recording template

For each test, record:

| Field | Value |
|-------|-------|
| Test name | |
| Status | `PASS` / `FAIL` / `NOT TESTED` / `BLOCKED` |
| Preconditions met | Yes / No |
| Start timestamp | |
| Steps performed | |
| Expected behavior | |
| Actual result | |
| Evidence location | |
| Operator | |
| Remaining limitation | |

**Rule:** Do not mark an operator test completed before the operator performs it and records evidence.
