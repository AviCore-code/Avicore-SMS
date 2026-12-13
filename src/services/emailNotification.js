export async function notifyGateKeeper(report){

return {
 status:"QUEUED",
 recipient:"gatekeeper@company.com",
 subject:`New Safety Report ${report.report_no}`
}

}
