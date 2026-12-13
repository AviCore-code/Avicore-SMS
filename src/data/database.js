const DB_KEY = "avicore_sms_database";

const defaultDB = {
  reports: [],
  auditLogs: [],
  users: [
    {
      id: 1,
      name: "Administrator",
      role: "ADMIN"
    }
  ]
};

export function loadDB(){
  const data = localStorage.getItem(DB_KEY);
  if(!data){
    localStorage.setItem(DB_KEY, JSON.stringify(defaultDB));
    return structuredClone(defaultDB);
  }

  try{
    return JSON.parse(data);
  }catch{
    localStorage.setItem(DB_KEY, JSON.stringify(defaultDB));
    return structuredClone(defaultDB);
  }
}

export function saveDB(data){
  localStorage.setItem(DB_KEY, JSON.stringify(data));
}

export function clearDB(){
  localStorage.removeItem(DB_KEY);
}
