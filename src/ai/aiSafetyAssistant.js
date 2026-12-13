export function translateSafetyReportThai(text){
 return {
  english:
   `Safety report summary: ${text}`,
  suggestion:
   "Review operational condition, identify contributing factors and define corrective action.",
  category:
   "Flight Operations"
 };
}

export function suggestRisk(data){

 if(data.includes("fire") || data.includes("smoke"))
  return "HIGH";

 if(data.includes("delay") || data.includes("minor"))
  return "MEDIUM";

 return "LOW";
}
