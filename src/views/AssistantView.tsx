import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import { browserPhantomRuntime, hasRuntimeApiToken, setRuntimeApiToken } from '../services/runtime';
import {
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';

const CLOUD_MODELS = [
  { id: 'gemini-helium', label: 'Gemini Helium (Default)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Technical)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Fast)' },
];

const STARTER_PROMPTS = [
  'Review the exported InspectorActivity risk in the demo APK manifest.',
  'Outline a minimal Tauri 2 IPC trait design for ADB and scrcpy on Fedora.',
  'List preflight checks before pairing an OPPO Android device over USB.',
];

export function AssistantView() {
  const {
    state,
    cloudStatus,
    cloudStatusLoading,
    refreshCloudStatus,
    appendChatMessage,
    clearChat,
    logReport,
  } = useWorkspace();

  const [selectedModel, setSelectedModel] = useState(state.settings.defaultModel || 'gemini-helium');
  const [selectedAgentId, setSelectedAgentId] = useState(state.agents[0]?.id ?? 'agent-architect');
  const [selectedProjectId, setSelectedProjectId] = useState(state.projects[0]?.id ?? 'none');
  const [prompt, setPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sessionToken, setSessionToken] = useState('');
  const [tokenSaved, setTokenSaved] = useState(() => hasRuntimeApiToken());
  const endRef = useRef<HTMLDivElement | null>(null);

  const selectedAgent = state.agents.find((a) => a.id === selectedAgentId);
  const selectedProject = state.projects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.chatMessages.length, submitting]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || submitting) return;

    const userMsg = {
      id: `msg-u-${Date.now()}`,
      role: 'user' as const,
      content: trimmed,
      timestamp: new Date().toISOString(),
      model: selectedModel,
      agentName: selectedAgent?.name ?? 'Phantom Orchestrator',
      projectName: selectedProject?.name,
    };
    appendChatMessage(userMsg);
    setPrompt('');
    setSubmitting(true);

    const historyForApi = state.chatMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-8)
      .map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
        content: m.content,
      }));

    try {
      const response = await browserPhantomRuntime.cloudAi.sendAssistantMessage({
        message: trimmed,
        model: selectedModel,
        agentName: selectedAgent?.name ?? 'Phantom Orchestrator',
        agentId: selectedAgent?.id,
        projectId: selectedProject?.id,
        projectContext: selectedProject
          ? `${selectedProject.name} (${selectedProject.category} · ${selectedProject.targetPlatform}): ${selectedProject.description}`
          : undefined,
        systemInstruction: selectedAgent?.systemPrompt,
        history: historyForApi,
      });

      appendChatMessage({
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: response.timestamp,
        model: response.model,
        agentName: selectedAgent?.name ?? 'Phantom Orchestrator',
        projectName: selectedProject?.name,
        latencyMs: response.latencyMs,
      });

      logReport({
        module: 'Phantom Assistant',
        summary: `Completed cloud AI turn with ${response.model} (${selectedAgent?.name ?? 'Orchestrator'})`,
        duration: `${(response.latencyMs / 1000).toFixed(2)}s`,
        status: 'Passed',
        environment: 'Server-side Cloud AI',
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach the server-side cloud AI endpoint.';
      appendChatMessage({
        id: `msg-e-${Date.now()}`,
        role: 'error',
        content: message,
        timestamp: new Date().toISOString(),
        model: selectedModel,
        agentName: selectedAgent?.name,
      });
      logReport({
        module: 'Phantom Assistant',
        summary: `Cloud AI request failed: ${message.slice(0, 90)}`,
        duration: '—',
        status: 'Failed',
        environment: 'Server-side Cloud AI',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isFreshConversation = state.chatMessages.length <= 1;

  return (
    <div className="flex flex-col gap-5 h-full">
      <PageHeader
        title="Phantom Assistant"
        subtitle="Cloud-only reasoning interface routed through the server-side AI gateway. No local LLM inference is used."
        actions={
          <>
            <SecondaryButton onClick={() => void refreshCloudStatus()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh status</span>
            </SecondaryButton>
            <SecondaryButton onClick={clearChat}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear chat</span>
            </SecondaryButton>
          </>
        }
      />

      {/* Context configuration bar */}
      <Panel className="px-5 py-3.5 shrink-0">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <label htmlFor="assistant-model" className="block text-[11px] font-medium text-[#7F879E] mb-1">
              Cloud model
            </label>
            <select
              id="assistant-model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              {CLOUD_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="assistant-agent" className="block text-[11px] font-medium text-[#7F879E] mb-1">
              Assigned agent
            </label>
            <select
              id="assistant-agent"
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              {state.agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} ({agent.permissionScope})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="assistant-project" className="block text-[11px] font-medium text-[#7F879E] mb-1">
              Project context
            </label>
            <select
              id="assistant-project"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
            >
              <option value="none">No project context</option>
              {state.projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 flex flex-col justify-end pb-1">
            <span className="text-[11px] text-[#7F879E]">Gateway status</span>
            <div className="mt-1">
              <StatusText
                tone={
                  cloudStatusLoading
                    ? 'muted'
                    : cloudStatus?.cloudAiConfigured
                      ? 'success'
                      : 'warning'
                }
                label={
                  cloudStatusLoading
                    ? 'Checking endpoint'
                    : cloudStatus?.cloudAiConfigured
                      ? 'Live endpoint ready'
                      : 'Key not configured'
                }
              />
            </div>
          </div>
        </div>
      </Panel>

      {/* Honest banner when unconfigured */}
      {!cloudStatusLoading && cloudStatus && !cloudStatus.cloudAiConfigured && (
        <div className="flex items-start gap-3 rounded-lg border border-[#D99B26]/40 bg-[#D99B26]/5 px-4 py-3 text-xs text-[#E8EAF2] shrink-0">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#D99B26] mt-0.5" aria-hidden="true" />
          <p>
            No live Gemini key is currently detected on the server runtime. Sending a prompt will
            return an honest configuration error instead of a simulated AI reply.
          </p>
        </div>
      )}

      {/* Optional in-memory access token field shown only when server auth is enabled */}
      {!cloudStatusLoading && cloudStatus?.authRequired && (
        <Panel className="px-4 py-3 shrink-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#A4ABBF]">
              Server access token required ({cloudStatus.authMode}). Stored in memory only for this tab.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={sessionToken}
                onChange={(e) => {
                  setSessionToken(e.target.value);
                  setTokenSaved(false);
                }}
                placeholder="Enter PHANTOM_API_TOKEN"
                aria-label="Server API access token"
                className="rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-1.5 text-xs text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
              <SecondaryButton
                onClick={() => {
                  setRuntimeApiToken(sessionToken);
                  setTokenSaved(Boolean(sessionToken.trim()));
                }}
              >
                {tokenSaved ? 'Applied' : 'Apply token'}
              </SecondaryButton>
            </div>
          </div>
        </Panel>
      )}

      {/* Conversation thread */}
      <Panel className="flex flex-1 flex-col min-h-[360px] overflow-hidden">
        <div className="flex-1 overflow-y-auto divide-y divide-[#1F2330]">
          {state.chatMessages.map((msg) => (
            <article
              key={msg.id}
              className={`px-5 py-4 ${
                msg.role === 'user'
                  ? 'bg-[#151824]'
                  : msg.role === 'error'
                    ? 'bg-[#D9534F]/5'
                    : 'bg-[#12141C]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#7F879E] mb-1.5">
                <span
                  className={
                    msg.role === 'user'
                      ? 'font-medium text-[#E8EAF2]'
                      : msg.role === 'error'
                        ? 'font-medium text-[#D9534F]'
                        : 'font-medium text-[#9A8FF6]'
                  }
                >
                  {msg.role === 'user'
                    ? state.settings.operatorName
                    : msg.role === 'error'
                      ? 'Cloud gateway error'
                      : msg.agentName ?? 'Phantom Assistant'}
                </span>
                {msg.model && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{msg.model}</span>
                  </>
                )}
                {msg.projectName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{msg.projectName}</span>
                  </>
                )}
                {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{msg.latencyMs}ms</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatShortTimestamp(msg.timestamp)}
                </span>
              </div>
              <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-[#E8EAF2] max-w-4xl">
                {msg.content}
              </div>
            </article>
          ))}

          {isFreshConversation && !submitting && (
            <div className="px-5 py-5 bg-[#12141C]">
              <p className="text-[11px] font-medium text-[#7F879E] mb-2.5">
                Suggested prompts
              </p>
              <div className="flex flex-col gap-1.5 max-w-2xl">
                {STARTER_PROMPTS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setPrompt(suggestion)}
                    className="text-left rounded-md px-3 py-2 text-xs text-[#A4ABBF] hover:bg-[#171A24] hover:text-[#E8EAF2] transition-colors cursor-pointer"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {submitting && (
            <div className="px-5 py-4 text-xs text-[#A4ABBF]">
              Waiting for {selectedModel} via server-side gateway...
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#1F2330] bg-[#0D0E14] p-4 shrink-0"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="assistant-prompt" className="sr-only">
                Prompt for Phantom Assistant
              </label>
              <textarea
                id="assistant-prompt"
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
                placeholder="Ask for architecture review, Android manifest triage steps, or security verification guidance..."
                className="w-full resize-none rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3.5 py-2.5 text-[13px] text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
            <PrimaryButton
              type="submit"
              disabled={submitting || !prompt.trim()}
              className="h-10 px-5"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submitting ? 'Sending' : 'Send'}</span>
            </PrimaryButton>
          </div>
          <p className="mt-2 text-[11px] text-[#7F879E]">
            Press Enter to send, Shift+Enter for a newline. Calls are stateless and processed server-side.
          </p>
        </form>
      </Panel>
    </div>
  );
}
