import { assessRisk } from "../domain/risk.js";

const likelihoodScore = {
  Rare: 1,
  Unlikely: 2,
  Possible: 3,
  Likely: 4,
  "Almost Certain": 5
};

const severityScore = {
  Negligible: 1,
  Minor: 2,
  Moderate: 3,
  Major: 4,
  Catastrophic: 5
};

export function calculateRisk(likelihood, severity) {
  return assessRisk(likelihoodScore[likelihood] || 1, severityScore[severity] || 1).level;
}
