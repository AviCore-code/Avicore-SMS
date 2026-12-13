export const WORKFLOW_STATES = Object.freeze([
  "GATEKEEPER_REVIEW", "INVESTIGATION", "CAPA", "EFFECTIVENESS_CHECK", "CLOSED"
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  GATEKEEPER_REVIEW: ["INVESTIGATION", "CLOSED"],
  INVESTIGATION: ["CAPA"],
  CAPA: ["EFFECTIVENESS_CHECK"],
  EFFECTIVENESS_CHECK: ["CAPA", "CLOSED"],
  CLOSED: []
});

export function isKnownWorkflowState(status) { return WORKFLOW_STATES.includes(status); }
export function canTransition(fromStatus, toStatus) { return Boolean(ALLOWED_TRANSITIONS[fromStatus]?.includes(toStatus)); }
export function assertTransition(fromStatus, toStatus) {
  if (!isKnownWorkflowState(fromStatus)) throw new Error(`Unknown workflow status: ${fromStatus}`);
  if (!isKnownWorkflowState(toStatus)) throw new Error(`Unknown workflow status: ${toStatus}`);
  if (!canTransition(fromStatus, toStatus)) throw new Error(`Invalid workflow transition: ${fromStatus} -> ${toStatus}`);
}
export function areAllCapaActionsComplete(actions) {
  return Array.isArray(actions) && actions.length > 0 && actions.every((action) => action.status === "COMPLETED");
}
