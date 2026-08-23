/**
 * Browser Kanban create-task helpers.
 *
 * Dual-environment: Node tests `require` this file; the dashboard IIFE copies
 * the same factory so title-only Global New task cannot silently drop the
 * configured default assignee / workspace.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.HermesKanbanCreateTask = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function appendCreateExtras(body, input) {
    var extras = input || {};
    if (extras.body) body.body = extras.body;
    if (extras.priority) body.priority = Number(extras.priority) || 0;
    if (extras.parents && extras.parents.length) body.parents = extras.parents.slice();
    if (extras.skills && extras.skills.length) body.skills = extras.skills.slice();
    if (extras.workspaceKind && extras.workspaceKind !== "scratch") {
      body.workspace_kind = extras.workspaceKind;
    }
    if (extras.workspacePath) body.workspace_path = extras.workspacePath;
    if (extras.goalMode) {
      body.goal_mode = true;
      if (extras.goalMaxTurns) body.goal_max_turns = extras.goalMaxTurns;
    }
    if (extras.modelOverride) body.model_override = extras.modelOverride;
    if (extras.providerOverride) body.provider_override = extras.providerOverride;
    if (extras.reasoningEffort) body.reasoning_effort = extras.reasoningEffort;
    return body;
  }

  function describeGlobalCreateDefaults(input) {
    var loaded = !!(input && input.loaded);
    var assignee = String((input && input.resolvedDefaultAssignee) || "default");
    var workspaceKind = (input && input.workspaceKind) || "scratch";
    var workspacePath = String((input && input.workspacePath) || "");
    var assigneeLabel = assignee + " (default)";
    var statusText = input && input.error
      ? "Could not load dispatch defaults. Close and retry."
      : loaded
        ? ("Defaults: " + assignee + " · " + workspaceKind + (workspacePath ? " · " + workspacePath : ""))
        : "Loading board defaults…";
    return {
      loaded: loaded,
      assignee: assignee,
      assigneeLabel: assigneeLabel,
      statusText: statusText,
      workspaceKind: workspaceKind,
      workspacePath: workspacePath,
    };
  }

  function buildGlobalPrimaryCreatePayload(input, defaults) {
    var title = String((input && input.title) || "").trim();
    if (!title) return null;
    var resolved = describeGlobalCreateDefaults(defaults || {});
    var parked = !!(input && input.parked);
    var triage = !!(input && input.triage);
    var explicitAssignee = input && Object.prototype.hasOwnProperty.call(input, "assignee");
    var assignee;
    if (parked) {
      assignee = null;
    } else if (explicitAssignee) {
      var raw = input.assignee;
      assignee = raw == null || String(raw).trim() === "" ? null : String(raw).trim();
    } else {
      assignee = resolved.assignee || null;
    }
    var workspaceKind = (input && input.workspaceKind) || resolved.workspaceKind;
    var workspacePath = (input && input.workspacePath) || resolved.workspacePath;
    var body = {
      title: title,
      assignee: assignee,
      triage: triage,
    };
    return appendCreateExtras(body, {
      body: input && input.body,
      priority: input && input.priority,
      parents: input && input.parents,
      skills: input && input.skills,
      workspaceKind: workspaceKind,
      workspacePath: workspacePath,
      goalMode: input && input.goalMode,
      goalMaxTurns: input && input.goalMaxTurns,
      modelOverride: input && input.modelOverride,
      providerOverride: input && input.providerOverride,
      reasoningEffort: input && input.reasoningEffort,
    });
  }

  function buildLaneCreatePayload(input) {
    var title = String((input && input.title) || "").trim();
    if (!title) return null;
    var columnName = (input && input.columnName) || "";
    var assigneeRaw = input && input.assignee;
    var body = {
      title: title,
      assignee: assigneeRaw == null || String(assigneeRaw).trim() === "" ? null : String(assigneeRaw).trim(),
      priority: Number((input && input.priority) || 0) || 0,
      triage: columnName === "triage",
    };
    return appendCreateExtras(body, input);
  }

  function shouldActivateTaskCard(event) {
    return !!(
      event &&
      event.target === event.currentTarget &&
      (event.key === "Enter" || event.key === " ")
    );
  }

  function applySuccessfulGlobalCreate(res, actions) {
    var task = res && res.task;
    var id = task && task.id ? String(task.id) : null;
    var warning = (res && res.warning) ? res.warning : null;
    if (!id) return { applied: false, openTaskId: null, warning: warning };
    actions.closeDialog();
    actions.openTask(id);
    return { applied: true, openTaskId: id, warning: warning };
  }

  function bindGlobalCreateSubmit(createTask, actions) {
    return function (body) {
      return createTask(body).then(function (res) {
        return applySuccessfulGlobalCreate(res, actions);
      });
    };
  }

  function submitGlobalCreate(onSubmit, body, gate) {
    if (!gate || gate.busy) return Promise.resolve();
    gate.busy = true;
    if (typeof gate.onBusy === "function") gate.onBusy(true);
    return Promise.resolve().then(function () {
      return onSubmit(body);
    }).catch(function () {
      /* existing banner / fetch error UI */
    }).then(function () {
      gate.busy = false;
      if (typeof gate.onBusy === "function") gate.onBusy(false);
    });
  }

  function canSubmitGlobalCreate(input) {
    return !!(
      input &&
      !input.busy &&
      input.defaultsLoaded &&
      !input.defaultsError &&
      String(input.title || "").trim()
    );
  }

  function nextWorkspaceFromBoardMeta(form, boardMeta, userTouchedWorkspace) {
    if (userTouchedWorkspace) {
      return {
        workspaceKind: (form && form.workspaceKind) || "scratch",
        workspacePath: String((form && form.workspacePath) || ""),
      };
    }
    return {
      workspaceKind: (boardMeta && boardMeta.default_workspace_kind) || "scratch",
      workspacePath: String((boardMeta && boardMeta.default_workdir) || ""),
    };
  }

  function workspaceFieldsForGlobalCreate(form, userTouchedWorkspace) {
    if (!userTouchedWorkspace) return {};
    var out = {};
    if (form && form.workspaceKind) out.workspaceKind = form.workspaceKind;
    if (form && form.workspacePath) out.workspacePath = form.workspacePath;
    return out;
  }

  return {
    applySuccessfulGlobalCreate: applySuccessfulGlobalCreate,
    bindGlobalCreateSubmit: bindGlobalCreateSubmit,
    buildGlobalPrimaryCreatePayload: buildGlobalPrimaryCreatePayload,
    buildLaneCreatePayload: buildLaneCreatePayload,
    canSubmitGlobalCreate: canSubmitGlobalCreate,
    describeGlobalCreateDefaults: describeGlobalCreateDefaults,
    nextWorkspaceFromBoardMeta: nextWorkspaceFromBoardMeta,
    shouldActivateTaskCard: shouldActivateTaskCard,
    submitGlobalCreate: submitGlobalCreate,
    workspaceFieldsForGlobalCreate: workspaceFieldsForGlobalCreate,
  };
});
