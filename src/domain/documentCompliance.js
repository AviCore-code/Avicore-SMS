export function isAcknowledgementOverdue(dueDate, acknowledgedAt, now = new Date()) {
  if (!dueDate || acknowledgedAt) return false;
  const deadline = new Date(`${dueDate}T23:59:59.999`);
  return !Number.isNaN(deadline.getTime()) && deadline.getTime() < now.getTime();
}

export function summarizeCompliance(assignments = [], dueDate, now = new Date()) {
  return assignments.reduce((summary, assignment) => {
    summary.total += 1;
    if (assignment.acknowledged_at) summary.acknowledged += 1;
    else {
      summary.pending += 1;
      if (isAcknowledgementOverdue(dueDate, null, now)) summary.overdue += 1;
    }
    return summary;
  }, { total: 0, acknowledged: 0, pending: 0, overdue: 0 });
}

export function normalizeApplicableDepartments(departments = []) {
  return [...new Set(departments.map((item) => String(item || "").trim()).filter(Boolean))];
}
