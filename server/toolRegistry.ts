/**
 * Phantom Tool Registry — explicit, schema-validated tool definitions for
 * Nemotron tool-calling. No arbitrary shell execution. Every tool has a
 * strict JSON Schema for its arguments and a declared permission requirement.
 */

import type { JsonSchema } from './toolTypes.ts';

/**
 * Permission required to invoke a tool. Checked by the permission engine
 * before any execution.
 */
export type ToolPermission = 'adb:read' | 'adb:write' | 'adb:control' | 'adb:install' | 'device:screenshot' | 'device:logcat';

/**
 * Tool risk level. Determines whether operator approval is required.
 */
export type ToolRiskLevel = 'Low' | 'Medium' | 'High';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  requiredPermission: ToolPermission;
  riskLevel: ToolRiskLevel;
  requiresApproval: boolean;
  // The Rust Tauri command handler name (for native execution)
  handler: string;
}

/**
 * Strict JSON Schema definitions for every supported tool.
 *
 * Arguments must validate against this schema before execution. Additional
 * properties are forbidden to prevent model-generated injection.
 */

export const TOOL_REGISTRY: readonly ToolDefinition[] = [
  {
    name: 'adb_tap',
    description: 'Tap at screen coordinates on the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        x: { type: 'integer', minimum: 0, maximum: 720 },
        y: { type: 'integer', minimum: 0, maximum: 1280 },
      },
      required: ['serial', 'x', 'y'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_tap',
  },
  {
    name: 'adb_swipe',
    description: 'Swipe from one point to another on the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        x1: { type: 'integer', minimum: 0, maximum: 720 },
        y1: { type: 'integer', minimum: 0, maximum: 1280 },
        x2: { type: 'integer', minimum: 0, maximum: 720 },
        y2: { type: 'integer', minimum: 0, maximum: 1280 },
        duration_ms: { type: 'integer', minimum: 0, maximum: 5000 },
      },
      required: ['serial', 'x1', 'y1', 'x2', 'y2'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_swipe',
  },
  {
    name: 'adb_input_text',
    description: 'Input text to the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        text: { type: 'string', minLength: 1, maxLength: 1000 },
      },
      required: ['serial', 'text'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_input_text',
  },
  {
    name: 'adb_keyevent',
    description: 'Send a keyevent to the connected Android device (e.g., 3=HOME, 4=BACK).',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        keycode: { type: 'integer', minimum: 0, maximum: 300 },
      },
      required: ['serial', 'keycode'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_keyevent',
  },
  {
    name: 'adb_screenshot',
    description: 'Capture a screenshot from the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
      },
      required: ['serial'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'device:screenshot',
    riskLevel: 'Low',
    requiresApproval: false,
    handler: 'adb_screenshot',
  },
  {
    name: 'adb_logcat',
    description: 'Retrieve logcat output from the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        lines: { type: 'integer', minimum: 1, maximum: 200 },
        priority: { type: 'string', enum: ['V', 'D', 'I', 'W', 'E', 'F', 'S'] },
        package: { type: 'string', minLength: 1 },
      },
      required: ['serial'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'device:logcat',
    riskLevel: 'Low',
    requiresApproval: false,
    handler: 'adb_logcat',
  },
  {
    name: 'adb_list_packages',
    description: 'List installed packages on the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
      },
      required: ['serial'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:read',
    riskLevel: 'Low',
    requiresApproval: false,
    handler: 'adb_list_packages',
  },
  {
    name: 'get_device_properties',
    description: 'Read Android system properties from the connected device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        keys: {
          type: 'array',
          items: { type: 'string', minLength: 1 },
          maxItems: 20,
        },
      },
      required: ['serial', 'keys'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:read',
    riskLevel: 'Low',
    requiresApproval: false,
    handler: 'get_device_properties',
  },
  {
    name: 'adb_launch_app',
    description: 'Launch an application on the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        package: { type: 'string', minLength: 1 },
        activity: { type: 'string', minLength: 1 },
      },
      required: ['serial', 'package'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_launch_app',
  },
  {
    name: 'adb_stop_app',
    description: 'Force-stop an application on the connected Android device.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        package: { type: 'string', minLength: 1 },
      },
      required: ['serial', 'package'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:control',
    riskLevel: 'Medium',
    requiresApproval: true,
    handler: 'adb_stop_app',
  },
  {
    name: 'adb_install',
    description: 'Install an APK to the connected Android device. HIGH RISK — requires explicit operator approval.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string', minLength: 1 },
        apk_path: { type: 'string', minLength: 1 },
      },
      required: ['serial', 'apk_path'],
      additionalProperties: false,
    } as JsonSchema,
    requiredPermission: 'adb:install',
    riskLevel: 'High',
    requiresApproval: true,
    handler: 'adb_install',
  },
];

/**
 * Look up a tool definition by name. Returns undefined for unknown tools.
 */
export function findTool(name: string): ToolDefinition | undefined {
  return TOOL_REGISTRY.find((t) => t.name === name);
}

/**
 * List all tool names available to the model.
 */
export function listToolNames(): string[] {
  return TOOL_REGISTRY.map((t) => t.name);
}

/**
 * Convert tool definitions to the OpenAI/NVIDIA-compatible tool format
 * for inclusion in chat completion requests.
 */
export function toNvidiaTools(): Array<{
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: JsonSchema;
  };
}> {
  return TOOL_REGISTRY.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}
