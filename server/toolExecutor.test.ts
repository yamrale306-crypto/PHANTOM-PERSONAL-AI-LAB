import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findTool,
  listToolNames,
  TOOL_REGISTRY,
} from './toolRegistry.ts';
import {
  evaluateToolPermission,
  invokeTool,
  type ToolExecutionRequest,
} from './toolExecutor.ts';
import type { ToolDefinition } from './toolRegistry.ts';

/* ------------------------------------------------------------------ */
/* Tool registry tests                                                */
/* ------------------------------------------------------------------ */

test('tool registry contains expected tools', () => {
  const names = listToolNames();
  assert.ok(names.includes('adb_tap'));
  assert.ok(names.includes('adb_screenshot'));
  assert.ok(names.includes('adb_logcat'));
  assert.ok(names.includes('adb_install'));
  assert.ok(names.includes('get_device_properties'));
  assert.ok(names.length >= 10);
});

test('findTool returns undefined for unknown tool', () => {
  assert.equal(findTool('nonexistent_tool'), undefined);
});

test('findTool returns correct definition for known tool', () => {
  const tool = findTool('adb_tap');
  assert.ok(tool);
  assert.equal(tool?.name, 'adb_tap');
  assert.equal(tool?.requiredPermission, 'adb:control');
  assert.equal(tool?.riskLevel, 'Medium');
  assert.equal(tool?.requiresApproval, true);
});

test('all tools have required fields', () => {
  for (const tool of TOOL_REGISTRY) {
    assert.ok(tool.name, 'tool must have a name');
    assert.ok(tool.description, 'tool must have a description');
    assert.ok(tool.inputSchema, 'tool must have an inputSchema');
    assert.ok(tool.requiredPermission, 'tool must have a requiredPermission');
    assert.ok(['Low', 'Medium', 'High'].includes(tool.riskLevel), 'tool must have a valid risk level');
    assert.ok(typeof tool.requiresApproval === 'boolean', 'tool must have requiresApproval boolean');
    assert.ok(tool.handler, 'tool must have a handler');
  }
});

test('adb_tap schema validates correct arguments', () => {
  const tool = findTool('adb_tap')!;
  const schema = tool.inputSchema;
  assert.equal(schema.type, 'object');
  const required = schema.required as string[] | undefined;
  assert.ok(required?.includes('serial'));
  assert.ok(required?.includes('x'));
  assert.ok(required?.includes('y'));
});

test('adb_install is high risk and requires approval', () => {
  const tool = findTool('adb_install');
  assert.ok(tool);
  assert.equal(tool?.riskLevel, 'High');
  assert.equal(tool?.requiresApproval, true);
  assert.equal(tool?.requiredPermission, 'adb:install');
});

/* ------------------------------------------------------------------ */
/* Permission evaluation tests                                        */
/* ------------------------------------------------------------------ */

const makeRequest = (overrides: Partial<ToolExecutionRequest> = {}): ToolExecutionRequest => ({
  toolName: 'adb_screenshot',
  arguments: { serial: '65c69a03' },
  projectId: 'proj-test',
  operatorId: 'op-1',
  ...overrides,
});

const authorizedDevices = ['65c69a03'];
const authorizedProjects = ['proj-test'];

test('evaluateToolPermission allows authorized project and device', () => {
  const tool = findTool('adb_screenshot')!;
  const req = makeRequest({ deviceSerial: '65c69a03', projectId: 'proj-test' });
  const decision = evaluateToolPermission(req, tool, authorizedDevices, authorizedProjects);
  assert.equal(decision.allowed, true);
  assert.equal(decision.requiresApproval, false);
  assert.equal(decision.code, 'ALLOWED');
});

test('evaluateToolPermission denies unauthorized project', () => {
  const tool = findTool('adb_screenshot')!;
  const req = makeRequest({ projectId: 'proj-other' });
  const decision = evaluateToolPermission(req, tool, authorizedDevices, authorizedProjects);
  assert.equal(decision.allowed, false);
  assert.equal(decision.code, 'PERMISSION_DENIED');
});

test('evaluateToolPermission denies unauthorized device', () => {
  const tool = findTool('adb_screenshot')!;
  const req = makeRequest({ deviceSerial: 'unauthorized-serial', projectId: 'proj-test' });
  const decision = evaluateToolPermission(req, tool, authorizedDevices, authorizedProjects);
  assert.equal(decision.allowed, false);
  assert.equal(decision.code, 'PERMISSION_DENIED');
});

test('evaluateToolPermission requires approval for high-risk tool', () => {
  const tool = findTool('adb_install')!;
  const req = makeRequest({
    toolName: 'adb_install',
    arguments: { serial: '65c69a03', apk_path: '/tmp/test.apk' },
    projectId: 'proj-test',
    deviceSerial: '65c69a03',
  });
  const decision = evaluateToolPermission(req, tool, authorizedDevices, authorizedProjects);
  assert.equal(decision.allowed, true);
  assert.equal(decision.requiresApproval, true);
  assert.equal(decision.code, 'APPROVAL_REQUIRED');
});

/* ------------------------------------------------------------------ */
/* invokeTool pipeline tests                                          */
/* ------------------------------------------------------------------ */

test('invokeTool rejects unknown tool', () => {
  const req: ToolExecutionRequest = {
    toolName: 'nonexistent_tool',
    arguments: {},
    projectId: 'proj-test',
    operatorId: 'op-1',
  };
  const outcome = invokeTool(req, authorizedDevices, authorizedProjects);
  assert.equal(outcome.decision.allowed, false);
  assert.equal(outcome.decision.code, 'TOOL_UNKNOWN');
  assert.equal(outcome.approvalRequired, false);
});

test('invokeTool rejects invalid arguments', () => {
  const req: ToolExecutionRequest = {
    toolName: 'adb_tap',
    arguments: { serial: '', x: -1, y: -1 },
    projectId: 'proj-test',
    operatorId: 'op-1',
  };
  const outcome = invokeTool(req, authorizedDevices, authorizedProjects);
  assert.equal(outcome.decision.allowed, false);
  assert.ok(outcome.validation);
  assert.equal(outcome.validation!.valid, false);
  assert.ok(outcome.validation!.errors.length > 0);
});

test('invokeTool rejects unauthorized project', () => {
  const req: ToolExecutionRequest = {
    toolName: 'adb_screenshot',
    arguments: { serial: '65c69a03' },
    projectId: 'proj-unauthorized',
    operatorId: 'op-1',
  };
  const outcome = invokeTool(req, authorizedDevices, authorizedProjects);
  assert.equal(outcome.decision.allowed, false);
  assert.equal(outcome.decision.code, 'PERMISSION_DENIED');
});

test('invokeTool requires approval for high-risk tool', () => {
  const req: ToolExecutionRequest = {
    toolName: 'adb_install',
    arguments: { serial: '65c69a03', apk_path: '/tmp/test.apk' },
    projectId: 'proj-test',
    deviceSerial: '65c69a03',
    operatorId: 'op-1',
  };
  const outcome = invokeTool(req, authorizedDevices, authorizedProjects);
  assert.equal(outcome.approvalRequired, true);
  assert.equal(outcome.decision.code, 'APPROVAL_REQUIRED');
  assert.equal(outcome.result, undefined);
});

test('listToolNames returns at least the expected tools', () => {
  const names = listToolNames();
  const expected = ['adb_tap', 'adb_swipe', 'adb_input_text', 'adb_keyevent', 'adb_screenshot', 'adb_logcat', 'adb_list_packages', 'get_device_properties', 'adb_launch_app', 'adb_stop_app', 'adb_install'];
  for (const name of expected) {
    assert.ok(names.includes(name), `Expected tool ${name} in registry`);
  }
});
