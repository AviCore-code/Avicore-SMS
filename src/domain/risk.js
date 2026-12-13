export const RISK_LEVELS = Object.freeze({ LOW: "LOW", MEDIUM: "MEDIUM", HIGH: "HIGH" });

export function normalizeRiskValue(value, fieldName = "risk value") {
  const score = Number(value);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new RangeError(`${fieldName} must be an integer from 1 to 5.`);
  }
  return score;
}

export function calculateRiskScore(likelihood, severity) {
  return normalizeRiskValue(likelihood, "likelihood") * normalizeRiskValue(severity, "severity");
}

export function getRiskLevel(score) {
  const value = Number(score);
  if (!Number.isFinite(value) || value < 1 || value > 25) {
    throw new RangeError("risk score must be between 1 and 25.");
  }
  if (value >= 15) return RISK_LEVELS.HIGH;
  if (value >= 8) return RISK_LEVELS.MEDIUM;
  return RISK_LEVELS.LOW;
}

export function assessRisk(likelihood, severity) {
  const score = calculateRiskScore(likelihood, severity);
  return { score, level: getRiskLevel(score) };
}
