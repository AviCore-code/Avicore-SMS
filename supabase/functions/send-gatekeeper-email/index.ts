import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { report_id } = await req.json();

    const service = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: report, error } = await service
      .from("safety_reports")
      .select("*")
      .eq("id", report_id)
      .single();

    if (error) throw error;

    const recipient = Deno.env.get("GATEKEEPER_EMAIL");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("FROM_EMAIL");

    if (!recipient || !resendKey || !fromEmail) {
      throw new Error("Email secrets are not configured.");
    }

    const subject = `New Safety Report ${report.report_no}`;
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipient],
        subject,
        html: `<h2>${report.report_no}</h2><p>${report.title}</p><p>Risk: <strong>${report.risk_level}</strong></p><p>Status: ${report.status}</p>`
      })
    });

    const emailResult = await emailResponse.json();
    if (!emailResponse.ok) throw new Error(JSON.stringify(emailResult));

    await service.from("email_notifications").insert({
      report_id,
      recipient,
      subject,
      status: "SENT",
      provider_message_id: emailResult.id,
      sent_at: new Date().toISOString()
    });

    return new Response(JSON.stringify({ ok: true, id: emailResult.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
