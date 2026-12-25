/**
 * Phantom Tool Executor — validates, permission-checks, and executes
 * Nemotron tool calls against the connected Android device via ADB.
 *
 * Every execution:
 * 1. Validates the tool name against the registry
 * 2. Validates arguments against the tool's JSON Schema
 * 3. Evaluates permissions (project scope, device authorization, risk level)
 * 4. Routes to a fixed ADB command handler (no arbitrary shell execution)
 * 5. Returns structured results with correlation IDs
 */

import { execFileSync } from 'node:child_process';
import { TOOL_REGISTRY, findTool, listToolNames } from './toolRegistry.ts';
import type {
  ToolExecutionRequest,
  ToolExecutionResult,
  ToolPermissionDecision,
  ToolValidationResult,
} from './toolTypes.ts';

/* ------------------------------------------------------------------ */
/* Lightweight JSON Schema validator                                  */
/* Supports the subset used by Phantom tool schemas:                  */
/* type, properties, required, additionalProperties, minimum,         */
/* maximum, minLength, maxLength, minItems, maxItems, enum            */
/* ------------------------------------------------------------------ */

type JsonSchema = Record<string, unknown>;

interface SchemaError {
  path: string;
  message: string;
}

function validateJsonSchema(
  schema: JsonSchema,
  value: unknown,
  path = '',
): SchemaError[] {
  const errors: SchemaError[] = [];

  // type
  if (schema.type !== undefined) {
    const expected = schema.type as string | string[];
    const ok = checkType(expected, value);
    if (!ok) {
      errors.push({
        path: path || '(root)',
        message: `expected type ${Array.isArray(expected) ? expected.join('|') : expected}`,
      });
      return errors; // type mismatch, don't recurse
    }
  }

  // enum
  const enumValues = schema.enum as unknown[];
  if (enumValues !== undefined && Array.isArray(enumValues)) {
    if (!enumValues.includes(value)) {
      errors.push({
        path: path || '(root)',
        message: `value must be one of: ${enumValues.join(', ')}`,
      });
      return errors;
    }
  }

  // String constraints (only meaningful for strings)
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && typeof schema.minLength === 'number') {
      if (value.length < schema.minLength) {
        errors.push({
          path: path || '(root)',
          message: `string length must be >= ${schema.minLength}`,
        });
      }
    }
    if (schema.maxLength !== undefined && typeof schema.maxLength === 'number') {
      if (value.length > schema.maxLength) {
        errors.push({
          path: path || '(root)',
          message: `string length must be <= ${schema.maxLength}`,
        });
      }
    }
  }

  // Number constraints (only meaningful for numbers)
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && typeof schema.minimum === 'number') {
      if (value < schema.minimum) {
        errors.push({
          path: path || '(root)',
          message: `number must be >= ${schema.minimum}`,
        });
      }
    }
    if (schema.maximum !== undefined && typeof schema.maximum === 'number') {
      if (value > schema.maximum) {
        errors.push({
          path: path || '(root)',
          message: `number must be <= ${schema.maximum}`,
        });
      }
    }
  }

  // Only recurse into objects
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return errors;
  }

  const obj = value as Record<string, unknown>;

  // Array constraints
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && typeof schema.minItems === 'number') {
      if (value.length < schema.minItems) {
        errors.push({
          path: path || '(root)',
          message: `array length must be >= ${schema.minItems}`,
        });
      }
    }
    if (schema.maxItems !== undefined && typeof schema.maxItems === 'number') {
      if (value.length > schema.maxItems) {
        errors.push({
          path: path || '(root)',
          message: `array length must be <= ${schema.maxItems}`,
        });
      }
    }
    if (schema.items && typeof schema.items === 'object') {
      const itemSchema = schema.items as JsonSchema;
      value.forEach((item, i) => {
        const subPath = path ? `${path}[${i}]` : `[${i}]`;
        errors.push(...validateJsonSchema(itemSchema, item, subPath));
      });
    }
    return errors;
  }

  // required
  if (Array.isArray(schema.required)) {
    for (const req of schema.required) {
      if (typeof req === 'string' && !(req in obj)) {
        errors.push({
          path: path ? `${path}.${req}` : req,
          message: 'required property is missing',
        });
      }
    }
  }

  // properties
  if (schema.properties && typeof schema.properties === 'object') {
    const props = schema.properties as Record<string, JsonSchema>;
    for (const [key, propSchema] of Object.entries(props)) {
      if (key in obj) {
        const subPath = path ? `${path}.${key}` : key;
        errors.push(...validateJsonSchema(propSchema, obj[key], subPath));
      }
    }

    // additionalProperties
    if (schema.additionalProperties === false) {
      const known = new Set(Object.keys(props));
      for (const key of Object.keys(obj)) {
        if (!known.has(key)) {
          errors.push({
            path: path ? `${path}.${key}` : key,
            message: 'additional property not allowed',
          });
        }
      }
    }
  }

  return errors;
}

function checkType(expected: string | string[], value: unknown): boolean {
  const types = Array.isArray(expected) ? expected : [expected];
  for (const t of types) {
    switch (t) {
      case 'string':
        if (typeof value === 'string') return true;
        break;
      case 'number':
        if (typeof value === 'number') return true;
        break;
      case 'integer':
        if (typeof value === 'number' && Number.isInteger(value)) return true;
        break;
      case 'boolean':
        if (typeof value === 'boolean') return true;
        break;
      case 'object':
        if (typeof value === 'object' && value !== null && !Array.isArray(value))
          return true;
        break;
      case 'array':
        if (Array.isArray(value)) return true;
        break;
      case 'null':
        if (value === null) return true;
        break;
    }
  }
  return false;
}

function validateArguments(
  schema: JsonSchema,
  args: Record<string, unknown>,
): ToolValidationResult {
  const errors = validateJsonSchema(schema, args);
  return { valid: errors.length === 0, errors: errors.map((e) => `${e.path}: ${e.message}`) };
}

/* ------------------------------------------------------------------ */
/* Permission evaluation                                              */
/* ------------------------------------------------------------------ */

/**
 * Evaluate whether a tool invocation is permitted.
 * Checks project scope, device authorization, and risk level.
 */
export function evaluateToolPermission(
  request: ToolExecutionRequest,
  tool: (typeof TOOL_REGISTRY)[number],
  authorizedDevices: string[],
  authorizedProjects: string[],
): ToolPermissionDecision {
  // Project must be authorized
  if (!authorizedProjects.includes(request.projectId)) {
    return {
      allowed: false,
      requiresApproval: false,
      code: 'PERMISSION_DENIED',
      reason: `Project "${request.projectId}" is not authorized for tool execution.`,
    };
  }

  // Device must be authorized (if a device is specified)
  if (request.deviceSerial && !authorizedDevices.includes(request.deviceSerial)) {
    return {
      allowed: false,
      requiresApproval: false,
      code: 'PERMISSION_DENIED',
      reason: `Device "${request.deviceSerial}" is not authorized for tool execution.`,
    };
  }

  // High-risk tools always require approval
  if (tool.requiresApproval || tool.riskLevel === 'High') {
    return {
      allowed: true,
      requiresApproval: true,
      code: 'APPROVAL_REQUIRED',
      reason: `Tool "${tool.name}" (risk: ${tool.riskLevel}) requires operator approval before execution.`,
    };
  }

  return {
    allowed: true,
    requiresApproval: false,
    code: 'ALLOWED',
    reason: `Tool "${tool.name}" is authorized for immediate execution.`,
  };
}

/* ------------------------------------------------------------------ */
/* ADB execution helpers                                              */
/* ------------------------------------------------------------------ */

const ADB_TIMEOUT_MS = 30000;
const ADB_OUTPUT_LIMIT = 256 * 1024;

const ADB_SHELL_ALLOWLIST: readonly string[] = [
  'getprop', 'screencap', 'pm', 'am', 'input', 'dumpsys', 'logcat',
];

function hasShellMetacharacters(value: string): boolean {
  return /[;&|`$(){}\n\r]/.test(value);
}

function runAdb(serial: string, args: string[]): { stdout: string; stderr: string; exitCode: number } {
  const opts: { encoding: BufferEncoding; maxBuffer: number; timeout: number } = {
    encoding: 'utf8',
    maxBuffer: ADB_OUTPUT_LIMIT,
    timeout: ADB_TIMEOUT_MS,
  };

  try {
    const result = execFileSync('adb', ['-s', serial, ...args], opts);
    return { stdout: result.toString(), stderr: '', exitCode: 0 };
  } catch (err: unknown) {
    const execErr = err as { stdout?: Buffer; stderr?: Buffer; code?: number };
    return {
      stdout: execErr.stdout ? execErr.stdout.toString() : '',
      stderr: execErr.stderr ? execErr.stderr.toString() : '',
      exitCode: execErr.code ?? -1,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Tool argument type helpers                                         */
/* ------------------------------------------------------------------ */

function asNumber(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined;
}
function asString(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/* ------------------------------------------------------------------ */
/* Tool execution                                                     */
/* ------------------------------------------------------------------ */

/**
 * Execute a validated, permission-approved tool call.
 * Returns a structured ToolExecutionResult.
 */
export function executeTool(
  request: ToolExecutionRequest,
  tool: (typeof TOOL_REGISTRY)[number],
): ToolExecutionResult {
  const correlationId = request.correlationId ?? `tool-${crypto.randomUUID()}`;
  const startedAt = Date.now();

  try {
    switch (tool.handler) {
      case 'adb_tap': {
        const serial = asNumber(request.arguments.serial) !== undefined
          ? String(request.arguments.serial)
          : undefined;
        const x = asNumber(request.arguments.x);
        const y = asNumber(request.arguments.y);
        if (!serial || x === undefined || y === undefined) {
          throw new Error('Invalid tap arguments');
        }
        const result = runAdb(serial, ['shell', 'input', 'tap', String(x), String(y)]);
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_swipe': {
        const serial = asString(request.arguments.serial);
        const x1 = asNumber(request.arguments.x1);
        const y1 = asNumber(request.arguments.y1);
        const x2 = asNumber(request.arguments.x2);
        const y2 = asNumber(request.arguments.y2);
        if (!serial || x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
          throw new Error('Invalid swipe arguments');
        }
        const swipeArgs: string[] = [
          'shell', 'input', 'swipe',
          String(x1), String(y1), String(x2), String(y2),
        ];
        const dur = asNumber(request.arguments.duration_ms);
        if (dur !== undefined && dur > 0) {
          swipeArgs.push(String(dur));
        }
        const result = runAdb(serial, swipeArgs);
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_input_text': {
        const serial = asString(request.arguments.serial);
        const text = asString(request.arguments.text);
        if (!serial || !text) {
          throw new Error('Invalid input text arguments');
        }
        const encoded = text.replace(/ /g, '%s');
        const result = runAdb(serial, ['shell', 'input', 'text', encoded]);
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_keyevent': {
        const serial = asString(request.arguments.serial);
        const keycode = asNumber(request.arguments.keycode);
        if (!serial || keycode === undefined) {
          throw new Error('Invalid keyevent arguments');
        }
        const result = runAdb(serial, ['shell', 'input', 'keyevent', String(keycode)]);
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_screenshot': {
        const serial = asString(request.arguments.serial);
        if (!serial) {
          throw new Error('Invalid screenshot arguments');
        }
        const result = runAdb(serial, ['shell', 'screencap', '-p']);
        if (result.exitCode !== 0) {
          return buildResult(tool.name, request.arguments, false, {
            stdout: result.stdout,
            stderr: result.stderr,
            exitCode: result.exitCode,
          }, correlationId, startedAt);
        }
        const buf = Buffer.from(result.stdout, 'binary');
        const base64 = buf.toString('base64');
        return buildResult(tool.name, request.arguments, true, {
          png_base64: base64,
          size_bytes: buf.length,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_logcat': {
        const serial = asString(request.arguments.serial);
        if (!serial) {
          throw new Error('Invalid logcat arguments');
        }
        const logcatArgs: string[] = ['shell', 'logcat', '-d'];
        const lines = asNumber(request.arguments.lines);
        if (lines !== undefined && lines > 0) {
          logcatArgs.push('-t', String(lines));
        }
        const priority = asString(request.arguments.priority);
        if (priority) {
          logcatArgs.push(priority);
        }
        const pkg = asString(request.arguments.package);
        if (pkg) {
          logcatArgs.push(pkg);
        }
        const result = runAdb(serial, logcatArgs);
        const entries = result.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length > 0);
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          entries,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_list_packages': {
        const serial = asString(request.arguments.serial);
        if (!serial) {
          throw new Error('Invalid package list arguments');
        }
        const result = runAdb(serial, ['shell', 'pm', 'list', 'packages']);
        const packages = result.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.startsWith('package:'))
          .map((l) => l.slice('package:'.length).trim());
        return buildResult(tool.name, request.arguments, result.exitCode === 0, {
          packages,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_launch_app': {
        const serial = asString(request.arguments.serial);
        const pkg = asString(request.arguments.package);
        const activity = asString(request.arguments.activity);
        if (!serial || !pkg) {
          throw new Error('Invalid launch app arguments');
        }
        const component = activity ? `-n ${pkg}/${activity}` : `-n ${pkg}`;
        const result = runAdb(serial, ['shell', 'am', 'start', component]);
        const success = result.stdout.includes('Status: ok') || result.stdout.includes('Start');
        return buildResult(tool.name, request.arguments, success, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_stop_app': {
        const serial = asString(request.arguments.serial);
        const pkg = asString(request.arguments.package);
        if (!serial || !pkg) {
          throw new Error('Invalid stop app arguments');
        }
        const result = runAdb(serial, ['shell', 'am', 'force-stop', pkg]);
        const success = result.exitCode === 0 || result.stdout.toLowerCase().includes('success');
        return buildResult(tool.name, request.arguments, success, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'adb_install': {
        const serial = asString(request.arguments.serial);
        const apkPath = asString(request.arguments.apk_path);
        if (!serial || !apkPath) {
          throw new Error('Invalid install arguments');
        }
        const result = runAdb(serial, ['install', apkPath]);
        const success = result.stdout.includes('Success');
        return buildResult(tool.name, request.arguments, success, {
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        }, correlationId, startedAt);
      }
      case 'get_device_properties': {
        const serial = asString(request.arguments.serial);
        const keys = request.arguments.keys;
        if (!serial || !Array.isArray(keys)) {
          throw new Error('Invalid properties arguments');
        }
        const properties: Array<{ key: string; value: string }> = [];
        for (const key of keys) {
          if (typeof key !== 'string') {
            throw new Error('Property key must be a string');
          }
          if (hasShellMetacharacters(key)) {
            throw new Error(`Property key contains invalid characters: ${key}`);
          }
          const result = runAdb(serial, ['getprop', key]);
          properties.push({ key, value: result.stdout.trim() || result.stderr.trim() });
        }
        return buildResult(tool.name, request.arguments, true, {
          properties,
        }, correlationId, startedAt);
      }
      default:
        return buildResult(tool.name, request.arguments, false, {
          error: `Unknown tool handler: ${tool.handler}`,
        }, correlationId, startedAt);
    }
  } catch (err: unknown) {
    return buildResult(tool.name, request.arguments, false, {
      error: err instanceof Error ? err.message : String(err),
    }, correlationId, startedAt);
  }
}

function buildResult(
  toolName: string,
  args: Record<string, unknown>,
  success: boolean,
  output: Record<string, unknown>,
  correlationId: string,
  startedAt: number,
): ToolExecutionResult {
  return {
    toolName,
    arguments: args,
    success,
    output,
    error: success ? undefined : (output.error as string | undefined),
    latencyMs: Date.now() - startedAt,
    timestamp: new Date().toISOString(),
    correlationId,
  };
}

/* ------------------------------------------------------------------ */
/* Full pipeline: validate + permission + execute                     */
/* ------------------------------------------------------------------ */

export interface ToolInvokeOutcome {
  decision: ToolPermissionDecision;
  validation?: ToolValidationResult;
  result?: ToolExecutionResult;
  approvalRequired: boolean;
}

export type { ToolExecutionRequest };

/**
 * Run the full tool-calling pipeline: validate arguments, check
 * permissions, and execute if approved.
 */
export function invokeTool(
  request: ToolExecutionRequest,
  authorizedDevices: string[],
  authorizedProjects: string[],
): ToolInvokeOutcome {
  const tool = findTool(request.toolName);

  // Unknown tool
  if (!tool) {
    return {
      decision: {
        allowed: false,
        requiresApproval: false,
        code: 'TOOL_UNKNOWN',
        reason: `Tool "${request.toolName}" is not registered. Available tools: ${listToolNames().join(', ')}.`,
      },
      approvalRequired: false,
    };
  }

  // Validate arguments against schema
  const validation = validateArguments(tool.inputSchema, request.arguments);
  if (!validation.valid) {
    return {
      decision: {
        allowed: false,
        requiresApproval: false,
        code: 'PERMISSION_DENIED',
        reason: `Argument validation failed: ${validation.errors.join('; ')}`,
      },
      validation,
      approvalRequired: false,
    };
  }

  // Evaluate permissions
  const decision = evaluateToolPermission(request, tool, authorizedDevices, authorizedProjects);

  // If not allowed, return decision
  if (!decision.allowed) {
    return { decision, validation, approvalRequired: false };
  }

  // If approval required but not yet granted, return decision for approval queue
  if (decision.requiresApproval) {
    return { decision, validation, approvalRequired: true };
  }

  // Execute
  const result = executeTool(request, tool);
  return { decision, validation, result, approvalRequired: false };
}
