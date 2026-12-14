// Domain logic for Management of Change (MOC).
//
// A change request is raised, classified, risk assessed, approved by a designated
// approver, implemented through a task checklist, and closed after a post-implementation
// effectiveness review. The safety risk of the change is assessed in the Risk Assessment
// module: an assessment is linked to the change by risk_assessments.source_moc_id.
//
// Workflow (must match supabase/v7_12_moc.sql):
//   DRAFT -> RISK_ASSESSMENT -> PENDING_APPROVAL -> IMPLEMENTATION -> POST_REVIEW -> CLOSED
//   PENDING_APPROVAL -> RISK_ASSESSMENT   (approver sends it back, reason required)
//   PENDING_APPROVAL -> REJECTED          (approver, reason required)
//   POST_REVIEW -> IMPLEMENTATION         (change not effective yet, reason required)
//   DRAFT / RISK_ASSESSMENT -> CANCELLED  (safety manager, reason required)

export const MOC_STATUSES = Object.freeze(["DRAFT", "RISK_ASSESSMENT", "PENDING_APPROVAL", "IMPLEMENTATION", "POST_REVIEW", "CLOSED", "REJECTED", "CANCELLED"]);

export const MOC_STATUS_LABELS = Object.freeze({
  DRAFT: "Draft",
  RISK_ASSESSMENT: "Risk assessment",
  PENDING_APPROVAL: "Awaiting approval",
  IMPLEMENTATION: "Implementation",
  POST_REVIEW: "Post-implementation review",
  CLOSED: "Closed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled"
});

export const MOC_CLOSED_STATUSES = Object.freeze(["CLOSED", "REJECTED", "CANCELLED"]);

const MOC_TRANSITIONS = Object.freeze({
  DRAFT: ["RISK_ASSESSMENT", "CANCELLED"],
  RISK_ASSESSMENT: ["PENDING_APPROVAL", "CANCELLED"],
  PENDING_APPROVAL: ["IMPLEMENTATION", "RISK_ASSESSMENT", "REJECTED"],
  IMPLEMENTATION: ["POST_REVIEW"],
  POST_REVIEW: ["CLOSED", "IMPLEMENTATION"],
  CLOSED: [],
  REJECTED: [],
  CANCELLED: []
});

export const TASK_STATUSES = Object.freeze(["OPEN", "DONE", "NOT_APPLICABLE"]);
export const TASK_STATUS_LABELS = Object.freeze({ OPEN: "Open", DONE: "Done", NOT_APPLICABLE: "Not applicable" });

// Change types and the template checklist each one starts with. The checklist is a
// starting point: tasks can be added, removed or marked not applicable.
export const CHANGE_TYPES = Object.freeze({
  OPERATIONAL: {
    label: "Operational (routes, procedures, bases, customers)",
    tasks: [
      ["Update Operations Manual / SOPs", "Flight Operations"],
      ["Brief and train affected crew", "Training"],
      ["Check regulatory notification or approval needed (CAAT)", "Compliance"],
      ["Update emergency response arrangements", "Safety"]
    ]
  },
  TECHNICAL: {
    label: "Technical (aircraft type, modification, equipment, tooling)",
    tasks: [
      ["Engineering assessment of the change", "Engineering"],
      ["Update maintenance programme and task cards", "Engineering"],
      ["Confirm spares, tooling and test equipment", "Maintenance"],
      ["Train and authorise maintenance staff", "Training"],
      ["Check regulatory approval needed (CAAT)", "Compliance"]
    ]
  },
  ORGANISATIONAL: {
    label: "Organisational (structure, nominated persons, outsourcing)",
    tasks: [
      ["Update organisation chart and responsibilities", "Management"],
      ["Notify CAAT of nominated person / organisation changes", "Compliance"],
      ["Hand over duties and records", "Management"],
      ["Communicate the change to all staff", "Safety"]
    ]
  },
  REGULATORY: {
    label: "Regulatory (new or amended requirement)",
    tasks: [
      ["Gap analysis against the new requirement", "Compliance"],
      ["Amend manuals and procedures", "Compliance"],
      ["Update compliance list", "Quality"],
      ["Brief affected staff", "Training"]
    ]
  },
  FACILITY: {
    label: "Facility / infrastructure (hangar, helideck, IT systems)",
    tasks: [
      ["Site and safety inspection of the facility", "Safety"],
      ["Update facility and fire / emergency procedures", "Safety"],
      ["Confirm IT and data continuity", "IT"]
    ]
  }
});

export const MANAGER_ROLES = Object.freeze(["admin", "safety_manager"]);

export function isMocManager(role) {
  return MANAGER_ROLES.includes(String(role || "").trim().toLowerCase());
}

export function canMocTransition(from, to) {
  return Boolean(MOC_TRANSITIONS[from]?.includes(to));
}

/** Tasks a new change of this type starts with: [{ title, department }]. */
export function templateTasks(changeType) {
  return (CHANGE_TYPES[changeType]?.tasks || []).map(([title, department]) => ({ title, department }));
}

function text(value) {
  return String(value ?? "").trim();
}

/**
 * Where the change stands on its safety risk assessment.
 * `assessments` are the risk assessments linked to this change.
 */
export function riskAssessmentState(change, assessments) {
  if (change.safety_impact === false) return { ready: Boolean(text(change.no_impact_justification)), reason: "Justify why the change has no safety impact." };
  if (change.safety_impact !== true) return { ready: false, reason: "Decide whether the change affects safety." };
  const linked = assessments || [];
  if (!linked.length) return { ready: false, reason: "Link an approved risk assessment to this change." };
  if (linked.some((a) => a.status !== "APPROVED")) return { ready: false, reason: "Every linked risk assessment must be approved first." };
  return { ready: true, reason: "" };
}

/**
 * Checks whether the change may move to `to`.
 * Returns { allowed, reason }.
 */
export function checkMocTransition({ change, tasks, assessments, to, role, userId, input = {} }) {
  if (!canMocTransition(change.status, to)) {
    return { allowed: false, reason: `Cannot move a change from ${change.status} to ${to}.` };
  }
  const manager = isMocManager(role);
  const admin = String(role || "").trim().toLowerCase() === "admin";
  const approver = Boolean(userId) && change.approver_id === userId;
  const owner = Boolean(userId) && change.owner_id === userId;
  const list = tasks || [];

  if (change.status === "PENDING_APPROVAL") {
    if (!approver && !admin) return { allowed: false, reason: "Only the designated approver can decide on this change." };
  } else if (change.status === "IMPLEMENTATION") {
    if (!manager && !owner) return { allowed: false, reason: "Only the change owner or a safety manager can complete implementation." };
  } else if (!manager) {
    return { allowed: false, reason: "Only a safety manager or admin can move this change." };
  }

  if (change.status === "DRAFT" && to === "RISK_ASSESSMENT") {
    for (const [field, label] of [["title", "a title"], ["description", "a description"], ["reason", "the reason for the change"]]) {
      if (!text(change[field])) return { allowed: false, reason: `Give ${label}.` };
    }
    if (!change.owner_id) return { allowed: false, reason: "Assign a change owner." };
    if (!change.planned_date) return { allowed: false, reason: "Set the planned implementation date." };
  }

  if (to === "PENDING_APPROVAL") {
    const risk = riskAssessmentState(change, assessments);
    if (!risk.ready) return { allowed: false, reason: risk.reason };
    if (!list.length) return { allowed: false, reason: "Add the implementation tasks." };
    if (!change.approver_id) return { allowed: false, reason: "Assign the approver." };
  }

  if (to === "POST_REVIEW") {
    if (list.some((t) => t.status === "OPEN")) return { allowed: false, reason: "Every task must be done or marked not applicable." };
  }

  if (to === "CLOSED" && !text(input.effectiveness_note)) {
    return { allowed: false, reason: "Record the post-implementation review: was the change effective and safe?" };
  }

  const needsReason = ["REJECTED", "CANCELLED"].includes(to)
    || (change.status === "PENDING_APPROVAL" && to === "RISK_ASSESSMENT")
    || (change.status === "POST_REVIEW" && to === "IMPLEMENTATION");
  if (needsReason && !text(input.comment)) return { allowed: false, reason: "Give a reason." };

  return { allowed: true, reason: "" };
}

/** Whether this user may move the task to `to`. */
export function checkTaskTransition({ task, change, to, role, userId, input = {} }) {
  if (task.status === to) return { allowed: false, reason: "The task is already in that state." };
  if (change.status !== "IMPLEMENTATION") return { allowed: false, reason: "Tasks are completed during implementation." };
  const manager = isMocManager(role);
  const owner = Boolean(userId) && change.owner_id === userId;
  const assignee = Boolean(userId) && task.assignee_id === userId;
  if (to === "DONE") {
    if (!manager && !owner && !assignee) return { allowed: false, reason: "Only the assignee, change owner or a safety manager can complete this task." };
  } else if (to === "NOT_APPLICABLE") {
    if (!manager && !owner) return { allowed: false, reason: "Only the change owner or a safety manager can mark a task not applicable." };
  } else if (to === "OPEN") {
    if (!manager && !owner) return { allowed: false, reason: "Only the change owner or a safety manager can reopen a task." };
  } else {
    return { allowed: false, reason: `Unknown task status ${to}.` };
  }
  if (to !== "OPEN" && !text(input.completion_note)) return { allowed: false, reason: "Add a note on what was done." };
  return { allowed: true, reason: "" };
}

/** Tasks may be added or removed while the change is being prepared or implemented. */
export function canEditTasks(change, role, userId) {
  if (!["DRAFT", "RISK_ASSESSMENT", "IMPLEMENTATION"].includes(change.status)) return false;
  return isMocManager(role) || (Boolean(userId) && (change.owner_id === userId || (change.status === "DRAFT" && change.created_by === userId)));
}

function overdue(date, now) {
  if (!date) return false;
  const due = new Date(`${date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}

export function isTaskOverdue(task, now = new Date()) {
  return task.status === "OPEN" && overdue(task.due_date, now);
}

/** Planned date passed and the change is not implemented yet. */
export function isChangeOverdue(change, now = new Date()) {
  return ["DRAFT", "RISK_ASSESSMENT", "PENDING_APPROVAL", "IMPLEMENTATION"].includes(change.status) && overdue(change.planned_date, now);
}
