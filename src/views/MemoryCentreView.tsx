import { useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import type { MemoryEntry } from '../state/types';
import {
  EmptyState,
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';

export function MemoryCentreView() {
  const {
    state,
    createMemory,
    removeMemory,
    phantomRuntime,
    hostCapabilities,
  } = useWorkspace();
  const [scopeFilter, setScopeFilter] = useState<'All' | MemoryEntry['scope']>('All');
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<MemoryEntry['scope']>('Knowledge');
  const [refLabel, setRefLabel] = useState('General Lab');
  const [content, setContent] = useState('');
  const [tagsText, setTagsText] = useState('');

  const filtered = state.memories.filter(
    (m) => scopeFilter === 'All' || m.scope === scopeFilter,
  );

  const isNativeMemory = phantomRuntime?.host === 'tauri-fedora';
  const sqliteReady = hostCapabilities?.sqlite ?? false;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    createMemory({ scope, refLabel: refLabel.trim() || 'General', title, content, tags });
    setTitle('');
    setContent('');
    setTagsText('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Memory Centre"
        subtitle="Curate persistent project memory, agent guidance, and reverse engineering reference notes."
        demoNotice={
          isNativeMemory
            ? `Persistent memory backend: SQLite (WAL) via Tauri 2 native host — ${sqliteReady ? 'ready' : 'initializing'}.`
            : 'Browser preview: memories held in local workspace state. Native SQLite memory activates in the Tauri 2 desktop shell.'
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-7 space-y-4">
          <div className="max-w-full overflow-x-auto">
            <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1">
              {(['All', 'Project', 'Agent', 'Knowledge'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setScopeFilter(tab)}
                  className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                    scopeFilter === tab
                      ? 'bg-[#7C6EF2] text-white'
                      : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <Panel>
            <PanelHeader title="Stored memories" subtitle={`${filtered.length} entries`} />
            {filtered.length === 0 ? (
              <EmptyState
                title="No memories in this scope"
                description="Add a note using the form on the right."
              />
            ) : (
              <ul className="divide-y divide-[#1F2330]">
                {filtered.map((entry) => (
                  <li key={entry.id} className="px-5 py-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#E8EAF2]">
                          {entry.title}
                        </h3>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#7F879E]">
                          <StatusText
                            tone={
                              entry.scope === 'Project'
                                ? 'accent'
                                : entry.scope === 'Agent'
                                  ? 'info'
                                  : 'muted'
                            }
                            label={entry.scope}
                          />
                          <span aria-hidden="true">·</span>
                          <span>{entry.refLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatShortTimestamp(entry.updatedAt)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeMemory(entry.id)}
                        aria-label={`Delete memory ${entry.title}`}
                        className="rounded p-1.5 text-[#7F879E] hover:bg-[#171A24] hover:text-[#D9534F] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-[#A4ABBF]">{entry.content}</p>
                    {entry.tags.length > 0 && (
                      <p className="text-[11px] font-mono text-[#7F879E]">
                        {entry.tags.join(' · ')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel className="xl:col-span-5 xl:sticky xl:top-0">
          <PanelHeader title="Add memory entry" subtitle="Save a new note to local workspace" />
          <form onSubmit={handleCreate} className="p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="mem-scope" className="block text-xs font-medium text-[#A4ABBF] mb-1">
                  Scope
                </label>
                <select
                  id="mem-scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as MemoryEntry['scope'])}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  <option value="Knowledge">Knowledge</option>
                  <option value="Project">Project</option>
                  <option value="Agent">Agent</option>
                </select>
              </div>
              <div>
                <label htmlFor="mem-ref" className="block text-xs font-medium text-[#A4ABBF] mb-1">
                  Reference
                </label>
                <input
                  id="mem-ref"
                  type="text"
                  value={refLabel}
                  onChange={(e) => setRefLabel(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="mem-title" className="block text-xs font-medium text-[#A4ABBF] mb-1">
                Title
              </label>
              <input
                id="mem-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. OPPO wireless ADB port note"
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mem-content" className="block text-xs font-medium text-[#A4ABBF] mb-1">
                Content
              </label>
              <textarea
                id="mem-content"
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write concise facts, policy rules, or technical findings..."
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs leading-relaxed text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mem-tags" className="block text-xs font-medium text-[#A4ABBF] mb-1">
                Tags (comma-separated)
              </label>
              <input
                id="mem-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="adb, tls, fedora"
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <PrimaryButton type="submit" disabled={!title.trim() || !content.trim()}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save memory</span>
              </PrimaryButton>
            </div>
          </form>
        </Panel>
      </div>
    </div>
  );
}
