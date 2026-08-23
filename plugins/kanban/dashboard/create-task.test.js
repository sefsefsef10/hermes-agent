"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const fromModule = require("./create-task.js");
const fromBundle = require("./dist/index.js");

const {
  applySuccessfulGlobalCreate,
  bindGlobalCreateSubmit,
  buildGlobalPrimaryCreatePayload,
  buildLaneCreatePayload,
  canSubmitGlobalCreate,
  describeGlobalCreateDefaults,
  nextWorkspaceFromBoardMeta,
  shouldActivateTaskCard,
  submitGlobalCreate,
  workspaceFieldsForGlobalCreate,
} = fromModule;

const defaults = {
  loaded: true,
  resolvedDefaultAssignee: "cto",
  workspaceKind: "worktree",
  workspacePath: "C:/kanban/work",
};

describe("HermesKanbanCreateTask", () => {
  it("exports the same helpers from the browser bundle as from the module", () => {
    assert.deepEqual(Object.keys(fromModule).sort(), Object.keys(fromBundle).sort());
    assert.equal(typeof fromBundle.buildGlobalPrimaryCreatePayload, "function");
    assert.equal(path.basename(__filename), "create-task.test.js");
  });

  it("does not activate a task card from a nested checkbox keyboard event", () => {
    const card = {};
    const checkbox = {};
    assert.equal(shouldActivateTaskCard({ key: "Enter", target: card, currentTarget: card }), true);
    assert.equal(shouldActivateTaskCard({ key: " ", target: card, currentTarget: card }), true);
    assert.equal(shouldActivateTaskCard({ key: "Enter", target: checkbox, currentTarget: card }), false);
    assert.equal(shouldActivateTaskCard({ key: " ", target: checkbox, currentTarget: card }), false);
  });

  it("title-only global New task resolves configured default assignee and workspace", () => {
    const loading = describeGlobalCreateDefaults({
      loaded: false,
      resolvedDefaultAssignee: "",
      workspaceKind: "scratch",
      workspacePath: "",
    });
    assert.equal(loading.loaded, false);
    assert.match(String(loading.statusText), /load/i);

    const failed = describeGlobalCreateDefaults({
      loaded: false,
      error: true,
      resolvedDefaultAssignee: "",
      workspaceKind: "scratch",
      workspacePath: "",
    });
    assert.equal(failed.loaded, false);
    assert.match(failed.statusText, /could not load/i);

    const view = describeGlobalCreateDefaults(defaults);
    assert.equal(view.loaded, true);
    assert.equal(view.assignee, "cto");
    assert.equal(view.assigneeLabel, "cto (default)");
    assert.match(view.statusText, /cto/);
    assert.match(view.statusText, /worktree/);
    assert.match(view.statusText, /C:\/kanban\/work/);

    const body = buildGlobalPrimaryCreatePayload({ title: "Ship cache" }, defaults);
    assert.equal(body.title, "Ship cache");
    assert.equal(body.assignee, "cto");
    assert.equal(body.triage, false);
    assert.equal(body.workspace_kind, "worktree");
    assert.equal(body.workspace_path, "C:/kanban/work");
  });

  it("preserves deliberate unassigned, triage, and explicit overrides", () => {
    const parked = buildGlobalPrimaryCreatePayload(
      { title: "Park me", parked: true },
      defaults
    );
    assert.equal(parked.assignee, null);
    assert.equal(parked.triage, false);

    const unassigned = buildGlobalPrimaryCreatePayload(
      { title: "Hold", assignee: "" },
      defaults
    );
    assert.equal(unassigned.assignee, null);

    const triage = buildGlobalPrimaryCreatePayload(
      { title: "Idea", triage: true, assignee: null },
      defaults
    );
    assert.equal(triage.triage, true);
    assert.equal(triage.assignee, null);

    const override = buildGlobalPrimaryCreatePayload(
      {
        title: "Specialist",
        assignee: "productlead",
        workspaceKind: "dir",
        workspacePath: "/opt/job",
        priority: 3,
      },
      defaults
    );
    assert.equal(override.assignee, "productlead");
    assert.equal(override.workspace_kind, "dir");
    assert.equal(override.workspace_path, "/opt/job");
    assert.equal(override.priority, 3);
  });

  it("keeps per-lane create semantics, including triage-column unassigned", () => {
    const lane = buildLaneCreatePayload({
      title: "Lane card",
      columnName: "ready",
      assignee: "chief",
      workspaceKind: "scratch",
    });
    assert.equal(lane.assignee, "chief");
    assert.equal(lane.triage, false);
    assert.equal(lane.workspace_kind, undefined);

    const triageLane = buildLaneCreatePayload({
      title: "Rough idea",
      columnName: "triage",
      assignee: "  ",
    });
    assert.equal(triageLane.assignee, null);
    assert.equal(triageLane.triage, true);
  });

  it("after one successful POST closes the dialog and opens res.task.id exactly once", () => {
    const calls = [];
    const next = applySuccessfulGlobalCreate(
      { task: { id: "t_abc123", title: "Ship cache" }, warning: "no gateway is running" },
      {
        closeDialog() { calls.push("close"); },
        openTask(id) { calls.push(["open", id]); },
      }
    );
    assert.deepEqual(calls, ["close", ["open", "t_abc123"]]);
    assert.equal(next.applied, true);
    assert.equal(next.openTaskId, "t_abc123");
    assert.equal(next.warning, "no gateway is running");

    const missingCalls = [];
    assert.deepEqual(
      applySuccessfulGlobalCreate({}, {
        closeDialog() { missingCalls.push("close"); },
        openTask(id) { missingCalls.push(["open", id]); },
      }),
      { applied: false, openTaskId: null, warning: null }
    );
    assert.deepEqual(missingCalls, []);
  });

  it("keeps busy true until the returned createTask POST settles, blocks duplicates, and swallows rejection", async () => {
    let resolvePost;
    const createTask = () => new Promise((resolve) => {
      resolvePost = resolve;
    });
    const calls = [];
    const onSubmit = bindGlobalCreateSubmit(createTask, {
      closeDialog() { calls.push("close"); },
      openTask(id) { calls.push(["open", id]); },
    });
    const gate = { busy: false };

    const first = submitGlobalCreate(onSubmit, { title: "Ship cache" }, gate);
    assert.equal(gate.busy, true);

    await submitGlobalCreate(onSubmit, { title: "Ship cache" }, gate);
    assert.equal(gate.busy, true);

    let settled = false;
    first.then(() => { settled = true; });
    await Promise.resolve();
    assert.equal(settled, false);

    resolvePost({ task: { id: "t_abc123" } });
    await first;
    assert.equal(gate.busy, false);
    assert.deepEqual(calls, ["close", ["open", "t_abc123"]]);

    const failGate = { busy: false };
    await submitGlobalCreate(
      bindGlobalCreateSubmit(() => Promise.reject(new Error("network")), {
        closeDialog() { calls.push("close-fail"); },
        openTask() { calls.push("open-fail"); },
      }),
      { title: "Nope" },
      failGate
    );
    assert.equal(failGate.busy, false);
    assert.equal(calls.includes("close-fail"), false);
  });

  it("reacts to late board workspace defaults instead of sending snapshot scratch as an override", () => {
    const snapshot = { workspaceKind: "scratch", workspacePath: "" };
    const lateBoard = { default_workspace_kind: "worktree", default_workdir: "C:/kanban/work" };
    const form = nextWorkspaceFromBoardMeta(snapshot, lateBoard, false);
    assert.equal(form.workspaceKind, "worktree");
    assert.equal(form.workspacePath, "C:/kanban/work");

    const inherited = buildGlobalPrimaryCreatePayload(
      Object.assign({ title: "Ship cache" }, workspaceFieldsForGlobalCreate(form, false)),
      {
        loaded: true,
        resolvedDefaultAssignee: "cto",
        workspaceKind: form.workspaceKind,
        workspacePath: form.workspacePath,
      }
    );
    assert.equal(inherited.workspace_kind, "worktree");
    assert.equal(inherited.workspace_path, "C:/kanban/work");
    assert.equal(workspaceFieldsForGlobalCreate(form, false).workspaceKind, undefined);

    const chosen = nextWorkspaceFromBoardMeta(
      { workspaceKind: "dir", workspacePath: "/opt/job" },
      lateBoard,
      true
    );
    assert.equal(chosen.workspaceKind, "dir");
    assert.equal(chosen.workspacePath, "/opt/job");
    const override = buildGlobalPrimaryCreatePayload(
      Object.assign({ title: "Specialist" }, workspaceFieldsForGlobalCreate(chosen, true)),
      {
        loaded: true,
        resolvedDefaultAssignee: "cto",
        workspaceKind: "worktree",
        workspacePath: "C:/kanban/work",
      }
    );
    assert.equal(override.workspace_kind, "dir");
    assert.equal(override.workspace_path, "/opt/job");
  });

  it("blocks keyboard and form submission until defaults load successfully", () => {
    assert.equal(canSubmitGlobalCreate({ busy: false, defaultsLoaded: false, defaultsError: false, title: "Ship" }), false);
    assert.equal(canSubmitGlobalCreate({ busy: false, defaultsLoaded: true, defaultsError: true, title: "Ship" }), false);
    assert.equal(canSubmitGlobalCreate({ busy: false, defaultsLoaded: true, defaultsError: false, title: "Ship" }), true);
    assert.equal(canSubmitGlobalCreate({ busy: true, defaultsLoaded: true, defaultsError: false, title: "Ship" }), false);
    assert.equal(canSubmitGlobalCreate({ busy: false, defaultsLoaded: true, defaultsError: false, title: "  " }), false);
  });

  it("gives the global create modal dialog semantics, labelled controls, and focus containment", () => {
    const bundle = fs.readFileSync(path.join(__dirname, "dist", "index.js"), "utf8");
    assert.match(bundle, /role: "dialog"/);
    assert.match(bundle, /"aria-modal": true/);
    assert.match(bundle, /"aria-labelledby": "hermes-kanban-global-create-title"/);
    assert.match(bundle, /id: "hermes-kanban-global-create-title-input"/);
    assert.match(bundle, /htmlFor: htmlFor/);
    assert.match(bundle, /fieldLabel\(tx\(t, "taskTitleLabel", "Title"\), null, "hermes-kanban-global-create-title-input"\)/);
    assert.match(bundle, /querySelectorAll\(FOCUSABLE_SELECTOR\)/);
    assert.match(bundle, /previousFocus\.focus\(\)/);
  });
});
