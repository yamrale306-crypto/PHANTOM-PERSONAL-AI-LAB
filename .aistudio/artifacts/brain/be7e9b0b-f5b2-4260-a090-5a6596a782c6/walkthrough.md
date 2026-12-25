# Security Summary

**Reviewed Files**: 40
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Network Binding | `server.ts` | 194 | The server always listened on `0.0.0.0`, exposing local Fedora instances on all network interfaces by default. | High | Fixed | Added `resolveServerHost()` in `server/security.ts` to bind strictly to loopback `127.0.0.1` by default, allowing explicit `PHANTOM_HOST`/`HOST` overrides and hosted preview environments. |
| Missing API Access Control | `server.ts` | 56 | Sensitive routes (`POST /api/assistant`) had no token gate, allowing any reachable caller to consume server cloud AI quota. | High | Fixed | Added `createApiAuthGuard()` using constant-time token comparison (`PHANTOM_API_TOKEN`), fail-closed protection on unconfigured standalone non-loopback hosts, and an in-memory browser token input (never written to `localStorage`). |
| Unbounded Request Rate & Size | `server.ts` | 30, 56 | JSON body parsing allowed up to `2mb` with no per-client rate limiting on `/api/*` or `/api/assistant`. | Medium | Fixed | Lowered JSON limit to `100kb`, added bounded `FixedWindowRateLimiter` middleware (`120/min` API, `20/min` assistant), and returned safe `413`/`429` JSON errors. |
| Incomplete Request Validation & Model Fallback | `server.ts` | 86–125 | Unknown model IDs silently fell back to `gemini-helium`, metadata fields lacked length caps, and history roles were not strictly validated. | Medium | Fixed | Added `validateAssistantRequestBody()` rejecting unsupported models (`400 UNSUPPORTED_MODEL`), enforcing field length limits, strict `user`/`assistant` role checks, and identifier pattern validation. |
| Raw Upstream Error Leakage | `server.ts` | 164 | Failed provider calls could forward raw upstream SDK exception messages to the browser client. | Medium | Fixed | Added `toSafeUpstreamError()` to map provider failures to controlled HTTP statuses and generic safe messages without leaking internal details or credentials. |
| Missing Origin Checks & Security Headers | `server.ts` | 29 | Mutating API calls lacked `Origin` validation and standard response security headers. | Medium | Fixed | Added `createOriginGuard()` (blocking cross-origin mutating requests without wildcard CORS) and `securityHeadersMiddleware` (`nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/*`, `x-powered-by` disabled). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/aiGateway.ts` | `GEMINI_API_KEY` and optional provider keys are read solely on the server from `process.env`; `.env.example` holds empty placeholders only. |
| Backend Memory Isolation | `server/memoryStore.ts` | `MemoryIsolationService` enforces `global`, `project`, `agent`, `application`, and `session` partition checks on the server before reads, creates, or deletes. |
| Agent Permission Boundaries | `server/agentPolicy.ts` | `evaluateDelegationPolicy()` blocks `native-autonomous` execution in browser preview, enforces project access lists, and enforces `Allow`/`Ask`/`Deny` MCP tool policies. |
| In-Memory Client Token | `src/services/runtime.ts` | Optional `PHANTOM_API_TOKEN` entered in the UI is held strictly in JS memory and never persisted to `localStorage` or `sessionStorage`. |
| Safe Workflow Evaluation | `src/state/engineeringLogic.ts` | Condition expressions use a deterministic regex parser with zero `eval()` or dynamic code execution. |
| Dependency Audit | `bun.lock` | `bun audit` checked 258 packages and reported 0 vulnerabilities. |

## PoC Verification

### Cross-Project Memory Access & Unauthenticated API Abuse

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing authentication, cross-origin protection, payload limits, and backend memory isolation |
| Impact | High |
| Affected File | `server.ts` / `server/security.ts` / `server/memoryStore.ts` |
| Test Scenario | Real HTTP requests sent to `createPhantomApp()` on loopback without a Bearer token, with a foreign `Origin: https://evil.example.com`, with a `110 KB` JSON payload, with an unsupported model `local-gguf`, and reading `proj-alpha` memory while scoped to `proj-beta`. |

#### How It Was Fixed
Protected API endpoints pass through `securityHeadersMiddleware`, `express.json({ limit: '100kb' })`, `apiRateLimiter`, `createOriginGuard()`, and `createApiAuthGuard()` before reaching validated route handlers or `MemoryIsolationService`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/assistant` arrives at `createApiAuthGuard()` (`server/security.ts`) | Rejected with `401 AUTH_REQUIRED` |
| 2 | Authenticated `POST /api/assistant` with `Origin: https://evil.example.com` hits `createOriginGuard()` (`server/security.ts`) | Rejected with `403 ORIGIN_DENIED` |
| 3 | `110 KB` body hits `express.json({ limit: '100kb' })` error handler (`server.ts`) | Rejected with `413 PAYLOAD_TOO_LARGE` |
| 4 | `model: "local-gguf"` hits `validateAssistantRequestBody()` (`server/security.ts`) | Rejected with `400 UNSUPPORTED_MODEL` |
| 5 | `GET /api/memory?scope=project&ownerId=proj-alpha` with header `X-Phantom-Project-Id: proj-beta` hits `MemoryIsolationService.resolveAuthorizedOwner()` (`server/memoryStore.ts`) | Rejected with `403 MEMORY_SCOPE_DENIED` |
| 6 | Third request to `/api/assistant` within a 2-request test window hits `FixedWindowRateLimiter.check()` (`server/security.ts`) | Rejected with `429 RATE_LIMITED` |

#### Conclusion
**Fix Verified** - All six boundary checks are exercised and verified passing in `server/security.test.ts` (`npm test`: 29/29 passing).
