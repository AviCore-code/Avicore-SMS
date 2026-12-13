export async function sendGateKeeperEmail(report){

 console.log({
  to:"gatekeeper@company.com",
  subject:`New Safety Report ${report.report_no}`,
  body:
  "New report requires Gate Keeper review."
 });

}
