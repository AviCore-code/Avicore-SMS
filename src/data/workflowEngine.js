export { WORKFLOW_STATES } from "../domain/workflow.js";
import { WORKFLOW_STATES } from "../domain/workflow.js";

export function nextState(current){
 const i=WORKFLOW_STATES.indexOf(current);
 return i>=0 && i<WORKFLOW_STATES.length-1
 ? WORKFLOW_STATES[i+1]
 : current;
}

export function labelState(value){
 return value.replaceAll('_',' ');
}
