// voice-command — turns a spoken (or typed) instruction into Billing Book entries.
//
// The app sends what the person said plus a little context (today's date, existing client
// names, team members). Claude reads it and returns structured actions — add a client, an
// assignment, a task — which the app shows for checking before anything is saved.
// Nothing is written to the database here: saving happens in the app, as the signed-in user.
//
// Needs the secret ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
// Only signed-in members of public.team_members may call it.
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-5-5";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SYSTEM = `You turn instructions for "Billing Book" — the billing and compliance tracker of a UAE accounting firm — into structured entries.
The instruction was usually spoken, so expect speech-recognition slips (homophones, missing punctuation, numbers as words). Fix obvious slips; never invent details that weren't said.

Record every requested entry with the record_actions tool, in the order they should be created:
- add_client: a new client company or person. Use only when the client isn't already in the existing-clients list.
- add_assignment: recurring or one-time work billed to a client (e.g. "monthly bookkeeping 2,500 dirhams", "VAT return filing quarterly", "audit fee 15k one time").
- add_task: a to-do item for the team ("remind me to…", "Anuj to file…", "follow up with…", "task: …").

Rules:
- Linking to clients: if a client in the existing list is meant (allow small spelling differences, missing "LLC"/"FZE" etc.), give its exact id in client_id. If the client is added in this same instruction, give client_ref = that add_client's ref. Otherwise give client_name with what was said.
- Money is in AED: "dirhams", "AED", "k" = thousand, "lakh" = 100,000. amount = fee per invoice, before VAT.
- frequency: monthly | quarterly | annually | onetime. "yearly"/"annual" = annually, "one time"/"once" = onetime. If not said, use monthly for ongoing work and onetime for a single job.
- vat_rate: only if a rate is said ("no VAT" = 0, "zero rated" = 0). Otherwise leave it out.
- Months as YYYY-MM, dates as YYYY-MM-DD, worked out from today's date (given below). "next Monday", "by the 28th", "end of month" etc. become real dates. "from January" means the next January that hasn't passed unless a year is said.
- Tasks: text is a short imperative line in good English ("File Q3 VAT return for Sehaz Pro Traders"). assignee_email only if a team member is named as doing it (match names against the team list). due_date only if a deadline is said.
- Phone numbers: keep as said, with +971 if it's clearly a UAE number. Emails: rebuild spoken emails ("info at abc dot com" = info@abc.com). TRN is a 15-digit UAE tax registration number.
- If something can't be understood, or a needed detail is missing, still record what you can and explain the gap briefly in note.
- If nothing in the instruction asks for an entry, return no actions and explain in note.`;

const TOOL = {
  name: "record_actions",
  description: "Record the Billing Book entries requested by the instruction.",
  input_schema: {
    type: "object",
    properties: {
      actions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["add_client", "add_assignment", "add_task"] },
            ref: { type: "string", description: "add_client only: a short label (c1, c2…) other actions can point to with client_ref" },
            name: { type: "string", description: "add_client: client name" },
            contact: { type: "string", description: "add_client: contact person" },
            phone: { type: "string" },
            email: { type: "string" },
            trn: { type: "string", description: "add_client: 15-digit UAE TRN" },
            address: { type: "string" },
            client_id: { type: "string", description: "id of an existing client" },
            client_ref: { type: "string", description: "ref of a client added in this instruction" },
            client_name: { type: "string", description: "client as said, when it can't be matched" },
            description: { type: "string", description: "add_assignment: nature of work" },
            frequency: { type: "string", enum: ["monthly", "quarterly", "annually", "onetime"] },
            amount: { type: "number", description: "add_assignment: fee per invoice in AED, before VAT" },
            vat_rate: { type: "number" },
            invoice_day: { type: "integer", minimum: 1, maximum: 31 },
            start_month: { type: "string", description: "YYYY-MM first invoice month" },
            end_month: { type: "string", description: "YYYY-MM last invoice month" },
            notes: { type: "string" },
            text: { type: "string", description: "add_task: the task" },
            due_date: { type: "string", description: "YYYY-MM-DD" },
            assignee_email: { type: "string" },
          },
          required: ["type"],
        },
      },
      note: { type: "string", description: "Anything unclear or missing, in one or two short sentences. Empty if all clear." },
    },
    required: ["actions"],
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  try {
    // Who is calling? Must be signed in and on the team.
    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.replace(/^Bearer\s+/i, "");
    const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!jwt || !apikey) return json({ error: "Sign in first." }, 401);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, apikey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false },
    });
    const { data: u, error: uerr } = await sb.auth.getUser(jwt);
    if (uerr || !u?.user) return json({ error: "Your sign-in has expired — sign in again." }, 401);
    const { data: member, error: merr } = await sb.rpc("is_team_member");
    if (merr || member !== true) return json({ error: "This account isn't on the Billing Book team." }, 403);

    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "Voice isn't set up yet: add the ANTHROPIC_API_KEY secret in Supabase (Edge Functions → Secrets)." }, 503);

    const body = await req.json().catch(() => ({}));
    const text = String(body.text ?? "").trim().slice(0, 4000);
    if (!text) return json({ error: "Nothing was said." }, 400);
    const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today : new Date().toISOString().slice(0, 10);
    const clients = Array.isArray(body.clients) ? body.clients.slice(0, 2000) : [];
    const team = Array.isArray(body.team) ? body.team.slice(0, 50) : [];

    const context =
      `Today: ${today} (${new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })})\n` +
      `Speaker: ${u.user.email}\n` +
      `Team: ${team.map((t: { email: string; name?: string }) => `${t.name || "?"} <${t.email}>`).join("; ") || "none"}\n` +
      `Existing clients (id: name):\n${clients.map((c: { id: string; name: string }) => `${c.id}: ${c.name}`).join("\n") || "none yet"}`;

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        system: SYSTEM,
        tools: [TOOL],
        tool_choice: { type: "tool", name: "record_actions" },
        messages: [{ role: "user", content: `${context}\n\nInstruction:\n"""${text}"""` }],
      }),
    });
    const out = await r.json();
    if (!r.ok) {
      console.error("anthropic", r.status, JSON.stringify(out).slice(0, 500));
      return json({ error: `The AI service returned an error (${r.status}): ${out?.error?.message ?? "unknown"}` }, 502);
    }
    const use = (out.content ?? []).find((b: { type: string }) => b.type === "tool_use");
    const input = use?.input ?? { actions: [], note: "Couldn't read that — please try again." };
    return json({ actions: input.actions ?? [], note: input.note ?? "" });
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong understanding that: " + String((e as Error)?.message ?? e) }, 500);
  }
});
