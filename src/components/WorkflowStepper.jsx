const steps = [
  ["GATEKEEPER_REVIEW", "Gate Keeper"],
  ["INVESTIGATION", "Investigation"],
  ["CAPA", "CAPA"],
  ["EFFECTIVENESS_CHECK", "Effectiveness"],
  ["CLOSED", "Closed"]
];

export default function WorkflowStepper({ status }) {
  const index = steps.findIndex(([key]) => key === status);
  return <div className="workflow-stepper">{steps.map(([key,label],i)=><div key={key} className={`workflow-step ${i < index ? "done" : i === index ? "current" : ""}`}><span>{i+1}</span><small>{label}</small></div>)}</div>;
}
