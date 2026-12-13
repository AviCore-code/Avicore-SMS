import { supabase } from "../lib/supabase.js";
import { normalizeApplicableDepartments } from "../domain/documentCompliance.js";

export const DOCUMENT_DEPARTMENTS = [
  "All Departments",
  "Flight Operations",
  "Engineering",
  "Human Resources",
  "Ground Operations",
  "Safety",
  "Quality",
];

export const DOCUMENT_CATEGORIES = ["Manual", "Policy", "Procedure", "Form", "Notice"];

export function safeFileName(name) {
  return String(name || "document")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "document";
}

export async function listDocuments() {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  const { data, error } = await supabase
    .from("documents")
    .select("id,document_code,title,department,category,description,status,current_revision_id,document_revisions(id,revision_no,effective_date,review_due_date,file_name,file_path,mime_type,change_summary,requires_acknowledgement,acknowledgement_due_date,published_at,document_revision_departments(department)),document_acknowledgements(revision_id,user_id,read_at,acknowledged_at)")
    .eq("status", "PUBLISHED")
    .order("updated_at", { ascending: false });
  if (error) throw error;

  return (data || []).map((document) => ({
    ...document,
    revision: (document.document_revisions || []).find((item) => item.id === document.current_revision_id) || null,
    acknowledgement: (document.document_acknowledgements || []).find((item) => item.revision_id === document.current_revision_id && item.user_id === userId) || null,
  }));
}

export async function getRevisionCompliance(revisionId) {
  const [{ data: assignments, error: assignmentError }, { data: acknowledgements, error: acknowledgementError }] = await Promise.all([
    supabase
      .from("document_revision_assignments")
      .select("user_id,assignee_name,department,assigned_at,last_reminded_at,reminder_count")
      .eq("revision_id", revisionId)
      .order("department")
      .order("assigned_at"),
    supabase
      .from("document_acknowledgements")
      .select("user_id,read_at,acknowledged_at")
      .eq("revision_id", revisionId),
  ]);
  if (assignmentError) throw assignmentError;
  if (acknowledgementError) throw acknowledgementError;
  const acknowledgementByUser = new Map((acknowledgements || []).map((item) => [item.user_id, item]));
  return (assignments || []).map((assignment) => ({
    ...assignment,
    ...(acknowledgementByUser.get(assignment.user_id) || { read_at: null, acknowledged_at: null }),
  }));
}

export async function sendRevisionReminders(revisionId) {
  const { data, error } = await supabase.rpc("remind_document_revision", { target_revision_id: revisionId });
  if (error) throw error;
  return Number(data || 0);
}

export async function openDocument(controlledDocument) {
  const revision = controlledDocument.revision;
  if (!revision?.file_path) throw new Error("ไม่พบไฟล์เอกสาร");
  const { data, error } = await supabase.storage.from("controlled-documents").createSignedUrl(revision.file_path, 300);
  if (error) throw error;
  const { error: readError } = await supabase.from("document_acknowledgements").upsert({
    revision_id: revision.id,
    user_id: (await supabase.auth.getUser()).data.user?.id,
    read_at: new Date().toISOString(),
  }, { onConflict: "revision_id,user_id", ignoreDuplicates: false });
  if (readError) throw readError;
  const link = document.createElement("a");
  link.href = data.signedUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.click();
}

export async function acknowledgeDocument(revisionId) {
  const { data: authData } = await supabase.auth.getUser();
  const now = new Date().toISOString();
  const { error } = await supabase.from("document_acknowledgements").upsert({
    revision_id: revisionId,
    user_id: authData.user?.id,
    read_at: now,
    acknowledged_at: now,
  }, { onConflict: "revision_id,user_id" });
  if (error) throw error;
}

export async function publishDocumentRevision(form, file) {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw authError || new Error("กรุณาเข้าสู่ระบบใหม่");

  const applicableDepartments = normalizeApplicableDepartments(form.applicableDepartments);
  if (!applicableDepartments.length) throw new Error("กรุณาเลือกอย่างน้อยหนึ่งแผนกที่ต้องรับทราบ");
  if (!form.acknowledgementDueDate) throw new Error("กรุณากำหนดวันครบกำหนดรับทราบ");

  const documentPayload = {
    document_code: form.documentCode.trim().toUpperCase(),
    title: form.title.trim(),
    department: form.department,
    category: form.category,
    description: form.description.trim() || null,
    status: "PUBLISHED",
    created_by: authData.user.id,
  };
  let { data: document } = await supabase.from("documents").select("id").eq("document_code", documentPayload.document_code).eq("department", form.department).maybeSingle();
  if (document) {
    const { error } = await supabase.from("documents").update(documentPayload).eq("id", document.id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("documents").insert(documentPayload).select("id").single();
    if (error) throw error;
    document = data;
  }

  const { data: revision, error: revisionError } = await supabase.from("document_revisions").insert({
    document_id: document.id,
    revision_no: form.revisionNo.trim(),
    effective_date: form.effectiveDate,
    review_due_date: form.reviewDueDate || null,
    file_name: file.name,
    mime_type: file.type || "application/octet-stream",
    change_summary: form.changeSummary.trim() || null,
    requires_acknowledgement: true,
    acknowledgement_due_date: form.acknowledgementDueDate,
    uploaded_by: authData.user.id,
    published_at: new Date().toISOString(),
  }).select("id").single();
  if (revisionError) throw revisionError;

  const { error: audienceError } = await supabase.rpc("assign_document_revision_audience", {
    target_revision_id: revision.id,
    applicable_departments: applicableDepartments,
  });
  if (audienceError) throw audienceError;

  const path = `${form.department.toLowerCase().replace(/[^a-z0-9]+/g, "-")}/${document.id}/${revision.id}/${safeFileName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from("controlled-documents").upload(path, file, { upsert: false });
  if (uploadError) throw uploadError;

  const { error: finalizeError } = await supabase.from("document_revisions").update({ file_path: path }).eq("id", revision.id);
  if (finalizeError) throw finalizeError;
  const { error: currentError } = await supabase.from("documents").update({ current_revision_id: revision.id }).eq("id", document.id);
  if (currentError) throw currentError;
}
