/**
 * Pure operator-surface view-model for the modern Kanban board.
 *
 * Backend status identifiers stay unchanged. This module only decides how the
 * desktop plugin (and the dashboard, by parity) groups, filters, and discloses
 * existing capability.
 */

import type { KanbanBoard, KanbanTask } from './types'

export const STALE_HEARTBEAT_SECONDS = 120
export const MOBILE_BREAKPOINT_PX = 768

export type AttentionChip = 'blocked' | 'review' | 'running' | 'stale'
export type LayoutMode = 'board' | 'list'
export type SurfaceKind = 'loading' | 'empty' | 'no-match' | 'error' | 'offline' | 'ready'

export const ATTENTION_CHIPS: readonly AttentionChip[] = ['blocked', 'review', 'running', 'stale']

/** Mobile list default: Needs input → Review → Working → Ready → the rest. */
export const LIST_PRIORITY_STATUSES = [
  'blocked',
  'review',
  'running',
  'ready',
  'scheduled',
  'todo',
  'triage',
  'done',
  'archived'
] as const

export const PRIMARY_COMMANDS = ['search', 'filters', 'newTask', 'layout'] as const
export const ADVANCED_COMMANDS = [
  'orchestration',
  'boardSettings',
  'nudge',
  'tenant',
  'assignee',
  'archived',
  'lanesByProfile',
  'refresh'
] as const

export const QUICK_CREATE_FIELDS = ['title', 'body', 'destination', 'assignee', 'create'] as const
export const ADVANCED_CREATE_FIELDS = [
  'priority',
  'workspace',
  'skills',
  'model',
  'parent',
  'goalMode',
  'estimate'
] as const

export const DETAIL_PRIMARY = ['identity', 'summary', 'diagnostics', 'comments', 'progress'] as const
export const DETAIL_SECONDARY = ['activity', 'runs', 'log', 'attachments', 'technical'] as const

export type DismissLayer = 'create' | 'drawer' | 'selection' | 'search' | 'attention'

export function nowSeconds(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000)
}

export function isStaleRunning(task: KanbanTask, now: number): boolean {
  if (task.status !== 'running') {
    return false
  }

  if (!task.last_heartbeat_at) {
    return true
  }

  return now - task.last_heartbeat_at > STALE_HEARTBEAT_SECONDS
}

export function attentionKind(task: KanbanTask, now: number): AttentionChip | null {
  if (task.status === 'blocked') {
    return 'blocked'
  }

  if (task.status === 'review') {
    return 'review'
  }

  if (task.status === 'running') {
    return isStaleRunning(task, now) ? 'stale' : 'running'
  }

  return null
}

export function attentionCounts(
  tasks: readonly KanbanTask[],
  now: number
): Record<AttentionChip, number> {
  const counts: Record<AttentionChip, number> = { blocked: 0, review: 0, running: 0, stale: 0 }

  for (const task of tasks) {
    const kind = attentionKind(task, now)

    if (kind) {
      counts[kind] += 1
    }
  }

  return counts
}

export function toggleAttention(chips: readonly AttentionChip[], chip: AttentionChip): AttentionChip[] {
  return chips.includes(chip) ? chips.filter(item => item !== chip) : [...chips, chip]
}

export function matchesAttention(
  task: KanbanTask,
  chips: readonly AttentionChip[],
  now: number
): boolean {
  if (chips.length === 0) {
    return true
  }

  const kind = attentionKind(task, now)

  return kind !== null && chips.includes(kind)
}

export function matchesSearch(task: KanbanTask, query: string): boolean {
  const q = query.trim().toLowerCase()

  if (!q) {
    return true
  }

  return `${task.title} ${task.body ?? ''} ${task.id} ${task.assignee ?? ''} ${task.tenant ?? ''}`
    .toLowerCase()
    .includes(q)
}

export function flattenTasks(board: KanbanBoard | null | undefined): KanbanTask[] {
  return board?.columns.flatMap(col => col.tasks) ?? []
}

export function filterBoard(
  board: KanbanBoard | null | undefined,
  filters: {
    attention?: readonly AttentionChip[]
    assignee?: string
    now?: number
    search?: string
    tenant?: string
  }
): KanbanBoard | null {
  if (!board) {
    return null
  }

  const now = filters.now ?? nowSeconds()
  const attention = filters.attention ?? []
  const assignee = filters.assignee ?? ''
  const search = filters.search ?? ''
  const tenant = filters.tenant ?? ''

  return {
    ...board,
    columns: board.columns.map(col => ({
      ...col,
      tasks: col.tasks.filter(
        task =>
          matchesSearch(task, search) &&
          matchesAttention(task, attention, now) &&
          (!tenant || task.tenant === tenant) &&
          (!assignee || task.assignee === assignee)
      )
    }))
  }
}

export function boardHasFilters(filters: {
  attention?: readonly AttentionChip[]
  assignee?: string
  search?: string
  tenant?: string
}): boolean {
  return Boolean(
    (filters.attention && filters.attention.length > 0) ||
      (filters.assignee && filters.assignee.trim()) ||
      (filters.search && filters.search.trim()) ||
      (filters.tenant && filters.tenant.trim())
  )
}

export function resolveLayoutMode(viewportWidth: number, override: LayoutMode | null): LayoutMode {
  if (override) {
    return override
  }

  return viewportWidth < MOBILE_BREAKPOINT_PX ? 'list' : 'board'
}

export function listSections(board: KanbanBoard): Array<{ name: string; tasks: KanbanTask[] }> {
  const byName = new Map(board.columns.map(col => [col.name, col.tasks]))
  const seen = new Set<string>()
  const sections: Array<{ name: string; tasks: KanbanTask[] }> = []

  for (const name of LIST_PRIORITY_STATUSES) {
    const tasks = byName.get(name)

    if (tasks?.length) {
      sections.push({ name, tasks })
      seen.add(name)
    }
  }

  for (const col of board.columns) {
    if (!seen.has(col.name)) {
      sections.push({ name: col.name, tasks: col.tasks })
    }
  }

  return sections
}

export function isSearchHotkey(event: { key: string; ctrlKey?: boolean; metaKey?: boolean }): boolean {
  if (event.key === '/') {
    return true
  }

  return event.key.toLowerCase() === 'f' && Boolean(event.ctrlKey || event.metaKey)
}

export function isCardActivateKey(event: { key: string }): boolean {
  return event.key === 'Enter' || event.key === ' '
}

export function describeTaskCardA11y(task: { id: string; status: string; title?: string }): {
  'aria-label': string
  role: 'button'
  tabIndex: 0
} {
  return {
    'aria-label': `${task.title || 'untitled'} — ${task.id} — ${task.status}`,
    role: 'button',
    tabIndex: 0
  }
}

export function dismissLayer(state: {
  addOpen?: boolean
  attention?: number
  drawerOpen?: boolean
  search?: string
  selected?: number
}): DismissLayer | null {
  if (state.addOpen) {
    return 'create'
  }

  if (state.drawerOpen) {
    return 'drawer'
  }

  if ((state.selected ?? 0) > 0) {
    return 'selection'
  }

  if (state.search?.trim()) {
    return 'search'
  }

  if ((state.attention ?? 0) > 0) {
    return 'attention'
  }

  return null
}

export function boardSurface(input: {
  error?: null | string
  filteredCount: number
  hasFilters: boolean
  loading: boolean
  offline?: boolean
  totalCount: number
}): SurfaceKind {
  if (input.loading && input.totalCount === 0) {
    return 'loading'
  }

  if (input.offline) {
    return 'offline'
  }

  if (input.error && input.totalCount === 0) {
    return 'error'
  }

  if (input.totalCount === 0) {
    return 'empty'
  }

  if (input.hasFilters && input.filteredCount === 0) {
    return 'no-match'
  }

  return 'ready'
}

export function parseTaskDeepLink(search: string, hash = ''): null | string {
  const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?')) : ''
  const id = new URLSearchParams(search || hashQuery).get('task')

  return id && /^t_[a-z0-9]+$/i.test(id) ? id : null
}

export function describeDispatch(input: {
  assignee: string
  error?: boolean
  loaded: boolean
  parked?: boolean
  triage?: boolean
  workspaceKind: string
  workspacePath?: string
}): { loaded: boolean; sentence: string } {
  if (input.error) {
    return { loaded: false, sentence: 'Could not load dispatch defaults. Close and retry.' }
  }

  if (!input.loaded) {
    return { loaded: false, sentence: 'Loading board defaults…' }
  }

  if (input.parked) {
    return { loaded: true, sentence: 'Park without dispatch' }
  }

  if (input.triage) {
    return {
      loaded: true,
      sentence: `Needs definition${input.assignee ? ` — specifier ${input.assignee}` : ' — unassigned'}`
    }
  }

  const workspace = input.workspacePath
    ? `${input.workspaceKind} · ${input.workspacePath}`
    : input.workspaceKind

  if (!input.assignee) {
    return { loaded: true, sentence: `Park without dispatch · ${workspace}` }
  }

  return { loaded: true, sentence: `Assign to ${input.assignee} and queue for dispatch · ${workspace}` }
}

export function resolveCreateAssignee(input: {
  assignee: string
  parked: boolean
  resolvedDefault: string
}): null | string {
  if (input.parked) {
    return null
  }

  return input.assignee.trim() || input.resolvedDefault
}

export function globalCreateReady(input: {
  boardsLoaded: boolean
  error?: boolean
  orchestrationLoaded: boolean
}): { loaded: boolean } {
  if (input.error) {
    return { loaded: false }
  }

  return { loaded: Boolean(input.boardsLoaded && input.orchestrationLoaded) }
}

export function canSubmitCreate(input: {
  busy: boolean
  defaultsError?: boolean
  defaultsLoaded: boolean
  title: string
}): boolean {
  return Boolean(input.title.trim() && !input.busy && input.defaultsLoaded && !input.defaultsError)
}

export function shouldResetCreateDraft(previousTarget: null | string, nextTarget: null | string): boolean {
  return Boolean(nextTarget) && previousTarget !== nextTarget
}

export function nextWorkspaceKindAfterBoardDefault(
  currentKind: string,
  previousDefaultKind: string,
  incomingDefaultKind: string
): string {
  if (currentKind === previousDefaultKind) {
    return incomingDefaultKind
  }

  return currentKind
}
