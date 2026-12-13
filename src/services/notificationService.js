export function notifyGateKeeper(report){
 console.log(
  "EMAIL NOTIFICATION",
  {
   to:"gatekeeper@avicore.com",
   subject:`New Safety Report ${report.report_no}`,
   message:"Please review new safety report"
  }
 );
}
