import { supabase } from "../lib/supabase.js";

export async function listModuleRecords(moduleType){
  const {data,error}=await supabase.from("module_records").select("*").eq("module_type",moduleType).order("created_at",{ascending:false});
  if(error) throw error; return data||[];
}
export async function createModuleRecord(moduleType,payload){
  const {data:userData,error:userError}=await supabase.auth.getUser(); if(userError) throw userError;
  const {data,error}=await supabase.from("module_records").insert({module_type:moduleType,title:payload.title.trim(),description:payload.description?.trim()||null,owner_name:payload.owner_name?.trim()||null,due_date:payload.due_date||null,status:"OPEN",created_by:userData?.user?.id||null,data:payload.data||{}}).select("*").single();
  if(error) throw error; return data;
}
export async function updateModuleRecordStatus(id,status){
  const {data,error}=await supabase.from("module_records").update({status}).eq("id",id).select("*").single();
  if(error) throw error; return data;
}

