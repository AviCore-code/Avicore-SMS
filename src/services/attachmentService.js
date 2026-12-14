import { supabase } from "../lib/supabase.js";

const BUCKET = "safety-attachments";

// Files are private: they are stored under "<report id>/" and opened with a
// short-lived signed link, so only people allowed to see the report can open them.
export async function uploadAttachment(reportId, file) {
  const safeName = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `${reportId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (uploadError) throw uploadError;

  const { error: insertError } = await supabase.from("attachments").insert({
    report_id: reportId,
    file_name: file.name,
    storage_path: path,
    file_url: null
  });

  if (insertError) throw insertError;
}

export async function openAttachment(storagePath) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 600);
  if (error) throw error;
  window.open(data.signedUrl, "_blank", "noopener");
}
