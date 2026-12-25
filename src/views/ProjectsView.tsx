import { useState } from 'react';
import type { FormEvent } from 'react';
import { CheckSquare, Plus, Search, Square, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceContext';
import { validateProjectInput } from '../state/storeLogic';
import type { ProjectCategory, TaskStatus } from '../state/types';
import {
  EmptyState,
  PageHeader,
  Panel,
  PanelHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
  formatShortTimestamp,
} from '../components/ui';

const CATEGORIES: ProjectCategory[] = [
  'AI Engineering',
  'Reverse Engineering',
  'Automation',
  'Cybersecurity',
];

export function ProjectsView() {
  const {
    state,
    selectedProjectId,
    setSelectedProjectId,
    createProject,
    removeProject,
    createProjectTask,
    setTaskStatus,
  } = useWorkspace();

  const [filterStatus, setFilterStatus] = useState<'All' | 'Active' | 'Paused'>('All');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProjectCategory>('AI Engineering');
  const [newPlatform, setNewPlatform] = useState('Fedora Linux · Android');
  const [newDescription, setNewDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskAgentId, setTaskAgentId] = useState(state.agents[0]?.id ?? 'agent-architect');
  const [taskPriority, setTaskPriority] = useState<'High' | 'Medium' | 'Low'>('Medium');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = state.projects.filter((p) => {
    if (filterStatus !== 'All' && p.status !== filterStatus) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.targetPlatform.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeProject =
    state.projects.find((p) => p.id === selectedProjectId) ?? filteredProjects[0] ?? null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateProjectInput({
      name: newName,
      category: newCategory,
      targetPlatform: newPlatform,
      description: newDescription,
    });
    if (!validation.valid) {
      setFormError(validation.error ?? 'Invalid project details.');
      return;
    }
    createProject({
      name: newName,
      category: newCategory,
      targetPlatform: newPlatform,
      description: newDescription,
    });
    setNewName('');
    setNewDescription('');
    setFormError(null);
    setShowCreate(false);
  };

  const handleAddTask = (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject || !taskTitle.trim()) return;
    createProjectTask(activeProject.id, taskTitle, taskAgentId, taskPriority);
    setTaskTitle('');
  };

  const cycleTaskStatus = (status: TaskStatus): TaskStatus =>
    status === 'Todo' ? 'In Progress' : status === 'In Progress' ? 'Done' : 'Todo';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        subtitle="Manage engineering tracks, deliverables, agent-assigned tasks, and audit history."
        demoNotice="Initial seeded projects are marked Demo. New projects persist in your browser workspace."
        actions={
          <PrimaryButton onClick={() => setShowCreate((prev) => !prev)}>
            {showCreate ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Close form</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New project</span>
              </>
            )}
          </PrimaryButton>
        }
      />

      {showCreate && (
        <Panel>
          <PanelHeader title="Create project" subtitle="Define scope and target platform" />
          <form onSubmit={handleCreate} className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label htmlFor="proj-name" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Project name
                </label>
                <input
                  id="proj-name"
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. ColorOS Network Audit"
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="proj-category" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Category
                </label>
                <select
                  id="proj-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProjectCategory)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="proj-platform" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                  Target platform
                </label>
                <input
                  id="proj-platform"
                  type="text"
                  value={newPlatform}
                  onChange={(e) => setNewPlatform(e.target.value)}
                  className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="proj-desc" className="block text-xs font-medium text-[#A4ABBF] mb-1.5">
                Description
              </label>
              <textarea
                id="proj-desc"
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Goals, deliverables, and verification criteria..."
                className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-sm text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
              />
            </div>
            {formError && (
              <p role="alert" className="text-xs text-[#D9534F]">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowCreate(false)}>Cancel</SecondaryButton>
              <PrimaryButton type="submit">Create project</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      {/* Filter bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex items-center gap-1 rounded-md border border-[#1F2330] bg-[#12141C] p-1 w-fit">
          {(['All', 'Active', 'Paused'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterStatus === status
                  ? 'bg-[#7C6EF2] text-white'
                  : 'text-[#A4ABBF] hover:text-[#E8EAF2]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7F879E]"
            aria-hidden="true"
          />
          <label htmlFor="project-search" className="sr-only">
            Search projects
          </label>
          <input
            id="project-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter projects..."
            className="w-full rounded-md border border-[#2B3042] bg-[#12141C] pl-9 pr-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#7F879E] focus:border-[#7C6EF2] focus:outline-none"
          />
        </div>
      </div>

      {/* Split master/detail */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <Panel className="xl:col-span-5 overflow-hidden">
          <PanelHeader
            title="Project roster"
            subtitle={`${filteredProjects.length} shown`}
          />
          {filteredProjects.length === 0 ? (
            <EmptyState
              title="No matching projects"
              description="Adjust your search filter or create a new project."
            />
          ) : (
            <ul className="divide-y divide-[#1F2330]">
              {filteredProjects.map((project) => {
                const isSelected = activeProject?.id === project.id;
                const done = project.tasks.filter((t) => t.status === 'Done').length;
                return (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(project.id)}
                      className={`w-full px-5 py-4 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#7C6EF2]/10' : 'hover:bg-[#171A24]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium text-[#E8EAF2]">
                          {project.name}
                        </span>
                        <StatusText
                          tone={project.status === 'Active' ? 'success' : 'warning'}
                          label={project.status}
                        />
                      </div>
                      <p className="mt-1 text-xs text-[#7F879E]">
                        {project.category} · {project.targetPlatform}
                        {project.isDemo ? ' · Demo' : ''}
                      </p>
                      <p className="mt-1.5 text-[11px] font-mono tabular-nums text-[#A4ABBF]">
                        {done}/{project.tasks.length} tasks done · Updated{' '}
                        {formatShortTimestamp(project.updatedAt)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <div className="xl:col-span-7 space-y-6">
          {!activeProject ? (
            <Panel>
              <EmptyState
                title="Select a project"
                description="Choose a project from the list to inspect tasks and history."
              />
            </Panel>
          ) : (
            <Panel>
              <PanelHeader
                title={activeProject.name}
                subtitle={`${activeProject.category} · ${activeProject.targetPlatform}${
                  activeProject.isDemo ? ' · Demo data' : ''
                }`}
                action={
                  confirmDeleteId === activeProject.id ? (
                    <div className="flex items-center gap-2">
                      <SecondaryButton
                        onClick={() => setConfirmDeleteId(null)}
                        className="py-1 px-2.5"
                      >
                        Cancel
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => {
                          removeProject(activeProject.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-md bg-[#D9534F] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#e06561] cursor-pointer"
                      >
                        Confirm delete
                      </button>
                    </div>
                  ) : (
                    <SecondaryButton
                      onClick={() => setConfirmDeleteId(activeProject.id)}
                      ariaLabel={`Delete project ${activeProject.name}`}
                      className="py-1.5 px-2.5"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" aria-hidden="true" />
                    </SecondaryButton>
                  )
                }
              />

              <div className="p-5 space-y-6">
                <p className="text-sm text-[#A4ABBF] leading-relaxed">
                  {activeProject.description}
                </p>

                {/* Tasks */}
                <div className="border-t border-[#1F2330] pt-5">
                  <h3 className="text-xs font-semibold tracking-wide text-[#E8EAF2] mb-3">
                    Tasks ({activeProject.tasks.length})
                  </h3>

                  {activeProject.tasks.length === 0 ? (
                    <p className="text-xs text-[#7F879E] mb-4">
                      No tasks added yet. Add the first engineering step below.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#1F2330] border-y border-[#1F2330] mb-4">
                      {activeProject.tasks.map((task) => {
                        const agent = state.agents.find((a) => a.id === task.assigneeAgentId);
                        return (
                          <li
                            key={task.id}
                            className="flex items-center justify-between gap-3 py-3"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setTaskStatus(
                                  activeProject.id,
                                  task.id,
                                  cycleTaskStatus(task.status),
                                )
                              }
                              className="flex items-start gap-2.5 text-left min-w-0 cursor-pointer"
                              aria-label={`Cycle status for task ${task.title}`}
                            >
                              {task.status === 'Done' ? (
                                <CheckSquare
                                  className="h-4 w-4 shrink-0 text-[#2EB872] mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Square
                                  className="h-4 w-4 shrink-0 text-[#7F879E] mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="min-w-0">
                                <span
                                  className={`block text-xs font-medium ${
                                    task.status === 'Done'
                                      ? 'text-[#7F879E] line-through'
                                      : 'text-[#E8EAF2]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <span className="block text-[11px] text-[#7F879E] mt-0.5">
                                  {agent?.name ?? 'Unassigned'} · {task.priority} priority
                                </span>
                              </span>
                            </button>
                            <StatusText
                              tone={
                                task.status === 'Done'
                                  ? 'success'
                                  : task.status === 'In Progress'
                                    ? 'info'
                                    : 'muted'
                              }
                              label={task.status}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <form onSubmit={handleAddTask} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label htmlFor="new-task-title" className="sr-only">
                        New task title
                      </label>
                      <input
                        id="new-task-title"
                        type="text"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        placeholder="Add task..."
                        className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-3 py-2 text-xs text-[#E8EAF2] placeholder:text-[#666E85] focus:border-[#7C6EF2] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="new-task-agent" className="sr-only">
                        Assign agent
                      </label>
                      <select
                        id="new-task-agent"
                        value={taskAgentId}
                        onChange={(e) => setTaskAgentId(e.target.value)}
                        className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-2.5 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                      >
                        {state.agents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3 flex gap-2">
                      <label htmlFor="new-task-priority" className="sr-only">
                        Task priority
                      </label>
                      <select
                        id="new-task-priority"
                        value={taskPriority}
                        onChange={(e) =>
                          setTaskPriority(e.target.value as 'High' | 'Medium' | 'Low')
                        }
                        className="w-full rounded-md border border-[#2B3042] bg-[#0A0B0F] px-2 py-2 text-xs text-[#E8EAF2] focus:border-[#7C6EF2] focus:outline-none"
                      >
                        <option value="High">High</option>
                        <option value="Medium">Med</option>
                        <option value="Low">Low</option>
                      </select>
                      <PrimaryButton type="submit" disabled={!taskTitle.trim()} className="px-3">
                        Add
                      </PrimaryButton>
                    </div>
                  </form>
                </div>

                {/* History */}
                <div className="border-t border-[#1F2330] pt-5">
                  <h3 className="text-xs font-semibold tracking-wide text-[#E8EAF2] mb-3">
                    Project history
                  </h3>
                  <ul className="space-y-2.5">
                    {activeProject.history.map((entry) => (
                      <li key={entry.id} className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 text-xs">
                        <span className="text-[#A4ABBF]">{entry.summary}</span>
                        <span className="text-[11px] font-mono tabular-nums text-[#7F879E] whitespace-nowrap">
                          {entry.actor} · {formatShortTimestamp(entry.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
