// Supabase Edge Function: POST multipart {session_id, pdf} -> recomputes SHA-256, calls verify_report RPC.
// Uses the anon key only (SUPABASE_ANON_KEY is injected by the platform). No service-role key.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" };
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return new Response("POST only", { status: 405, headers: cors });
  try {
    const form = await req.formData();
    const session = String(form.get("session_id") ?? "");
    const pdf = form.get("pdf");
    if (!UUID.test(session) || !(pdf instanceof File)) return Response.json({ error: "session_id and pdf required" }, { status: 422, headers: cors });
    if (pdf.size > 25 * 1024 * 1024) return Response.json({ error: "file too large" }, { status: 413, headers: cors });
    const sha = hex(await crypto.subtle.digest("SHA-256", await pdf.arrayBuffer()));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data, error } = await sb.rpc("verify_report", { p_session: session, p_sha256: sha });
    if (error) return Response.json({ error: "lookup failed" }, { status: 500, headers: cors });
    const row = data?.[0];
    return Response.json(row ? { result: row.result, signer: row.signer_label, signed_at: row.signed_at, status: row.status, uploaded_sha256: sha }
                             : { result: "NO MATCH", reason: "no signed report for this session", uploaded_sha256: sha }, { headers: cors });
  } catch { return Response.json({ error: "bad request" }, { status: 400, headers: cors }); }
});
