const KEY='avicore_audit_logs';

export function addAudit(action,detail){
 const logs=JSON.parse(localStorage.getItem(KEY)||'[]');
 logs.unshift({
  id:Date.now(),
  action,
  detail,
  user:'ADMIN',
  time:new Date().toISOString()
 });
 localStorage.setItem(KEY,JSON.stringify(logs));
}

export function getAudit(){
 return JSON.parse(localStorage.getItem(KEY)||'[]');
}
