import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';
import { filterFindings } from '../state/storeLogic';
import { evaluateIntrusiveScopePolicy } from '../state/engineeringLogic';
import type { FindingStatus, SecurityScopeRule, Severity } from '../state/types';

type SecTab = 'findings' | 'assessments' | 'scopes';

export function SecurityCentreView() {
  const {
    state,
    setFindingStatus,
    createFinding,
    createAssessment,
    addSecurityScope,
    toggleSecurityScope,
    removeSecurityScope,
  } = useWorkspace();

  const [tab, setTab] = useState<SecTab>('findings');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<FindingStatus | 'All'>('All');
  const [query, setQuery] = useState('');
  const [selectedFindingId, setSelectedFindingId] = useState<string>(state.findings[0]?.id ?? '');
  const [verificationNote, setVerificationNote] = useState('');

  // Create finding form
  const [showNewFinding, setShowNewFinding] = useState(false);
  const [fTitle, setFTitle] = useState('');
  const [fSeverity, setFSeverity] = useState<Severity>('High');
  const [fComponent, setFComponent] = useState('');
  const [fProjectId, setFProjectId] = useState(state.projects[0]?.id ?? '');
  const [fEvidence, setFEvidence] = useState('');
  const [fRemediation, setFRemediation] = useState('');

  // Assessment form
  const [aTitle, setATitle] = useState('');
  const [aProjectId, setAProjectId] = useState(state.projects[0]?.id ?? '');
  const [aTarget, setATarget] = useState('lab.phantom.companion.demo');
  const [aMode, setAMode] = useState<'Passive' | 'Active (Intrusive)'>('Passive');
  const [aSummary, setASummary] = useState('');

  // Scope rule form
  const [sPattern, setSPattern] = useState('');
  const [sKind, setSKind] = useState<SecurityScopeRule['kind']>('Package');
  const [sAuthorized, setSAuthorized] = useState(true);
  const [sIntrusive, setSIntrusive] = useState(false);
  const [sNotes, setSNotes] = useState('');

  const filteredFindings = useMemo(
    () => filterFindings(state.findings, severityFilter, statusFilter, query),
    [state.findings, severityFilter, statusFilter, query],
  );

  const selectedFinding = useMemo(
    () => state.findings.find((f) => f.id === selectedFindingId) ?? filteredFindings[0] ?? null,
    [selectedFindingId, state.findings, filteredFindings],
  );

  const liveScopeEval = useMemo(
    () =>
      evaluateIntrusiveScopePolicy(
        state.securityScopes,
        aTarget,
        aMode === 'Active (Intrusive)',
      ),
    [state.securityScopes, aTarget, aMode],
  );

  const counts = useMemo(() => {
    return {
      open: state.findings.filter((f) => f.status === 'Open').length,
      inProgress: state.findings.filter((f) => f.status === 'In Progress').length,
      remediated: state.findings.filter((f) => f.status === 'Remediated').length,
      verified: state.findings.filter((f) => f.status === 'Verified').length,
    };
  }, [state.findings]);

  const handleCreateFinding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim()) return;
    createFinding({
      title: fTitle,
      severity: fSeverity,
      component: fComponent,
      projectId: fProjectId,
      evidence: fEvidence,
      remediation: fRemediation,
      dataOrigin: 'operator-entered',
    });
    setFTitle('');
    setFComponent('');
    setFEvidence('');
    setFRemediation('');
    setShowNewFinding(false);
  };

  const handleCreateAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aTitle.trim() || !aTarget.trim()) return;
    const evaluation = evaluateIntrusiveScopePolicy(
      state.securityScopes,
      aTarget,
      aMode === 'Active (Intrusive)',
    );
    const isIntrusive = aMode === 'Active (Intrusive)';
    if (!evaluation.allowed) {
      createAssessment({
        title: aTitle.trim(),
        projectId: aProjectId,
        targetScope: aTarget.trim(),
        mode: aMode,
        status: 'Blocked',
        dataOrigin: 'operator-entered',
        summary: `${aSummary.trim() ? `${aSummary.trim()} — ` : ''}Blocked by policy: ${evaluation.reason}`,
      });
    } else if (isIntrusive && evaluation.requiresApproval) {
      createAssessment(
        {
          title: aTitle.trim(),
          projectId: aProjectId,
          targetScope: aTarget.trim(),
          mode: aMode,
          status: 'Pending Approval',
          dataOrigin: 'operator-entered',
          summary: `${aSummary.trim() ? `${aSummary.trim()} — ` : ''}${evaluation.reason}`,
        },
        true,
      );
    } else {
      createAssessment({
        title: aTitle.trim(),
        projectId: aProjectId,
        targetScope: aTarget.trim(),
        mode: aMode,
        status: 'Simulated',
        dataOrigin: 'simulated-demo',
        summary: `${aSummary.trim() ? `${aSummary.trim()} — ` : ''}Passive scope approved for simulated review.`,
      });
    }
    setATitle('');
    setASummary('');
  };

  const handleAddScope = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sPattern.trim()) return;
    addSecurityScope({
      targetPattern: sPattern.trim(),
      kind: sKind,
      authorized: sAuthorized,
      allowsIntrusive: sAuthorized ? sIntrusive : false,
      authorizedBy: state.settings.operatorName,
      notes: sNotes.trim() || 'Added in Security Centre scope policy.',
    });
    setSPattern('');
    setSNotes('');
    setSIntrusive(false);
  };

  const originLabel = (origin?: string) => {
    if (origin === 'operator-entered') return 'Operator entered';
    if (origin === 'actual-hash') return 'Actual hash';
    return 'Simulated demo';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Centre"
        subtitle="Assessment records, finding triage, evidence review, remediation verification, and enforced target scope policies with mandatory approval gates for intrusive operations."
        demoNotice="Seeded findings and assessments are simulated demo data. Intrusive assessments never auto-execute in browser preview and always enforce scope authorization plus operator approval."
        actions={
          <PrimaryButton
            onClick={() => {
              setTab('findings');
              setShowNewFinding((v) => !v);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Record Finding
          </PrimaryButton>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F2330] rounded-lg border border-[#1F2330] overflow-hidden">
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Open Findings</p>
          <p className="mt-1 text-xl font-semibold font-mono text-[#D9534F]">{counts.open}</p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">In Progress</p>
          <p className="mt-1 text-xl font-semibold font-mono text-[#D99B26]">{counts.inProgress}</p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Remediated</p>
          <p className="mt-1 text-xl font-semibold font-mono text-[#5A8BE0]">{counts.remediated}</p>
        </div>
        <div className="bg-[#12141C] px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Verified</p>
          <p className="mt-1 text-xl font-semibold font-mono text-[#2EB872]">{counts.verified}</p>
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex items-center gap-1 overflow-x-auto border-b border-[#1F2330] pb-px"
        role="tablist"
        aria-label="Security Centre sections"
      >
        {[
          { id: 'findings', label: 'Findings & Verification', icon: <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> },
          { id: 'assessments', label: 'Assessments & Gates', icon: <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" /> },
          { id: 'scopes', label: 'Authorized Scopes', icon: <Lock className="h-3.5 w-3.5" aria-hidden="true" /> },
        ].map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id as SecTab)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-[#7C6EF2] text-[#E8EAF2]'
                : 'border-transparent text-[#7F879E] hover:text-[#E8EAF2]'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'findings' && (
        <div className="space-y-5">
          {showNewFinding && (
            <Panel>
              <PanelHeader title="Record Security Finding" subtitle="Tagged as Operator entered to distinguish from simulated demo records." />
              <form onSubmit={handleCreateFinding} className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                <input
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  placeholder="Finding title *"
                  aria-label="Finding title"
                  className="sm:col-span-2 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                />
                <select
                  value={fSeverity}
                  onChange={(e) => setFSeverity(e.target.value as Severity)}
                  aria-label="Finding severity"
                  className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <input
                  value={fComponent}
                  onChange={(e) => setFComponent(e.target.value)}
                  placeholder="Affected component / file"
                  aria-label="Affected component"
                  className="sm:col-span-2 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
                />
                <select
                  value={fProjectId}
                  onChange={(e) => setFProjectId(e.target.value)}
                  aria-label="Linked project"
                  className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={fEvidence}
                  onChange={(e) => setFEvidence(e.target.value)}
                  placeholder="Evidence / observation"
                  aria-label="Finding evidence"
                  className="sm:col-span-2 lg:col-span-3 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                />
                <textarea
                  rows={2}
                  value={fRemediation}
                  onChange={(e) => setFRemediation(e.target.value)}
                  placeholder="Remediation steps"
                  aria-label="Finding remediation"
                  className="sm:col-span-2 lg:col-span-3 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                />
                <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2">
                  <PrimaryButton type="submit">Save Finding</PrimaryButton>
                  <SecondaryButton onClick={() => setShowNewFinding(false)}>Cancel</SecondaryButton>
                </div>
              </form>
            </Panel>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as Severity | 'All')}
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            >
              <option value="All">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FindingStatus | 'All')}
              className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
            >
              <option value="All">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Remediated">Remediated</option>
              <option value="Verified">Verified</option>
            </select>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search findings, components, evidence…"
              aria-label="Search security findings"
              className="flex-1 min-w-[200px] rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#636B82]"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_400px]">
            <Panel>
              <PanelHeader title={`Findings (${filteredFindings.length})`} />
              <div className="divide-y divide-[#1F2330]">
                {filteredFindings.length === 0 ? (
                  <p className="px-5 py-8 text-xs text-[#7F879E]">No findings match the current filters.</p>
                ) : (
                  filteredFindings.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedFindingId(item.id);
                        setVerificationNote(item.verificationNote ?? '');
                      }}
                      className={`w-full px-5 py-3.5 text-left transition-colors cursor-pointer ${
                        selectedFinding?.id === item.id ? 'bg-[#171A26]' : 'hover:bg-[#171A24]/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-[#7F879E]">{item.id}</span>
                          <StatusText
                            tone={
                              item.severity === 'Critical' || item.severity === 'High'
                                ? 'danger'
                                : item.severity === 'Medium'
                                  ? 'warning'
                                  : 'info'
                            }
                            label={item.severity}
                          />
                        </div>
                        <StatusText
                          tone={
                            item.status === 'Verified'
                              ? 'success'
                              : item.status === 'Remediated'
                                ? 'info'
                                : item.status === 'In Progress'
                                  ? 'warning'
                                  : 'muted'
                          }
                          label={item.status}
                        />
                      </div>
                      <p className="mt-1.5 text-xs font-medium text-[#E8EAF2]">{item.title}</p>
                      <p className="mt-1 font-mono text-[11px] text-[#636B82] truncate">{item.component}</p>
                    </button>
                  ))
                )}
              </div>
            </Panel>

            {selectedFinding && (
              <Panel>
                <PanelHeader
                  title={selectedFinding.id}
                  subtitle={`Origin: ${originLabel(selectedFinding.dataOrigin)}`}
                />
                <div className="space-y-4 p-5 text-xs">
                  <div>
                    <h3 className="text-sm font-semibold text-[#E8EAF2]">{selectedFinding.title}</h3>
                    <p className="mt-1 font-mono text-[11px] text-[#A297F9] break-all">{selectedFinding.component}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Evidence</p>
                    <p className="mt-1 text-[#D1D6E6] leading-relaxed">{selectedFinding.evidence}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#7F879E]">Remediation Guidance</p>
                    <p className="mt-1 text-[#D1D6E6] leading-relaxed">{selectedFinding.remediation}</p>
                  </div>
                  <div>
                    <label htmlFor="sec-verify-note" className="text-[11px] uppercase tracking-wider text-[#7F879E]">
                      Verification Note
                    </label>
                    <textarea
                      id="sec-verify-note"
                      rows={2}
                      value={verificationNote}
                      onChange={(e) => setVerificationNote(e.target.value)}
                      placeholder="Record re-test command, commit ref, or verification check…"
                      className="mt-1.5 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#1F2330]">
                    {(['Open', 'In Progress', 'Remediated', 'Verified'] as FindingStatus[]).map((st) => (
                      <SecondaryButton
                        key={st}
                        onClick={() => setFindingStatus(selectedFinding.id, st, verificationNote)}
                        className={selectedFinding.status === st ? 'border-[#7C6EF2] text-[#E8EAF2]' : ''}
                      >
                        {st === 'Verified' && <CheckCircle2 className="h-3.5 w-3.5 text-[#2EB872]" aria-hidden="true" />}
                        {st}
                      </SecondaryButton>
                    ))}
                  </div>
                  {selectedFinding.verifiedAt && (
                    <p className="text-[11px] text-[#2EB872] font-mono">
                      Verified at {formatShortTimestamp(selectedFinding.verifiedAt)}
                    </p>
                  )}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      {tab === 'assessments' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[400px_1fr]">
          <Panel>
            <PanelHeader
              title="New Assessment Request"
              subtitle="Enforces Authorized Scopes & mandatory operator approval gates."
            />
            <form onSubmit={handleCreateAssessment} className="space-y-3 p-5 text-xs">
              <div>
                <label htmlFor="asm-title" className="text-[#A4ABBF]">Assessment Title *</label>
                <input
                  id="asm-title"
                  value={aTitle}
                  onChange={(e) => setATitle(e.target.value)}
                  placeholder="e.g. TLS Pinning Active Check"
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                />
              </div>
              <div>
                <label htmlFor="asm-project" className="text-[#A4ABBF]">Project</label>
                <select
                  id="asm-project"
                  value={aProjectId}
                  onChange={(e) => setAProjectId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="asm-target" className="text-[#A4ABBF]">Target Scope *</label>
                <input
                  id="asm-target"
                  value={aTarget}
                  onChange={(e) => setATarget(e.target.value)}
                  placeholder="e.g. lab.phantom.companion.demo"
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
                />
              </div>
              <div>
                <label htmlFor="asm-mode" className="text-[#A4ABBF]">Operation Mode</label>
                <select
                  id="asm-mode"
                  value={aMode}
                  onChange={(e) => setAMode(e.target.value as 'Passive' | 'Active (Intrusive)')}
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                >
                  <option value="Passive">Passive (Static / read-only)</option>
                  <option value="Active (Intrusive)">Active (Intrusive — approval gated)</option>
                </select>
              </div>
              <div>
                <label htmlFor="asm-summary" className="text-[#A4ABBF]">Objective / Notes</label>
                <textarea
                  id="asm-summary"
                  rows={2}
                  value={aSummary}
                  onChange={(e) => setASummary(e.target.value)}
                  placeholder="Scope rationale and rollback notes"
                  className="mt-1 w-full rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
                />
              </div>

              {/* Live Policy Evaluation Preview */}
              <div
                className={`rounded-md border p-3 text-[11px] leading-relaxed ${
                  !liveScopeEval.allowed
                    ? 'border-[#D9534F]/50 bg-[#D9534F]/10 text-[#F2B8B5]'
                    : liveScopeEval.requiresApproval
                      ? 'border-[#D99B26]/50 bg-[#D99B26]/10 text-[#F2DCAB]'
                      : 'border-[#2EB872]/40 bg-[#2EB872]/10 text-[#A7E6C5]'
                }`}
              >
                <strong className="block mb-0.5">
                  {!liveScopeEval.allowed
                    ? 'Policy Gate: BLOCKED'
                    : liveScopeEval.requiresApproval
                      ? 'Policy Gate: APPROVAL REQUIRED'
                      : 'Policy Gate: ALLOWED (PASSIVE)'}
                </strong>
                {liveScopeEval.reason}
              </div>

              <PrimaryButton type="submit" className="w-full">
                {!liveScopeEval.allowed
                  ? 'Log Blocked Attempt'
                  : liveScopeEval.requiresApproval
                    ? 'Submit for Approval Gate'
                    : 'Create Passive Assessment'}
              </PrimaryButton>
            </form>
          </Panel>

          <Panel>
            <PanelHeader title="Assessment Records" subtitle="Clearly distinguishes simulated demo runs, blocked checks, and pending approvals." />
            <div className="divide-y divide-[#1F2330]">
              {state.securityAssessments.map((asm) => (
                <div key={asm.id} className="px-5 py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-[#7F879E]">{asm.id}</span>
                      <span className="text-xs font-semibold text-[#E8EAF2]">{asm.title}</span>
                    </div>
                    <StatusText
                      tone={
                        asm.status === 'Blocked'
                          ? 'danger'
                          : asm.status === 'Pending Approval'
                            ? 'warning'
                            : asm.status === 'Completed'
                              ? 'success'
                              : 'info'
                      }
                      label={asm.status}
                    />
                  </div>
                  <p className="font-mono text-[11px] text-[#A297F9] break-all">
                    {asm.targetScope} · {asm.mode} · {originLabel(asm.dataOrigin)}
                  </p>
                  <p className="text-xs text-[#7F879E] leading-relaxed">{asm.summary}</p>
                  <p className="text-[11px] font-mono text-[#636B82]">{formatShortTimestamp(asm.createdAt)}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'scopes' && (
        <div className="space-y-5">
          <Panel>
            <PanelHeader title="Add Scope Authorization Rule" subtitle="Intrusive mode is blocked unless explicitly allowed by an authorized rule." />
            <form onSubmit={handleAddScope} className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <input
                value={sPattern}
                onChange={(e) => setSPattern(e.target.value)}
                placeholder="Pattern (e.g. lab.phantom.*)"
                aria-label="Scope target pattern"
                className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs font-mono text-[#E8EAF2]"
              />
              <select
                value={sKind}
                onChange={(e) => setSKind(e.target.value as SecurityScopeRule['kind'])}
                aria-label="Scope kind"
                className="rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
              >
                <option value="Package">Package</option>
                <option value="Host">Host</option>
                <option value="Device">Device</option>
                <option value="FilePath">FilePath</option>
              </select>
              <input
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                placeholder="Authorization notes"
                aria-label="Scope notes"
                className="sm:col-span-2 rounded-md border border-[#2B3042] bg-[#0F1118] px-3 py-2 text-xs text-[#E8EAF2]"
              />
              <label className="flex items-center gap-2 text-[#A4ABBF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sAuthorized}
                  onChange={(e) => setSAuthorized(e.target.checked)}
                  className="accent-[#7C6EF2]"
                />
                Authorized target
              </label>
              <label className="flex items-center gap-2 text-[#A4ABBF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sIntrusive}
                  disabled={!sAuthorized}
                  onChange={(e) => setSIntrusive(e.target.checked)}
                  className="accent-[#D99B26]"
                />
                Allow intrusive (still approval-gated)
              </label>
              <div className="sm:col-span-2 flex justify-end">
                <PrimaryButton type="submit">Add Scope Rule</PrimaryButton>
              </div>
            </form>
          </Panel>

          <Panel>
            <PanelHeader title="Authorized Scopes Matrix" />
            <div className="divide-y divide-[#1F2330]">
              {state.securityScopes.map((rule) => (
                <div key={rule.id} className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 py-3.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {rule.authorized ? (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#2EB872] shrink-0" aria-hidden="true" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-[#D9534F] shrink-0" aria-hidden="true" />
                      )}
                      <span className="font-mono font-medium text-[#E8EAF2] break-all">{rule.targetPattern}</span>
                      <span className="text-[11px] text-[#7F879E]">{rule.kind}</span>
                    </div>
                    <p className="mt-1 text-[#7F879E]">{rule.notes}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <label className="flex items-center gap-1.5 text-[#A4ABBF] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.authorized}
                        onChange={() => toggleSecurityScope(rule.id, 'authorized')}
                        className="accent-[#2EB872]"
                      />
                      Authorized
                    </label>
                    <label className="flex items-center gap-1.5 text-[#A4ABBF] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.allowsIntrusive}
                        disabled={!rule.authorized}
                        onChange={() => toggleSecurityScope(rule.id, 'allowsIntrusive')}
                        className="accent-[#D99B26]"
                      />
                      Intrusive
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSecurityScope(rule.id)}
                      aria-label={`Remove scope rule ${rule.targetPattern}`}
                      className="text-[#7F879E] hover:text-[#D9534F] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
