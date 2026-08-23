import { describe, expect, it } from 'vitest'

import type { KanbanBoard, KanbanTask } from './types'
import {
  ADVANCED_COMMANDS,
  ADVANCED_CREATE_FIELDS,
  attentionCounts,
  attentionKind,
  boardHasFilters,
  boardSurface,
  canSubmitCreate,
  describeDispatch,
  describeTaskCardA11y,
  DETAIL_PRIMARY,
  DETAIL_SECONDARY,
  dismissLayer,
  filterBoard,
  flattenTasks,
  globalCreateReady,
  isCardActivateKey,
  isSearchHotkey,
  isStaleRunning,
  LIST_PRIORITY_STATUSES,
  listSections,
  matchesAttention,
  matchesSearch,
  MOBILE_BREAKPOINT_PX,
  nextWorkspaceKindAfterBoardDefault,
  parseTaskDeepLink,
  PRIMARY_COMMANDS,
  QUICK_CREATE_FIELDS,
  resolveCreateAssignee,
  resolveLayoutMode,
  shouldResetCreateDraft,
  STALE_HEARTBEAT_SECONDS,
  toggleAttention
} from './view-model'

const now = 1_000_000

function task(partial: Partial<KanbanTask> & Pick<KanbanTask, 'id' | 'status'>): KanbanTask {
  return { title: partial.title ?? partial.id, ...partial }
}

function boardOf(...tasks: KanbanTask[]): KanbanBoard {
  const columns = [
    'triage',
    'todo',
    'scheduled',
    'ready',
    'running',
    'blocked',
    'review',
    'done'
  ].map(name => ({ name, tasks: tasks.filter(item => item.status === name) }))

  return { assignees: [], columns, latest_event_id: 0, now, tenants: [] }
}

describe('attention chips', () => {
  it('counts blocked, review, running, and stale as distinct chips', () => {
    const tasks = [
      task({ id: 't_blocked', status: 'blocked' }),
      task({ id: 't_review', status: 'review' }),
      task({ id: 't_running', status: 'running', last_heartbeat_at: now - 10 }),
      task({ id: 't_stale', status: 'running', last_heartbeat_at: now - STALE_HEARTBEAT_SECONDS - 1 }),
      task({ id: 't_ready', status: 'ready' })
    ]

    expect(attentionKind(tasks[0], now)).toBe('blocked')
    expect(attentionKind(tasks[1], now)).toBe('review')
    expect(attentionKind(tasks[2], now)).toBe('running')
    expect(attentionKind(tasks[3], now)).toBe('stale')
    expect(attentionKind(tasks[4], now)).toBeNull()
    expect(attentionCounts(tasks, now)).toEqual({ blocked: 1, review: 1, running: 1, stale: 1 })
  })

  it('treats a running task with no heartbeat as stale, never as healthy working', () => {
    const missing = task({ id: 't_gone', status: 'running' })

    expect(isStaleRunning(missing, now)).toBe(true)
    expect(attentionKind(missing, now)).toBe('stale')
  })

  it('toggles a chip on and off without dropping siblings', () => {
    expect(toggleAttention([], 'blocked')).toEqual(['blocked'])
    expect(toggleAttention(['blocked', 'review'], 'running')).toEqual(['blocked', 'review', 'running'])
    expect(toggleAttention(['blocked', 'review'], 'blocked')).toEqual(['review'])
  })

  it('filters to the selected attention kinds only', () => {
    const blocked = task({ id: 't_blocked', status: 'blocked' })
    const running = task({ id: 't_running', last_heartbeat_at: now - 1, status: 'running' })

    expect(matchesAttention(blocked, [], now)).toBe(true)
    expect(matchesAttention(blocked, ['blocked'], now)).toBe(true)
    expect(matchesAttention(running, ['blocked'], now)).toBe(false)
    expect(matchesAttention(running, ['running'], now)).toBe(true)
  })
})

describe('layout', () => {
  it('defaults desktop to board and mobile to prioritized list, with an explicit override', () => {
    expect(resolveLayoutMode(1440, null)).toBe('board')
    expect(resolveLayoutMode(MOBILE_BREAKPOINT_PX, null)).toBe('board')
    expect(resolveLayoutMode(MOBILE_BREAKPOINT_PX - 1, null)).toBe('list')
    expect(resolveLayoutMode(390, null)).toBe('list')
    expect(resolveLayoutMode(390, 'board')).toBe('board')
    expect(resolveLayoutMode(1440, 'list')).toBe('list')
  })

  it('orders list sections Needs input → Review → Working → Ready before other statuses', () => {
    expect([...LIST_PRIORITY_STATUSES].slice(0, 4)).toEqual(['blocked', 'review', 'running', 'ready'])

    const sections = listSections(
      boardOf(
        task({ id: 't_done', status: 'done' }),
        task({ id: 't_ready', status: 'ready' }),
        task({ id: 't_blocked', status: 'blocked' }),
        task({ id: 't_running', status: 'running' }),
        task({ id: 't_review', status: 'review' })
      )
    )

    expect(sections.map(section => section.name).slice(0, 5)).toEqual([
      'blocked',
      'review',
      'running',
      'ready',
      'done'
    ])
  })
})

describe('command and field hierarchy', () => {
  it('keeps search, filters, new task, and layout primary while advanced controls remain listed', () => {
    expect([...PRIMARY_COMMANDS]).toEqual(['search', 'filters', 'newTask', 'layout'])
    expect(ADVANCED_COMMANDS).toEqual(
      expect.arrayContaining(['orchestration', 'nudge', 'tenant', 'archived', 'lanesByProfile'])
    )
    expect(PRIMARY_COMMANDS.some(command => (ADVANCED_COMMANDS as readonly string[]).includes(command))).toBe(false)
  })

  it('treats a running heartbeat at the stale threshold as healthy working', () => {
    const edge = task({ id: 't_edge', last_heartbeat_at: now - STALE_HEARTBEAT_SECONDS, status: 'running' })

    expect(isStaleRunning(edge, now)).toBe(false)
    expect(attentionKind(edge, now)).toBe('running')
  })

  it('keeps title/outcome/destination/assignee/create visible and parks the rest under Advanced', () => {
    expect([...QUICK_CREATE_FIELDS]).toEqual(['title', 'body', 'destination', 'assignee', 'create'])
    expect(ADVANCED_CREATE_FIELDS).toEqual(
      expect.arrayContaining(['priority', 'workspace', 'skills', 'model', 'parent', 'goalMode', 'estimate'])
    )
  })

  it('uses the visibly resolved default assignee for an untouched create field', () => {
    expect(resolveCreateAssignee({ assignee: '', parked: false, resolvedDefault: 'cto' })).toBe('cto')
    expect(resolveCreateAssignee({ assignee: 'chief', parked: false, resolvedDefault: 'cto' })).toBe('chief')
    expect(resolveCreateAssignee({ assignee: '', parked: true, resolvedDefault: 'cto' })).toBeNull()
  })

  it('puts identity, summary, diagnostics, comments, and progress before secondary detail', () => {
    expect([...DETAIL_PRIMARY]).toEqual(['identity', 'summary', 'diagnostics', 'comments', 'progress'])
    expect([...DETAIL_SECONDARY]).toEqual(['activity', 'runs', 'log', 'attachments', 'technical'])
  })
})

describe('search, keyboard layers, and surfaces', () => {
  it('matches title or t_ id and restores when the query is cleared', () => {
    const named = task({ id: 't_abc123', status: 'ready', title: 'Ship cache' })

    expect(matchesSearch(named, 'cache')).toBe(true)
    expect(matchesSearch(named, 't_abc123')).toBe(true)
    expect(matchesSearch(named, 'missing')).toBe(false)
    expect(matchesSearch(named, '  ')).toBe(true)
  })

  it('treats / and Ctrl/Cmd+F as the board search hotkey', () => {
    expect(isSearchHotkey({ key: '/' })).toBe(true)
    expect(isSearchHotkey({ ctrlKey: true, key: 'f' })).toBe(true)
    expect(isSearchHotkey({ key: 'f', metaKey: true })).toBe(true)
    expect(isSearchHotkey({ key: 'f' })).toBe(false)
  })

  it('activates a focused task card on Enter or Space with button semantics', () => {
    expect(isCardActivateKey({ key: 'Enter' })).toBe(true)
    expect(isCardActivateKey({ key: ' ' })).toBe(true)
    expect(isCardActivateKey({ key: 'a' })).toBe(false)
    expect(describeTaskCardA11y({ id: 't_abc123', status: 'ready', title: 'Ship cache' })).toEqual({
      'aria-label': 'Ship cache — t_abc123 — ready',
      role: 'button',
      tabIndex: 0
    })
    expect(describeTaskCardA11y({ id: 't_untitled', status: 'blocked' })).toEqual({
      'aria-label': 'untitled — t_untitled — blocked',
      role: 'button',
      tabIndex: 0
    })
  })

  it('dismisses create, then drawer, then selection, then search, then attention', () => {
    expect(dismissLayer({ addOpen: true, drawerOpen: true, search: 'x', selected: 1 })).toBe('create')
    expect(dismissLayer({ drawerOpen: true, search: 'x', selected: 1 })).toBe('drawer')
    expect(dismissLayer({ search: 'x', selected: 2 })).toBe('selection')
    expect(dismissLayer({ attention: 1, search: 'cache' })).toBe('search')
    expect(dismissLayer({ attention: 1 })).toBe('attention')
    expect(dismissLayer({})).toBeNull()
  })

  it('distinguishes loading, empty, no-match, error, and offline surfaces', () => {
    expect(boardSurface({ filteredCount: 0, hasFilters: false, loading: true, totalCount: 0 })).toBe('loading')
    expect(boardSurface({ error: 'boom', filteredCount: 0, hasFilters: false, loading: true, totalCount: 0 })).toBe(
      'loading'
    )
    expect(boardSurface({ filteredCount: 0, hasFilters: false, loading: false, totalCount: 0 })).toBe('empty')
    expect(
      boardSurface({ filteredCount: 0, hasFilters: true, loading: false, totalCount: 4 })
    ).toBe('no-match')
    expect(
      boardSurface({ error: 'boom', filteredCount: 0, hasFilters: false, loading: false, totalCount: 0 })
    ).toBe('error')
    expect(
      boardSurface({
        error: 'boom',
        filteredCount: 3,
        hasFilters: false,
        loading: false,
        offline: true,
        totalCount: 3
      })
    ).toBe('offline')
    expect(boardSurface({ filteredCount: 3, hasFilters: false, loading: false, totalCount: 3 })).toBe('ready')
  })

  it('filters the board by search and attention without renaming backend statuses', () => {
    const source = boardOf(
      task({ id: 't_keep', status: 'blocked', title: 'Needs Shane' }),
      task({ id: 't_drop', status: 'ready', title: 'Later' })
    )

    const filtered = filterBoard(source, { attention: ['blocked'], now, search: 'shane' })

    expect(flattenTasks(filtered).map(item => item.id)).toEqual(['t_keep'])
    expect(flattenTasks(filtered)[0].status).toBe('blocked')
    expect(boardHasFilters({ attention: ['blocked'], search: 'shane' })).toBe(true)
    expect(boardHasFilters({ attention: [], search: '' })).toBe(false)
  })
})

describe('deep link and dispatch copy', () => {
  it('parses ?task=t_id from search or hash and rejects other ids', () => {
    expect(parseTaskDeepLink('?task=t_e7fef58f')).toBe('t_e7fef58f')
    expect(parseTaskDeepLink('', '#/kanban?task=t_abc123')).toBe('t_abc123')
    expect(parseTaskDeepLink('?task=s1')).toBeNull()
    expect(parseTaskDeepLink('')).toBeNull()
  })

  it('states resolved assignee/workspace dispatch, parking, and triage without silent defaults', () => {
    expect(
      describeDispatch({
        assignee: 'cto',
        loaded: true,
        workspaceKind: 'worktree',
        workspacePath: '/tmp/kanban'
      }).sentence
    ).toBe('Assign to cto and queue for dispatch · worktree · /tmp/kanban')
    expect(describeDispatch({ assignee: 'cto', loaded: false, workspaceKind: 'scratch' }).sentence).toBe(
      'Loading board defaults…'
    )
    expect(
      describeDispatch({ assignee: 'cto', error: true, loaded: false, workspaceKind: 'scratch' }).sentence
    ).toBe('Could not load dispatch defaults. Close and retry.')
    expect(describeDispatch({ assignee: 'cto', loaded: true, parked: true, workspaceKind: 'scratch' }).sentence).toBe(
      'Park without dispatch'
    )
    expect(describeDispatch({ assignee: '', loaded: true, triage: true, workspaceKind: 'scratch' }).sentence).toBe(
      'Needs definition — unassigned'
    )
  })

  it('blocks global create until board and orchestration defaults have loaded', () => {
    expect(globalCreateReady({ boardsLoaded: false, orchestrationLoaded: false }).loaded).toBe(false)
    expect(globalCreateReady({ boardsLoaded: true, orchestrationLoaded: false }).loaded).toBe(false)
    expect(globalCreateReady({ boardsLoaded: false, orchestrationLoaded: true }).loaded).toBe(false)
    expect(globalCreateReady({ boardsLoaded: true, orchestrationLoaded: true }).loaded).toBe(true)
    expect(canSubmitCreate({ busy: false, defaultsLoaded: false, title: 'Ship cache' })).toBe(false)
    expect(canSubmitCreate({ busy: false, defaultsLoaded: true, title: 'Ship cache' })).toBe(true)
    expect(canSubmitCreate({ busy: true, defaultsLoaded: true, title: 'Ship cache' })).toBe(false)
    expect(canSubmitCreate({ busy: false, defaultsLoaded: true, title: '  ' })).toBe(false)
  })

  it('applies a late board workspace default without resetting user-entered create fields', () => {
    expect(shouldResetCreateDraft(null, '__global__')).toBe(true)
    expect(shouldResetCreateDraft('__global__', '__global__')).toBe(false)
    expect(nextWorkspaceKindAfterBoardDefault('scratch', 'scratch', 'worktree')).toBe('worktree')
    expect(nextWorkspaceKindAfterBoardDefault('dir', 'scratch', 'worktree')).toBe('dir')
  })
})
