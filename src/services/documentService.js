import { supabase } from "../lib/supabase.js";

const BUCKET = "controlled-documents";

const DOCUMENT_SELECT = [
  "id,document_no,title,description,folder_id,requires_acknowledgement,status,current_revision_id,created_at,updated_at",
  "folder:document_folders(id,name,requires_acknowledgement)",
  "audience:document_audience(kind,value)",
  "current:document_revisions!documents_current_revision_fk(id,revision_no,file_path,file_name,file_size,mime_type,valid_from,expires_on,change_summary,uploaded_at,moc_change_id)",
  "revisions:document_revisions!document_revisions_document_id_fkey(id,revision_no,file_path,file_name,file_size,valid_from,expires_on,change_summary,uploaded_at,moc_change_id)"
].join(",");

async function currentUserId() {
  const { data } = await supabase.auth.getUser();
  return data?.user?.id || null;
}

export function safeFileName(name) {
  return String(name || "document").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "document";
}

export async function listFolders() {
  const { data, error } = await supabase.from("document_folders").select("id,name,parent_id,requires_acknowledgement,sort_order").order("sort_order").order("name");
  if (error) throw error;
  return data || [];
}

export async function addFolder({ name, parent_id, requires_acknowledgement }) {
  const { error } = await supabase.from("document_folders").insert({ name: name.trim(), parent_id: parent_id || null, requires_acknowledgement: Boolean(requires_acknowledgement) });
  if (error) throw error;
}

export async function listDocuments() {
  const { data, error } = await supabase.from("documents").select(DOCUMENT_SELECT).order("document_no");
  if (error) throw error;
  return (data || []).map((d) => ({ ...d, revisions: [...(d.revisions || [])].sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at))) }));
}

export async function listMyAcknowledgements() {
  const userId = await currentUserId();
  if (!userId) return [];
  const { data, error } = await supabase.from("document_acknowledgements").select("revision_id,acknowledged_at").eq("user_id", userId);
  if (error) throw error;
  return data || [];
}

export async function listRevisionAcknowledgements(revisionId) {
  const { data, error } = await supabase.from("document_acknowledgements").select("user_id,acknowledged_at").eq("revision_id", revisionId);
  if (error) throw error;
  return data || [];
}

export async function acknowledgeRevision(revisionId) {
  const { error } = await supabase.from("document_acknowledgements").insert({ revision_id: revisionId });
  if (error) throw error;
}

async function replaceAudience(documentId, audience) {
  const { error: delError } = await supabase.from("document_audience").delete().eq("document_id", documentId);
  if (delError) throw delError;
  const rows = audience.map((a) => ({ document_id: documentId, kind: a.kind, value: a.kind === "ALL" ? null : a.value }));
  if (rows.length) {
    const { error } = await supabase.from("document_audience").insert(rows);
    if (error) throw error;
  }
}

export async function createDocument({ title, description, folder_id, requires_acknowledgement, audience }) {
  const { data, error } = await supabase.from("documents")
    .insert({ title: title.trim(), description: description?.trim() || null, folder_id, requires_acknowledgement: Boolean(requires_acknowledgement) })
    .select("id").single();
  if (error) throw error;
  await replaceAudience(data.id, audience);
  return data.id;
}

export async function updateDocument(id, { title, description, folder_id, requires_acknowledgement, audience }) {
  const { error } = await supabase.from("documents")
    .update({ title: title.trim(), description: description?.trim() || null, folder_id, requires_acknowledgement: Boolean(requires_acknowledgement), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  await replaceAudience(id, audience);
}

export async function setDocumentStatus(id, status) {
  const { error } = await supabase.from("documents").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

// Upload the file first, then record the revision; the database makes it the current revision.
export async function uploadRevision(documentId, form, file) {
  const path = `${documentId}/${Date.now()}-${safeFileName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (uploadError) throw uploadError;
  const { error } = await supabase.from("document_revisions").insert({
    document_id: documentId,
    revision_no: form.revision_no.trim(),
    file_path: path,
    file_name: file.name,
    file_size: file.size,
    mime_type: file.type || null,
    valid_from: form.valid_from,
    expires_on: form.expires_on || null,
    change_summary: form.change_summary?.trim() || null,
    moc_change_id: form.moc_change_id || null
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
}

export async function openRevisionFile(filePath) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(filePath, 600);
  if (error) throw error;
  window.open(data.signedUrl, "_blank", "noopener");
}

export async function listPeople() {
  const { data, error } = await supabase.from("profiles").select("id,full_name,email,department,role").eq("is_active", true).order("full_name");
  if (error) throw error;
  return data || [];
}

export async function listMocChanges() {
  const { data, error } = await supabase.from("moc_changes").select("id,moc_no,title,status").order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listRevisionsForChange(mocChangeId) {
  const { data, error } = await supabase.from("document_revisions")
    .select("id,revision_no,valid_from,document:documents!document_revisions_document_id_fkey(id,document_no,title)")
    .eq("moc_change_id", mocChangeId)
    .order("uploaded_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
