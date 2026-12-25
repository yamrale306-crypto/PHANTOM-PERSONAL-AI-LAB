import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWorkflowEdgeUnique,
  buildWorkflowExecutionPlan,
  compareApkArtifacts,
  evaluateConditionExpression,
  evaluateIntrusiveScopePolicy,
  filterDeviceLogs,
  moveWorkflowNodePosition,
  removeWorkflowEdge,
  validateDeviceInput,
} from './engineeringLogic.ts';
import {
  DEMO_APK_ARTIFACTS,
  DEMO_DEVICE_LOGS,
  DEMO_SECURITY_SCOPES,
} from './engineeringSeed.ts';
import { createInitialWorkspaceState } from './seedData.ts';
import { addSecurityFinding, updateFindingStatus } from './storeLogic.ts';

test('compareApkArtifacts detects removed permissions, restricted activities, and manifest flag changes', () => {
  const debugApk = DEMO_APK_ARTIFACTS[0];
  const releaseApk = DEMO_APK_ARTIFACTS[1];
  const diff = compareApkArtifacts(debugApk, releaseApk);

  assert.equal(diff.versionChanged, true);
  assert.ok(diff.removedPermissions.includes('android.permission.READ_LOGS'));
  assert.ok(diff.restrictedActivities.includes('.debug.InspectorActivity'));
  assert.ok(diff.flagChanges.some((f) => f.flag === 'android:debuggable' && f.base === true && f.target === false));
});

test('evaluateConditionExpression handles equality, inequality, numeric comparisons, contains, and truthy checks', () => {
  const vars = { risk_level: 'High', score: '8', pkg: 'lab.phantom.demo', enabled: 'true' };
  assert.equal(evaluateConditionExpression('risk_level == High', vars).result, true);
  assert.equal(evaluateConditionExpression('risk_level == Low', vars).result, false);
  assert.equal(evaluateConditionExpression('risk_level != Low', vars).result, true);
  assert.equal(evaluateConditionExpression('score > 5', vars).result, true);
  assert.equal(evaluateConditionExpression('score < 5', vars).result, false);
  assert.equal(evaluateConditionExpression('pkg contains phantom', vars).result, true);
  assert.equal(evaluateConditionExpression('enabled', vars).result, true);
  assert.equal(evaluateConditionExpression('missing_var', vars).result, false);
});

test('buildWorkflowExecutionPlan branches on Condition and expands bounded Loop iterations', () => {
  const state = createInitialWorkspaceState();
  const wf = state.workflows.find((w) => w.id === 'wf-conditional-audit');
  assert.ok(wf);

  const highPlan = buildWorkflowExecutionPlan(wf, { risk_level: 'High' });
  assert.ok(highPlan.some((s) => s.nodeId === 'c-gate'));
  assert.ok(!highPlan.some((s) => s.nodeId === 'c-pass'));
  assert.equal(highPlan.filter((s) => s.nodeId === 'c-inspect').length, 2);

  const lowPlan = buildWorkflowExecutionPlan(wf, { risk_level: 'Low' });
  assert.ok(lowPlan.some((s) => s.nodeId === 'c-pass'));
  assert.ok(!lowPlan.some((s) => s.nodeId === 'c-gate'));
  assert.equal(lowPlan.filter((s) => s.nodeId === 'c-inspect').length, 0);
});

test('moveWorkflowNodePosition clamps coordinates and edge helpers stay unique', () => {
  const state = createInitialWorkspaceState();
  const wf = state.workflows[0];

  const moved = moveWorkflowNodePosition(wf, wf.nodes[0].id, -50, 9999);
  assert.equal(moved.nodes[0].x, 16);
  assert.equal(moved.nodes[0].y, 540);

  const withEdge = addWorkflowEdgeUnique(wf, wf.nodes[0].id, wf.nodes[3].id, 'true');
  assert.equal(withEdge.edges.length, wf.edges.length + 1);
  const dup = addWorkflowEdgeUnique(withEdge, wf.nodes[0].id, wf.nodes[3].id, 'true');
  assert.equal(dup.edges.length, withEdge.edges.length);

  const addedId = withEdge.edges[withEdge.edges.length - 1].id;
  const removed = removeWorkflowEdge(withEdge, addedId);
  assert.equal(removed.edges.length, wf.edges.length);
});

test('evaluateIntrusiveScopePolicy blocks unauthorized/passive-only targets and gates intrusive authorized ones', () => {
  const unknown = evaluateIntrusiveScopePolicy(DEMO_SECURITY_SCOPES, 'unknown.example.com', false);
  assert.equal(unknown.allowed, false);

  const blocked = evaluateIntrusiveScopePolicy(DEMO_SECURITY_SCOPES, 'prod.example.org', false);
  assert.equal(blocked.allowed, false);

  const passiveOk = evaluateIntrusiveScopePolicy(DEMO_SECURITY_SCOPES, 'lab.phantom.companion.demo', false);
  assert.equal(passiveOk.allowed, true);
  assert.equal(passiveOk.requiresApproval, false);

  const intrusiveGated = evaluateIntrusiveScopePolicy(DEMO_SECURITY_SCOPES, 'lab.phantom.companion.demo', true);
  assert.equal(intrusiveGated.allowed, true);
  assert.equal(intrusiveGated.requiresApproval, true);

  const passiveOnlyIntrusive = evaluateIntrusiveScopePolicy(
    [
      {
        id: 's1',
        targetPattern: 'readonly.demo',
        kind: 'Host',
        authorized: true,
        allowsIntrusive: false,
        authorizedBy: 'Operator',
        notes: 'Passive only',
      },
    ],
    'readonly.demo',
    true,
  );
  assert.equal(passiveOnlyIntrusive.allowed, false);
});

test('filterDeviceLogs and validateDeviceInput behave cleanly', () => {
  const all = filterDeviceLogs(DEMO_DEVICE_LOGS, 'All', 'All', '');
  assert.equal(all.length, DEMO_DEVICE_LOGS.length);
  const warnings = filterDeviceLogs(DEMO_DEVICE_LOGS, 'All', 'W', '');
  assert.ok(warnings.every((l) => l.level === 'W'));

  assert.equal(validateDeviceInput({ label: '', model: 'CPH', endpoint: '123' }).valid, false);
  assert.equal(validateDeviceInput({ label: 'OPPO', model: 'CPH', endpoint: '1234' }).valid, true);
});

test('addSecurityFinding and updateFindingStatus preserve operator origin and verification note', () => {
  const initial = createInitialWorkspaceState();
  const next = addSecurityFinding(
    initial,
    {
      title: 'Missing certificate pin backup hash',
      severity: 'Medium',
      component: 'SessionClient.java',
      projectId: 'proj-oppo-companion',
      evidence: 'Single SPKI hash configured.',
      remediation: 'Add backup pin for key rotation.',
      dataOrigin: 'operator-entered',
    },
    '2026-12-25T10:00:00Z',
  );
  assert.equal(next.findings.length, initial.findings.length + 1);
  assert.equal(next.findings[0].dataOrigin, 'operator-entered');

  const verified = updateFindingStatus(
    next,
    next.findings[0].id,
    'Verified',
    '2026-12-25T10:30:00Z',
    'Verified backup pin added in unit test.',
  );
  assert.equal(verified.findings[0].status, 'Verified');
  assert.equal(verified.findings[0].verificationNote, 'Verified backup pin added in unit test.');
});
