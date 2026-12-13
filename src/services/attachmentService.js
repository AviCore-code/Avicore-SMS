import { supabase } from "../lib/supabase.js";

export async function uploadAttachment(reportId, file) {
  const safeName = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `${reportId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("safety-attachments")
    .upload(path, file);

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage
    .from("safety-attachments")
    .getPublicUrl(path);

  const { error: insertError } = await supabase.from("attachments").insert({
    report_id: reportId,
    file_name: file.name,
    storage_path: path,
    file_url: urlData.publicUrl
  });

  if (insertError) throw insertError;
}
