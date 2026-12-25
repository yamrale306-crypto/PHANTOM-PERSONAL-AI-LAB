import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GitBranch,
  Link2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  StepForward,
  Trash2,
  Variable,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui';
import {
  addWorkflowEdgeUnique,
  buildWorkflowExecutionPlan,
  moveWorkflowNodePosition,
  removeWorkflowEdge,
} from '../state/engineeringLogic';
import type { WorkflowPlannedStep } from '../state/engineeringLogic';
import type {
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeKind,
} from '../state/types';
import type { AutomationStepDetail } from '../services/contracts';
import {
  automationCancel,
  automationExecute,
  automationGetExecution,
  automationListExecutions,
  isTauriAvailable,
} from '../services/nativeBridge';

const NODE_W = 168;
const NODE_H = 66;

const KIND_ACCENT: Record<WorkflowNodeKind, string> = {
  Trigger: '#5A8BE0',
  Agent: '#7C6EF2',
  Tool: '#3B9EA8',
  Condition: '#D99B26',
  Loop: '#A297F9',
  Gate: '#D9534F',
  Output: '#2EB872',
};

type RunState = 'idle' | 'running' | 'paused' | 'completed' | 'cancelled';

export function AutomationStudioView() {
  const { state, addNodeToWorkflow, updateWorkflow, logReport, notify } = useWorkspace();
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>(
    state.workflows[1]?.id ?? state.workflows[0]?.id ?? '',
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<'inspector' | 'edges' | 'variables'>('inspector');

  // Dragging state
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ nodeId: string; offsetX: number; offsetY: number } | null>(null);

  // Add node form
  const [showAddNode, setShowAddNode] = useState(false);
  const [newNodeLabel, setNewNodeLabel] = useState('');
  const [newNodeKind, setNewNodeKind] = useState<WorkflowNodeKind>('Tool');
  const [newNodeDetail, setNewNodeDetail] = useState('');
  const [connectFrom, setConnectFrom] = useState('');

  // Add edge form
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeBranch, setEdgeBranch] = useState<NonNullable<WorkflowEdge['branch']>>('always');

  // Variables form
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarVal, setNewVarVal] = useState('');

  // Dry-run execution engine
  const [runState, setRunState] = useState<RunState>('idle');
  const [plan, setPlan] = useState<WorkflowPlannedStep[]>([]);
  const [stepCursor, setStepCursor] = useState(0);
  const [execLogs, setExecLogs] = useState<
    Array<{ id: string; time: string; message: string; tone: 'info' | 'accent' | 'warning' | 'success' | 'danger' }>
  >([]);

  // Native execution engine (Tauri)
  const [nativeExecutionId, setNativeExecutionId] = useState<string | null>(null);
  const [nativeSteps, setNativeSteps] = useState<AutomationStepDetail[]>([]);

  const workflow = useMemo(
    () => state.workflows.find((w) => w.id === selectedWorkflowId) ?? state.workflows[0],
    [selectedWorkflowId, state.workflows],
  );

  const selectedNode: WorkflowNode | null = useMemo(
    () => workflow?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [selectedNodeId, workflow],
  );

  const activeNodeId =
    runState === 'running' || runState === 'paused' ? plan[stepCursor - 1]?.nodeId ?? null : null;

  // Reset run state when switching workflows
  useEffect(() => {
    setRunState('idle');
    setPlan([]);
    setStepCursor(0);
    setExecLogs([]);
    setSelectedNodeId(workflow?.nodes[0]?.id ?? null);
    setEdgeFrom(workflow?.nodes[0]?.id ?? '');
    setEdgeTo(workflow?.nodes[1]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkflowId]);

  const appendExecLog = (
    message: string,
    tone: 'info' | 'accent' | 'warning' | 'success' | 'danger' = 'info',
  ) => {
    setExecLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        time: new Date().toISOString().slice(11, 19),
        message,
        tone,
      },
      ...prev,
    ]);
  };

  const advanceStep = (activePlan: WorkflowPlannedStep[], nextIdx: number) => {
    if (nextIdx >= activePlan.length) {
      setRunState('completed');
      appendExecLog('Simulated dry-run completed all scheduled steps.', 'success');
      if (workflow) {
        logReport({
          module: 'Automation Studio',
          summary: `Completed simulated dry-run for "${workflow.name}" (${activePlan.length} steps)`,
          duration: `${(activePlan.length * 0.6).toFixed(1)}s`,
          status: 'Simulated',
          environment: 'Browser sandbox',
        });
      }
      return;
    }
    const step = activePlan[nextIdx];
    setStepCursor(nextIdx + 1);
    appendExecLog(
      `Step ${step.stepNumber}/${activePlan.length} [${step.kind}] ${step.nodeLabel}: ${step.detail}`,
      step.kind === 'Condition'
        ? 'warning'
        : step.kind === 'Gate'
          ? 'danger'
          : step.kind === 'Loop'
            ? 'accent'
            : 'info',
    );
  };

  // Auto-step interval while running
  useEffect(() => {
    if (runState !== 'running') return;
    const timer = window.setInterval(() => {
      setStepCursor((curr) => {
        if (curr >= plan.length) {
          setRunState('completed');
          appendExecLog('Simulated dry-run completed all scheduled steps.', 'success');
          if (workflow) {
            logReport({
              module: 'Automation Studio',
              summary: `Completed simulated dry-run for "${workflow.name}" (${plan.length} steps)`,
              duration: `${(plan.length * 0.6).toFixed(1)}s`,
              status: 'Simulated',
              environment: 'Browser sandbox',
            });
          }
          return curr;
        }
        const step = plan[curr];
        appendExecLog(
          `Step ${step.stepNumber}/${plan.length} [${step.kind}] ${step.nodeLabel}: ${step.detail}`,
          step.kind === 'Condition'
            ? 'warning'
            : step.kind === 'Gate'
              ? 'danger'
              : step.kind === 'Loop'
                ? 'accent'
                : 'info',
        );
        return curr + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runState, plan, workflow?.name]);

  if (!workflow) return null;

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: clientX, y: clientY };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const loc = pt.matrixTransform(ctm.inverse());
    return { x: loc.x, y: loc.y };
  };

  const handlePointerDownNode = (e: React.PointerEvent<SVGGElement>, node: WorkflowNode) => {
    e.stopPropagation();
    const loc = toSvgCoords(e.clientX, e.clientY);
    dragRef.current = { nodeId: node.id, offsetX: loc.x - node.x, offsetY: loc.y - node.y };
    setSelectedNodeId(node.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handlePointerMoveSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const { nodeId, offsetX, offsetY } = dragRef.current;
    const loc = toSvgCoords(e.clientX, e.clientY);
    updateWorkflow(workflow.id, (wf) =>
      moveWorkflowNodePosition(wf, nodeId, loc.x - offsetX, loc.y - offsetY),
    );
  };

  const handlePointerUpSvg = () => {
    dragRef.current = null;
  };

  const handleStartRun = async () => {
    if (isTauriAvailable()) {
      // Native execution via Tauri
      try {
        const result = await automationExecute({
          workflow_id: workflow.id,
          device_serial: undefined,
          project_id: state.projects[0]?.id ?? 'default',
          variables: workflow.variables,
          definition: workflow,
        });
        setNativeExecutionId(result.execution_id);
        setRunState('running');
        setPlan([]);
        setStepCursor(0);
        setExecLogs([]);
        setNativeSteps([]);
        appendExecLog(
          `Started native execution ${result.execution_id}.`,
          'accent',
        );
        // Poll for execution status
        void pollExecutionStatus(result.execution_id);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Native execution failed.';
        appendExecLog(msg, 'danger');
      }
    } else {
      // Simulated dry-run in browser preview
      const built = buildWorkflowExecutionPlan(workflow, workflow.variables ?? {});
      setPlan(built);
      setStepCursor(0);
      setExecLogs([]);
      setRunState('running');
      setNativeExecutionId(null);
      appendExecLog(
        `Started simulated dry-run (${built.length} scheduled steps). No native commands executed.`,
        'accent',
      );
    }
  };

  const pollExecutionStatus = async (executionId: string) => {
    const maxPolls = 60;
    let polls = 0;
    while (polls < maxPolls) {
      // Check if execution was cancelled
      const currentState = runState;
      if (currentState === 'cancelled') {
        try {
          await automationCancel({ execution_id: executionId });
        } catch {
          // Ignore cancel errors
        }
        return;
      }

      try {
        const result = await automationGetExecution({ execution_id: executionId });
        setNativeSteps(result.steps);
        const status = result.execution.status;
        if (status === 'completed' || status === 'failed' || status === 'cancelled') {
          setRunState(status === 'completed' ? 'completed' : status === 'failed' ? 'cancelled' : 'cancelled');
          appendExecLog(
            `Native execution ${status} after ${result.steps.length} steps.`,
            status === 'completed' ? 'success' : 'danger',
          );
          setNativeExecutionId(null);
          return;
        }
        // Still running, update steps
        const lastStep = result.steps[result.steps.length - 1];
        if (lastStep) {
          appendExecLog(
            `Step ${lastStep.step_index + 1} [${lastStep.node_kind}] ${lastStep.node_label}: ${lastStep.status}`,
            lastStep.status === 'completed' ? 'success' : lastStep.status === 'failed' ? 'danger' : 'info',
          );
        }
      } catch (err: unknown) {
        appendExecLog(`Execution poll error: ${err instanceof Error ? err.message : String(err)}`, 'danger');
        setRunState('cancelled');
        setNativeExecutionId(null);
        return;
      }

      polls += 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    appendExecLog('Execution polling timed out.', 'warning');
  };

  const handleNextStep = () => {
    if (runState === 'idle' || runState === 'completed' || runState === 'cancelled') {
      const built = buildWorkflowExecutionPlan(workflow, workflow.variables ?? {});
      setPlan(built);
      setStepCursor(0);
      setExecLogs([]);
      setRunState('paused');
      advanceStep(built, 0);
      return;
    }
    setRunState('paused');
    advanceStep(plan, stepCursor);
  };

  const handleCancel = async () => {
    if (nativeExecutionId) {
      // Cancel native execution
      try {
        await automationCancel({ execution_id: nativeExecutionId });
      } catch {
        // Ignore cancel errors
      }
      setRunState('cancelled');
      setNativeExecutionId(null);
      appendExecLog('Native execution cancelled by operator.', 'danger');
      logReport({
        module: 'Automation Studio',
        summary: `Cancelled native execution for "${workflow.name}".`,
        duration: '0.1s',
        status: 'Warning',
        environment: 'Tauri native',
      });
      return;
    }
    if (runState !== 'running' && runState !== 'paused') return;
    setRunState('cancelled');
    appendExecLog('Simulated dry-run cancelled by operator.', 'danger');
    logReport({
      module: 'Automation Studio',
      summary: `Cancelled simulated dry-run for "${workflow.name}" at step ${stepCursor}/${plan.length}`,
      duration: '0.1s',
      status: 'Warning',
      environment: 'Browser sandbox',
    });
  };

  const handleReset = () => {
    setRunState('idle');
    setPlan([]);
    setStepCursor(0);
    setExecLogs([]);
  };

  const handleAddNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeLabel.trim()) return;
    addNodeToWorkflow(workflow.id, newNodeLabel, newNodeKind, newNodeDetail, connectFrom || undefined);
    setNewNodeLabel('');
    setNewNodeDetail('');
    setShowAddNode(false);
  };

  const handleAddEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    updateWorkflow(workflow.id, (wf) =>
      addWorkflowEdgeUnique(wf, edgeFrom, edgeTo, edgeBranch),
    );
    notify(`Connected edge (${edgeBranch}).`, 'info');
  };

  const handleSaveVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const k = newVarKey.trim().replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (!k) return;
    updateWorkflow(workflow.id, (wf) => ({
      ...wf,
      variables: { ...(wf.variables ?? {}), [k]: newVarVal },
    }));
    setNewVarKey('');
    setNewVarVal('');
    notify(`Variable "${k}" updated.`, 'success');
  };

  const nodeMap = new Map(workflow.nodes.map((n) => [n.id, n]));
  const maxCanvasX = Math.max(1140, ...workflow.nodes.map((n) => n.x + NODE_W + 60));
  const maxCanvasY = Math.max(360, ...workflow.nodes.map((n) => n.y + NODE_H + 60));
  const varEntries = Object.entries(workflow.variables ?? {});

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automation Studio"
        subtitle="Interactive visual workflow editor with draggable nodes, conditional branches, bounded loops, runtime variables, and step-controlled dry-run execution logs."
        demoNotice="Workflow execution runs strictly in simulated dry-run mode inside the browser sandbox. Native tool steps require the Fedora-native Tauri 2 host."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select workflow"
              value={workflow.id}
              onChange={(e) => setSelectedWorkflowId(e.target.value)}
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              {state.workflows.map((wf) => (
                <option key={wf.id} value={wf.id}>
                  {wf.name}
                </option>
              ))}
            </select>
            <SecondaryButton onClick={() => setShowAddNode((v) => !v)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Node
            </SecondaryButton>
          </div>
        }
      />

      {/* Execution controls bar */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {(runState === 'idle' || runState === 'completed' || runState === 'cancelled') && (
              <PrimaryButton onClick={handleStartRun}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {isTauriAvailable() ? 'Run Workflow' : 'Run Dry-Run'}
              </PrimaryButton>
            )}
            {runState === 'running' && nativeExecutionId && (
              <SecondaryButton onClick={() => setRunState('paused')}>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </SecondaryButton>
            )}
            {runState === 'paused' && nativeExecutionId && (
              <PrimaryButton onClick={() => setRunState('running')}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </PrimaryButton>
            )}
            {runState === 'running' && !nativeExecutionId && (
              <SecondaryButton onClick={() => setRunState('paused')}>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </SecondaryButton>
            )}
            {runState === 'paused' && !nativeExecutionId && (
              <PrimaryButton onClick={() => setRunState('running')}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </PrimaryButton>
            )}
            {!nativeExecutionId && (
              <SecondaryButton onClick={handleNextStep} disabled={runState === 'running'}>
                <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
                Step
              </SecondaryButton>
            )}
            <SecondaryButton
              onClick={handleCancel}
              disabled={runState !== 'running' && runState !== 'paused'}
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </SecondaryButton>
            <SecondaryButton onClick={handleReset} disabled={runState === 'idle' && execLogs.length === 0 && nativeSteps.length === 0}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </SecondaryButton>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[#7F879E] font-mono">
              {workflow.nodes.length} nodes · {workflow.edges.length} edges · {varEntries.length} vars
            </span>
            <span className="text-[#7F879E] font-mono">
              {nativeExecutionId ? 'Native execution' : 'Simulated dry-run'}
            </span>
            <StatusText
              tone={
                runState === 'running'
                  ? 'accent'
                  : runState === 'paused'
                    ? 'warning'
                    : runState === 'completed'
                      ? 'success'
                      : runState === 'cancelled'
                        ? 'danger'
                        : 'muted'
              }
              label={
                runState === 'idle'
                  ? nativeExecutionId
                    ? 'Idle (Native)'
                    : 'Idle (Simulated)'
                  : runState === 'running'
                    ? nativeExecutionId
                      ? `Running native execution`
                      : `Running ${stepCursor}/${plan.length}`
                    : runState === 'paused'
                      ? nativeExecutionId
                        ? 'Paused (Native)'
                        : `Paused ${stepCursor}/${plan.length}`
                      : runState === 'completed'
                        ? nativeExecutionId
                          ? 'Completed (Native)'
                          : 'Completed (Simulated)'
                        : 'Cancelled'
              }
            />
          </div>
        </div>
      </Panel>

      {showAddNode && (
        <Panel>
          <PanelHeader title="Add Workflow Node" subtitle="Supports Trigger, Agent, Tool, Condition, Loop, Gate, and Output nodes." />
          <form onSubmit={handleAddNode} className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              value={newNodeLabel}
              onChange={(e) => setNewNodeLabel(e.target.value)}
              placeholder="Node label (required)"
              aria-label="New node label"
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            />
            <select
              value={newNodeKind}
              onChange={(e) => setNewNodeKind(e.target.value as WorkflowNodeKind)}
              aria-label="New node kind"
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            >
              {(['Trigger', 'Agent', 'Tool', 'Condition', 'Loop', 'Gate', 'Output'] as WorkflowNodeKind[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ),
              )}
            </select>
            <select
              value={connectFrom}
              onChange={(e) => setConnectFrom(e.target.value)}
              aria-label="Connect from node"
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            >
              <option value="">No auto-connection</option>
              {workflow.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  Connect from: {n.label}
                </option>
              ))}
            </select>
            <input
              value={newNodeDetail}
              onChange={(e) => setNewNodeDetail(e.target.value)}
              placeholder="Step detail / note"
              aria-label="New node detail"
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            />
            <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2">
              <PrimaryButton type="submit">Add to Graph</PrimaryButton>
              <SecondaryButton onClick={() => setShowAddNode(false)}>Cancel</SecondaryButton>
            </div>
          </form>
        </Panel>
      )}

      {/* Main Editor Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        {/* Draggable Canvas */}
        <Panel className="overflow-hidden">
          <PanelHeader
            title={workflow.name}
            subtitle="Drag any node to reposition. Click a node to inspect or configure conditions and loops."
          />
          <div className="overflow-x-auto bg-[#0C0E14] p-2">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${maxCanvasX} ${maxCanvasY}`}
              className="w-full min-w-[780px] h-[340px] select-none touch-none"
              onPointerMove={handlePointerMoveSvg}
              onPointerUp={handlePointerUpSvg}
              onPointerLeave={handlePointerUpSvg}
              role="img"
              aria-label={`Interactive graph for ${workflow.name}`}
            >
              <defs>
                <pattern id="wf-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#181C26" strokeWidth="1" />
                </pattern>
                <marker id="wf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#4A526B" />
                </marker>
              </defs>
              <rect width={maxCanvasX} height={maxCanvasY} fill="url(#wf-grid)" />

              {/* Edges */}
              {workflow.edges.map((edge) => {
                const from = nodeMap.get(edge.from);
                const to = nodeMap.get(edge.to);
                if (!from || !to) return null;
                const x1 = from.x + NODE_W;
                const y1 = from.y + NODE_H / 2;
                const x2 = to.x;
                const y2 = to.y + NODE_H / 2;
                const cx = (x1 + x2) / 2;
                const edgeColor =
                  edge.branch === 'true'
                    ? '#2EB872'
                    : edge.branch === 'false'
                      ? '#D99B26'
                      : edge.branch === 'loop-body'
                        ? '#A297F9'
                        : '#3A4158';
                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={edgeColor}
                      strokeWidth="1.75"
                      strokeDasharray={edge.branch === 'loop-body' ? '5 4' : undefined}
                      markerEnd="url(#wf-arrow)"
                    />
                    {edge.label && (
                      <g transform={`translate(${cx}, ${(y1 + y2) / 2 - 12})`}>
                        <rect
                          x={-(edge.label.length * 3.4 + 6)}
                          y="-9"
                          width={edge.label.length * 6.8 + 12}
                          height="14"
                          rx="3"
                          fill="#0C0E14"
                          stroke="#1F2330"
                          strokeWidth="0.75"
                        />
                        <text
                          x="0"
                          y="1"
                          textAnchor="middle"
                          fill={edgeColor}
                          fontSize="10"
                          fontFamily="ui-monospace, monospace"
                        >
                          {edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {workflow.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const isActive = node.id === activeNodeId;
                const accent = KIND_ACCENT[node.kind];
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onPointerDown={(e) => handlePointerDownNode(e, node)}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx="8"
                      fill={isActive ? '#1D1B38' : '#141720'}
                      stroke={isActive ? '#A297F9' : isSelected ? '#7C6EF2' : '#262B3B'}
                      strokeWidth={isActive || isSelected ? 2 : 1.25}
                    />
                    <rect width="4" height={NODE_H - 16} x="0" y="8" rx="2" fill={accent} />
                    <text x="14" y="20" fill={accent} fontSize="10" fontWeight="600" fontFamily="ui-monospace, monospace">
                      {node.kind.toUpperCase()}
                    </text>
                    <text x="14" y="38" fill="#E8EAF2" fontSize="12" fontWeight="600">
                      {node.label.length > 20 ? `${node.label.slice(0, 19)}…` : node.label}
                    </text>
                    <text x="14" y="54" fill="#7F879E" fontSize="10" fontFamily="ui-monospace, monospace">
                      {node.kind === 'Condition'
                        ? (node.conditionExpr || 'no expr').slice(0, 22)
                        : node.kind === 'Loop'
                          ? `repeat ×${node.loopCount ?? 2}`
                          : node.id}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </Panel>

        {/* Right Side Panel */}
        <Panel className="flex flex-col">
          <div className="flex items-center border-b border-[#1F2330]">
            {[
              { id: 'inspector', label: 'Node', icon: <GitBranch className="h-3.5 w-3.5" aria-hidden="true" /> },
              { id: 'edges', label: 'Edges', icon: <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> },
              { id: 'variables', label: 'Variables', icon: <Variable className="h-3.5 w-3.5" aria-hidden="true" /> },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSideTab(item.id as 'inspector' | 'edges' | 'variables')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 border-b-2 py-3 text-xs font-medium transition-colors cursor-pointer ${
                  sideTab === item.id
                    ? 'border-[#7C6EF2] text-[#E8EAF2]'
                    : 'border-transparent text-[#7F879E] hover:text-[#E8EAF2]'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>

          <div className="p-4 text-xs space-y-4 flex-1">
            {sideTab === 'inspector' && (
              selectedNode ? (
                <>
                  <div>
                    <label htmlFor="wf-node-label" className="text-[#A4ABBF]">Label</label>
                    <input
                      id="wf-node-label"
                      value={selectedNode.label}
                      onChange={(e) =>
                        updateWorkflow(workflow.id, (wf) => ({
                          ...wf,
                          nodes: wf.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, label: e.target.value } : n,
                          ),
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                    />
                  </div>
                  <div>
                    <label htmlFor="wf-node-detail" className="text-[#A4ABBF]">Detail</label>
                    <textarea
                      id="wf-node-detail"
                      rows={2}
                      value={selectedNode.detail}
                      onChange={(e) =>
                        updateWorkflow(workflow.id, (wf) => ({
                          ...wf,
                          nodes: wf.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, detail: e.target.value } : n,
                          ),
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                    />
                  </div>
                  {selectedNode.kind === 'Condition' && (
                    <div>
                      <label htmlFor="wf-cond-expr" className="text-[#D99B26]">Condition Expression</label>
                      <input
                        id="wf-cond-expr"
                        value={selectedNode.conditionExpr ?? ''}
                        onChange={(e) =>
                          updateWorkflow(workflow.id, (wf) => ({
                            ...wf,
                            nodes: wf.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, conditionExpr: e.target.value } : n,
                            ),
                          }))
                        }
                        placeholder="e.g. risk_level == High"
                        className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
                      />
                      <p className="mt-1 text-[11px] text-[#7F879E]">
                        Supports <span className="font-mono">==</span>, <span className="font-mono">!=</span>, <span className="font-mono">&gt;</span>, <span className="font-mono">&lt;</span>, <span className="font-mono">contains</span>.
                      </p>
                    </div>
                  )}
                  {selectedNode.kind === 'Loop' && (
                    <div>
                      <label htmlFor="wf-loop-count" className="text-[#A297F9]">Iterations (1–10 cap)</label>
                      <input
                        id="wf-loop-count"
                        type="number"
                        min={1}
                        max={10}
                        value={selectedNode.loopCount ?? 2}
                        onChange={(e) =>
                          updateWorkflow(workflow.id, (wf) => ({
                            ...wf,
                            nodes: wf.nodes.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, loopCount: Math.max(1, Math.min(10, Number(e.target.value) || 1)) }
                                : n,
                            ),
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
                      />
                    </div>
                  )}
                  <div className="pt-2 border-t border-[#1F2330] flex items-center justify-between">
                    <span className="font-mono text-[11px] text-[#636B82]">
                      ({selectedNode.x}, {selectedNode.y})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateWorkflow(workflow.id, (wf) => ({
                          ...wf,
                          nodes: wf.nodes.filter((n) => n.id !== selectedNode.id),
                          edges: wf.edges.filter(
                            (e) => e.from !== selectedNode.id && e.to !== selectedNode.id,
                          ),
                        }));
                        setSelectedNodeId(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-[#D9534F] hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove Node
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-[#7F879E] py-6">Select a node on the canvas to inspect and edit its settings.</p>
              )
            )}

            {sideTab === 'edges' && (
              <>
                <form onSubmit={handleAddEdge} className="space-y-2.5 pb-4 border-b border-[#1F2330]">
                  <select
                    aria-label="Edge source node"
                    value={edgeFrom}
                    onChange={(e) => setEdgeFrom(e.target.value)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-2 text-xs text-[#E8EAF2]"
                  >
                    {workflow.nodes.map((n) => (
                      <option key={n.id} value={n.id}>From: {n.label}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Edge target node"
                    value={edgeTo}
                    onChange={(e) => setEdgeTo(e.target.value)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-2 text-xs text-[#E8EAF2]"
                  >
                    {workflow.nodes.map((n) => (
                      <option key={n.id} value={n.id}>To: {n.label}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Edge branch condition"
                    value={edgeBranch}
                    onChange={(e) => setEdgeBranch(e.target.value as NonNullable<WorkflowEdge['branch']>)}
                    className="w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-2 text-xs text-[#E8EAF2]"
                  >
                    <option value="always">always</option>
                    <option value="true">true (Condition branch)</option>
                    <option value="false">false (Condition branch)</option>
                    <option value="loop-body">loop-body (Loop iteration)</option>
                  </select>
                  <PrimaryButton type="submit" className="w-full">Add Connection</PrimaryButton>
                </form>

                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {workflow.edges.map((edge) => (
                    <div
                      key={edge.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-[#1F2330] bg-[#0F1118] px-2.5 py-2"
                    >
                      <span className="truncate font-mono text-[11px] text-[#A4ABBF]">
                        {nodeMap.get(edge.from)?.label ?? edge.from} → {nodeMap.get(edge.to)?.label ?? edge.to}
                        {edge.branch && edge.branch !== 'always' ? ` [${edge.branch}]` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateWorkflow(workflow.id, (wf) => removeWorkflowEdge(wf, edge.id))
                        }
                        aria-label="Delete connection"
                        className="text-[#7F879E] hover:text-[#D9534F] cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {sideTab === 'variables' && (
              <>
                <form onSubmit={handleSaveVariable} className="space-y-2 pb-4 border-b border-[#1F2330]">
                  <input
                    value={newVarKey}
                    onChange={(e) => setNewVarKey(e.target.value)}
                    placeholder="Variable key (e.g. risk_level)"
                    aria-label="Workflow variable key"
                    className="w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-2 text-xs font-mono text-[#E8EAF2]"
                  />
                  <input
                    value={newVarVal}
                    onChange={(e) => setNewVarVal(e.target.value)}
                    placeholder="Value (e.g. High or Low)"
                    aria-label="Workflow variable value"
                    className="w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-2.5 py-2 text-xs font-mono text-[#E8EAF2]"
                  />
                  <PrimaryButton type="submit" className="w-full">Set Variable</PrimaryButton>
                </form>
                <div className="space-y-2">
                  {varEntries.length === 0 ? (
                    <p className="text-[#7F879E]">No workflow variables defined.</p>
                  ) : (
                    varEntries.map(([k, v]) => (
                      <div key={k} className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#A297F9] w-28 truncate">{k}</span>
                        <input
                          aria-label={`Value for ${k}`}
                          value={v}
                          onChange={(e) =>
                            updateWorkflow(workflow.id, (wf) => ({
                              ...wf,
                              variables: { ...(wf.variables ?? {}), [k]: e.target.value },
                            }))
                          }
                          className="flex-1 rounded-md border border-[#2B3042] bg-[#0F1118] px-2 py-1 text-[11px] font-mono text-[#E8EAF2]"
                        />
                        <button
                          type="button"
                          aria-label={`Delete variable ${k}`}
                          onClick={() =>
                            updateWorkflow(workflow.id, (wf) => {
                              const next = { ...(wf.variables ?? {}) };
                              delete next[k];
                              return { ...wf, variables: next };
                            })
                          }
                          className="text-[#7F879E] hover:text-[#D9534F] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>

      {/* Live Execution Logs */}
      <Panel>
        <PanelHeader
          title={
            nativeExecutionId ? 'Native Execution Steps' : 'Execution Logs (Simulated Dry-Run)'
          }
          subtitle={
            nativeExecutionId
              ? 'Step-level results from native workflow execution.'
              : 'Tracks evaluated Condition branches, bounded Loop iterations, Pause/Resume, and Cancel events.'
          }
        />
        <div className="divide-y divide-[#1F2330] font-mono text-[11px] bg-[#0D0F16] max-h-60 overflow-y-auto">
          {nativeExecutionId && nativeSteps.length === 0 && (
            <p className="px-5 py-6 text-xs font-sans text-[#7F879E]">
              Execution is running. Steps will appear here as they complete.
            </p>
          )}
          {nativeExecutionId && nativeSteps.length > 0 && (
            <>
              {nativeSteps.map((step) => (
                <div key={step.step_id} className="flex items-start gap-3 px-5 py-2">
                  <span className="text-[#636B82] shrink-0">{step.started_at.slice(11, 19)}</span>
                  <span
                    className={
                      step.status === 'completed'
                        ? 'text-[#2EB872]'
                        : step.status === 'failed'
                          ? 'text-[#D9534F]'
                          : step.status === 'running'
                            ? 'text-[#A297F9]'
                            : 'text-[#D1D6E6]'
                    }
                  >
                    Step {step.step_index + 1} [{step.node_kind}] {step.node_label}: {step.status}
                  </span>
                  {step.tool_error && (
                    <span className="ml-2 text-[#D9534F]">({step.tool_error})</span>
                  )}
                </div>
              ))}
            </>
          )}
          {!nativeExecutionId && execLogs.length === 0 && (
            <p className="px-5 py-6 text-xs font-sans text-[#7F879E]">
              Click <strong className="text-[#E8EAF2]">Run Workflow</strong> to execute the
              workflow graph with native tool commands.
            </p>
          )}
          {!nativeExecutionId && execLogs.length > 0 && (
            <>
              {execLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 px-5 py-2">
                  <span className="text-[#636B82] shrink-0">{log.time}</span>
                  <span
                    className={
                        log.tone === 'success'
                          ? 'text-[#2EB872]'
                          : log.tone === 'danger'
                            ? 'text-[#D9534F]'
                            : log.tone === 'warning'
                              ? 'text-[#D99B26]'
                              : log.tone === 'accent'
                                ? 'text-[#A297F9]'
                                : 'text-[#D1D6E6]'
                    }
                  >
                    {log.message}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}
