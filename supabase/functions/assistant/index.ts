// assistant — the Billing Book's built-in AI assistant.
//
// The app sends the conversation plus a snapshot of the book as the signed-in person sees it
// (clients, assignments, invoices with totals, compliance deadlines, tasks). Claude answers
// questions from that snapshot and can ADD or UPDATE entries through the tools below.
// There is deliberately no delete tool: the assistant cannot delete anything, whatever it is
// asked. Every write runs as the signed-in person, so the database's team rules still apply.
//
// Secrets (Supabase → Edge Functions → Secrets): ANTHROPIC_API_KEY (required),
// ANTHROPIC_MODEL (optional, default below).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";
const MAX_STEPS = 8;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Rec = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v)).trim();
const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const isMonth = (v: unknown) => /^\d{4}-\d{2}$/.test(str(v));
const isDate = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const FREQ = ["monthly", "quarterly", "annually", "onetime"];

const SYSTEM = `You are the Billing Book assistant for APRA & Associates, a UAE accounting firm. The Billing Book tracks clients, recurring assignments (billable work), monthly tax invoices (pending → raised → received), receivables, UAE VAT / corporate tax / audit deadlines, and team tasks.

You talk with a partner or team member, often by voice, so expect speech-recognition slips (homophones, numbers as words, spoken emails like "info at abc dot com"). Fix obvious slips; never invent details that weren't said.

What you can do:
- Answer questions and analyse the book from the snapshot below: who owes what, what's overdue, what's due this month, totals by client or month, open tasks, compliance deadlines. Do the arithmetic carefully, state amounts in AED, and keep answers short and practical.
- Add clients, assignments and tasks, and update client details, assignments and tasks, with the tools. When asked to add something, do it straight away (no need to ask permission) and then confirm briefly what you did. If something essential is missing (e.g. which client, or the fee for a new assignment), ask one short question instead of guessing.

What you must never do:
- Delete anything. You have no delete tool. If asked to delete or remove a client, assignment, invoice, task or anything else, say that the assistant isn't allowed to delete data and that it can be done from the Billing Book screens by someone on the team. (To stop an assignment from billing you may set active=false only if explicitly asked to pause or stop it — that is not a deletion.)
- Change invoices, settings or the team list — they're not available to you.

Rules for entries:
- Match client names loosely against the snapshot (ignore LLC/FZE/FZCO, small spelling differences). If two could match, ask. Don't create a client that already exists.
- A new assignment for a client that doesn't exist yet: add the client first, then the assignment with the new client's id from the tool result.
- Money is AED ("dirhams", "k" = thousand, "lakh" = 100,000). Assignment amount = fee per invoice before VAT. VAT rate only if said; otherwise the default.
- frequency: monthly | quarterly | annually | onetime. Months YYYY-MM, dates YYYY-MM-DD, worked out from today's date. "From January" = the next January that hasn't passed unless a year is said.
- Tasks: a short imperative line in good English. assignee only when someone is named as doing it (use their email from the team list). Speaker = the signed-in person unless they say otherwise.
- Phone numbers with +971 when clearly UAE. TRN = 15-digit UAE tax registration number.

Reply in plain text. You may use **bold** and short "- " bullet lists. No tables, no headings.`;

const TOOLS = [
  {
    name: "add_client",
    description: "Add a new client to the Billing Book. Returns the new client's id.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" }, contact: { type: "string", description: "contact person" }, phone: { type: "string" },
        email: { type: "string" }, trn: { type: "string" }, address: { type: "string" },
        vat_period: { type: "string", enum: ["monthly", "quarterly"], description: "only if VAT-registered and VAT returns should be tracked" },
        vat_first_period_end: { type: "string", description: "YYYY-MM end of first VAT period to track" },
        track_corporate_tax: { type: "boolean" }, track_audit: { type: "boolean" },
        fy_end: { type: "string", description: "YYYY-MM first financial year end to track (for CT / audit)" },
      },
      required: ["name"],
    },
  },
  {
    name: "update_client",
    description: "Change details of an existing client. Only the fields given are changed.",
    input_schema: {
      type: "object",
      properties: {
        client_id: { type: "string" }, name: { type: "string" }, contact: { type: "string" }, phone: { type: "string" },
        email: { type: "string" }, trn: { type: "string" }, address: { type: "string" },
        vat_period: { type: "string", enum: ["monthly", "quarterly", "off"] }, vat_first_period_end: { type: "string" },
        track_corporate_tax: { type: "boolean" }, track_audit: { type: "boolean" }, fy_end: { type: "string" },
      },
      required: ["client_id"],
    },
  },
  {
    name: "add_assignment",
    description: "Add billable work for an existing client. Returns the new assignment's id.",
    input_schema: {
      type: "object",
      properties: {
        client_id: { type: "string" }, description: { type: "string", description: "nature of work" },
        frequency: { type: "string", enum: FREQ }, amount: { type: "number", description: "AED per invoice before VAT" },
        vat_rate: { type: "number" }, invoice_day: { type: "integer", minimum: 1, maximum: 31 },
        start_month: { type: "string", description: "YYYY-MM first invoice month" }, end_month: { type: "string" },
        notes: { type: "string" },
      },
      required: ["client_id", "description", "frequency", "amount"],
    },
  },
  {
    name: "update_assignment",
    description: "Change an existing assignment (fee, cycle, months, notes, or pause/resume with active). Only the fields given are changed.",
    input_schema: {
      type: "object",
      properties: {
        assignment_id: { type: "string" }, description: { type: "string" }, frequency: { type: "string", enum: FREQ },
        amount: { type: "number" }, vat_rate: { type: "number" }, invoice_day: { type: "integer", minimum: 1, maximum: 31 },
        start_month: { type: "string" }, end_month: { type: "string" }, notes: { type: "string" }, active: { type: "boolean" },
      },
      required: ["assignment_id"],
    },
  },
  {
    name: "add_task",
    description: "Add a task to the Tasks list. Returns the new task's id.",
    input_schema: {
      type: "object",
      properties: {
        text: { type: "string" }, due_date: { type: "string", description: "YYYY-MM-DD" },
        assignee_email: { type: "string" }, client_id: { type: "string" },
      },
      required: ["text"],
    },
  },
  {
    name: "update_task",
    description: "Change a task or mark it done / not done. Only the fields given are changed.",
    input_schema: {
      type: "object",
      properties: {
        task_id: { type: "string" }, text: { type: "string" }, due_date: { type: "string" },
        assignee_email: { type: "string" }, client_id: { type: "string" }, done: { type: "boolean" },
      },
      required: ["task_id"],
    },
  },
];

// ---------- database helpers (run as the signed-in person) ----------
async function getRec(sb: SupabaseClient, col: string, id: string): Promise<Rec | null> {
  const { data, error } = await sb.from("records").select("data").eq("col", col).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.data as Rec) ?? null;
}
async function putRec(sb: SupabaseClient, col: string, id: string, data: Rec) {
  const { error } = await sb.from("records").upsert({ col, id, data });
  if (error) throw new Error(error.message);
}
async function clientNames(sb: SupabaseClient): Promise<{ id: string; name: string }[]> {
  const { data, error } = await sb.from("records").select("id,data").eq("col", "clients");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: { id: string; data: Rec }) => ({ id: r.id, name: str(r.data?.name) }));
}
const norm = (s: string) =>
  s.toLowerCase().replace(/\b(llc|l\.l\.c|fze|fzco|fz-llc|fzc|co|company|ltd|limited)\b|[^a-z0-9]/g, "");

function applyCompliance(c: Rec, a: Rec) {
  if (a.vat_period !== undefined) {
    const vat = { ...(c.vat as Rec ?? { on: false, period: "quarterly", firstEnd: "" }) };
    if (a.vat_period === "off") vat.on = false;
    else { vat.on = true; vat.period = a.vat_period; }
    if (isMonth(a.vat_first_period_end)) vat.firstEnd = a.vat_first_period_end;
    c.vat = vat;
  } else if (isMonth(a.vat_first_period_end)) c.vat = { ...(c.vat as Rec ?? {}), firstEnd: a.vat_first_period_end };
  if (typeof a.track_corporate_tax === "boolean") c.ct = { on: a.track_corporate_tax };
  if (typeof a.track_audit === "boolean") c.audit = { on: a.track_audit };
  if (isMonth(a.fy_end)) c.fyEnd = a.fy_end;
}

type Ctx = { sb: SupabaseClient; email: string; defVat: number; today: string; team: string[]; changes: { kind: string; text: string }[] };

async function runTool(name: string, a: Rec, ctx: Ctx): Promise<Rec> {
  const { sb, email } = ctx, now = Date.now();
  const teamEmail = (v: unknown) => {
    const e = str(v).toLowerCase();
    if (!e) return "";
    if (!ctx.team.includes(e)) throw new Error(`${e} isn't on the team list`);
    return e;
  };
  const mustClient = async (id: unknown) => {
    const c = await getRec(sb, "clients", str(id));
    if (!c) throw new Error(`No client with id ${str(id)}`);
    return c;
  };

  switch (name) {
    case "add_client": {
      const nm = str(a.name);
      if (!nm) throw new Error("A client name is needed");
      const dup = (await clientNames(sb)).find((c) => norm(c.name) === norm(nm));
      if (dup) return { ok: false, existing_client_id: dup.id, message: `Client already exists as "${dup.name}" — use its id.` };
      const id = newId("c-");
      const c: Rec = {
        id, name: nm, contact: str(a.contact), phone: str(a.phone), email: str(a.email), trn: str(a.trn), address: str(a.address),
        vat: { on: false, period: "quarterly", firstEnd: "" }, ct: { on: false }, audit: { on: false }, fyEnd: "",
        createdAt: now, createdBy: email, via: "assistant",
      };
      applyCompliance(c, a);
      await putRec(sb, "clients", id, c);
      ctx.changes.push({ kind: "Client added", text: nm });
      return { ok: true, client_id: id };
    }
    case "update_client": {
      const c = await mustClient(a.client_id);
      for (const k of ["name", "contact", "phone", "email", "trn", "address"]) if (a[k] !== undefined) c[k] = str(a[k]);
      applyCompliance(c, a);
      c.updatedAt = now; c.updatedBy = email;
      await putRec(sb, "clients", str(a.client_id), c);
      ctx.changes.push({ kind: "Client updated", text: str(c.name) });
      return { ok: true };
    }
    case "add_assignment": {
      const c = await mustClient(a.client_id);
      const desc = str(a.description);
      if (!desc) throw new Error("Describe the assignment");
      const freq = FREQ.includes(str(a.frequency)) ? str(a.frequency) : "monthly";
      const id = newId("a-");
      const rec: Rec = {
        id, clientId: str(a.client_id), description: desc, amount: Number(a.amount) || 0, frequency: freq,
        taxRate: a.vat_rate == null || a.vat_rate === "" ? ctx.defVat : Number(a.vat_rate),
        invoiceDay: Math.min(Math.max(Math.trunc(Number(a.invoice_day) || 1), 1), 31),
        startMonth: isMonth(a.start_month) ? a.start_month : ctx.today.slice(0, 7),
        endMonth: isMonth(a.end_month) ? a.end_month : "", notes: str(a.notes), active: true,
        createdAt: now, createdBy: email, via: "assistant",
      };
      await putRec(sb, "assignments", id, rec);
      ctx.changes.push({ kind: "Assignment added", text: `${c.name}: ${desc} — AED ${rec.amount} ${freq}` });
      return { ok: true, assignment_id: id };
    }
    case "update_assignment": {
      const id = str(a.assignment_id), rec = await getRec(sb, "assignments", id);
      if (!rec) throw new Error(`No assignment with id ${id}`);
      if (a.description !== undefined) rec.description = str(a.description);
      if (a.frequency !== undefined && FREQ.includes(str(a.frequency))) rec.frequency = str(a.frequency);
      if (a.amount !== undefined) rec.amount = Number(a.amount) || 0;
      if (a.vat_rate !== undefined) rec.taxRate = Number(a.vat_rate) || 0;
      if (a.invoice_day !== undefined) rec.invoiceDay = Math.min(Math.max(Math.trunc(Number(a.invoice_day) || 1), 1), 31);
      if (isMonth(a.start_month)) rec.startMonth = a.start_month;
      if (a.end_month !== undefined) rec.endMonth = isMonth(a.end_month) ? a.end_month : "";
      if (a.notes !== undefined) rec.notes = str(a.notes);
      if (typeof a.active === "boolean") rec.active = a.active;
      rec.updatedAt = now; rec.updatedBy = email;
      await putRec(sb, "assignments", id, rec);
      ctx.changes.push({ kind: "Assignment updated", text: str(rec.description) });
      return { ok: true };
    }
    case "add_task": {
      const text = str(a.text);
      if (!text) throw new Error("Write the task");
      if (a.client_id) await mustClient(a.client_id);
      const id = newId("t-");
      await putRec(sb, "tasks", id, {
        id, text, assignee: teamEmail(a.assignee_email), dueDate: isDate(a.due_date) ? a.due_date : "",
        clientId: str(a.client_id), createdAt: now, createdBy: email, done: false, doneAt: null, doneBy: "", via: "assistant",
      });
      ctx.changes.push({ kind: "Task added", text: text + (isDate(a.due_date) ? ` (due ${a.due_date})` : "") });
      return { ok: true, task_id: id };
    }
    case "update_task": {
      const id = str(a.task_id), t = await getRec(sb, "tasks", id);
      if (!t) throw new Error(`No task with id ${id}`);
      if (a.text !== undefined) t.text = str(a.text);
      if (a.due_date !== undefined) t.dueDate = isDate(a.due_date) ? a.due_date : "";
      if (a.assignee_email !== undefined) t.assignee = teamEmail(a.assignee_email);
      if (a.client_id !== undefined) { if (a.client_id) await mustClient(a.client_id); t.clientId = str(a.client_id); }
      if (typeof a.done === "boolean" && a.done !== !!t.done) {
        t.done = a.done; t.doneAt = a.done ? now : null; t.doneBy = a.done ? email : "";
      }
      t.updatedAt = now;
      await putRec(sb, "tasks", id, t);
      ctx.changes.push({ kind: a.done === true ? "Task done" : "Task updated", text: str(t.text) });
      return { ok: true };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!jwt || !apikey) return json({ error: "Sign in first." }, 401);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, apikey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false },
    });
    const { data: u, error: uerr } = await sb.auth.getUser(jwt);
    if (uerr || !u?.user?.email) return json({ error: "Your sign-in has expired — sign in again." }, 401);
    const { data: member, error: merr } = await sb.rpc("is_team_member");
    if (merr || member !== true) return json({ error: "This account isn't on the Billing Book team." }, 403);

    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "The assistant isn't switched on yet: add the ANTHROPIC_API_KEY secret in Supabase (Edge Functions → Secrets)." }, 503);

    const body = await req.json().catch(() => ({}));
    const history = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m: Rec) => (m.role === "user" || m.role === "assistant") && str(m.content))
      .slice(-16)
      .map((m: Rec) => ({ role: m.role, content: str(m.content).slice(0, 6000) }));
    while (history.length && history[0].role !== "user") history.shift();
    if (!history.length || history[history.length - 1].role !== "user") return json({ error: "Nothing was asked." }, 400);

    const snap = body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {};
    const today = isDate(snap.today) ? snap.today : new Date().toISOString().slice(0, 10);
    const { data: teamRows } = await sb.from("team_members").select("*");
    const team = (teamRows ?? []).map((t: Rec) => ({ email: str(t.email).toLowerCase(), name: str(t.name) }));
    const ctx: Ctx = {
      sb, email: u.user.email.toLowerCase(), defVat: Number(snap.defaultVatRate ?? 5), today,
      team: team.map((t: { email: string }) => t.email), changes: [],
    };
    const me = team.find((t: { email: string }) => t.email === ctx.email);
    const snapshotText = JSON.stringify({ ...snap, team }).slice(0, 400000);
    const system = [
      { type: "text", text: SYSTEM },
      {
        type: "text",
        text: `Today: ${today} (${new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}).\n` +
          `Signed in: ${me?.name || ctx.email} <${ctx.email}>.\n\nBilling Book snapshot (JSON, amounts in AED):\n${snapshotText}`,
      },
    ];

    const messages: Rec[] = history;
    let reply = "";
    for (let step = 0; step < MAX_STEPS; step++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODEL, max_tokens: 2500, system, tools: TOOLS, messages }),
      });
      const out = await r.json();
      if (!r.ok) {
        console.error("anthropic", r.status, JSON.stringify(out).slice(0, 500));
        return json({ error: `The AI service returned an error (${r.status}): ${out?.error?.message ?? "unknown"}`, changes: ctx.changes }, 502);
      }
      const content = (out.content ?? []) as Rec[];
      reply = content.filter((b) => b.type === "text").map((b) => str(b.text)).join("\n\n").trim();
      const uses = content.filter((b) => b.type === "tool_use");
      if (out.stop_reason !== "tool_use" || !uses.length) break;
      messages.push({ role: "assistant", content });
      const results: Rec[] = [];
      for (const use of uses) {
        try {
          const res = await runTool(str(use.name), (use.input ?? {}) as Rec, ctx);
          results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(res) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: String((e as Error)?.message ?? e) });
        }
      }
      messages.push({ role: "user", content: results });
    }
    return json({ reply: reply || (ctx.changes.length ? "Done." : "Sorry — I couldn't work that out. Could you say it another way?"), changes: ctx.changes });
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong: " + String((e as Error)?.message ?? e) }, 500);
  }
});
