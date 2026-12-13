export const likelihood=[
'Rare','Unlikely','Possible','Likely','Almost Certain'
];

export const severity=[
'Negligible','Minor','Moderate','Major','Catastrophic'
];

import { assessRisk } from "../domain/risk.js";

export function calculateRisk(l,s){
 return assessRisk(likelihood.indexOf(l)+1,severity.indexOf(s)+1).level;
}
