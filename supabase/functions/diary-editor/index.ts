import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
const allowed = (Deno.env.get("DIARY_ALLOWED_ORIGINS") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown, max: number, required = false) => {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new Error("Please check the text fields and try again.");
  return value.trim();
};
function id(value: unknown) {
  if (typeof value !== "string" || !uuid.test(value))
    throw new Error("Invalid page or photograph.");
  return value;
}
async function constantEqual(a: string, b: string) {
  const encode = new TextEncoder();
  const [aa, bb] = await Promise.all(
    [a, b].map((s) => crypto.subtle.digest("SHA-256", encode.encode(s))),
  );
  const x = new Uint8Array(aa),
    y = new Uint8Array(bb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : "null",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
  const reply = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });
  if (origin && !allowed.includes(origin))
    return reply(
      { error: "This website is not permitted to make changes." },
      403,
    );
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST")
    return reply({ error: "Method not allowed." }, 405);
  try {
    const secret = Deno.env.get("DIARY_PASSCODE");
    if (!secret || !allowed.length)
      return reply(
        { error: "Family editing has not been configured yet." },
        503,
      );
    const address =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${secret}:${address}`),
    );
    const fingerprint = Array.from(new Uint8Array(bytes), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    const attempt = await supabase.rpc("diary_allow_attempt", {
      p_fingerprint: fingerprint,
    });
    if (attempt.error) throw new Error("Editing is temporarily unavailable.");
    if (!attempt.data)
      return reply(
        {
          error:
            "Too many attempts. Please wait ten minutes before trying again.",
        },
        429,
      );
    const raw = await req.text();
    if (raw.length > 65000)
      return reply({ error: "The request is too large." }, 413);
    const body = JSON.parse(raw);
    if (
      typeof body.passcode !== "string" ||
      !(await constantEqual(body.passcode, secret))
    )
      return reply({ error: "The family passcode is incorrect." }, 401);
    if (body.action === "verify") return reply({ ok: true });
    if (body.action === "create") {
      if (
        !Number.isInteger(body.page_number) ||
        body.page_number < 1 ||
        body.page_number > 10000
      )
        throw new Error("Choose a page number between 1 and 10000.");
      const { data, error } = await supabase
        .from("diary_pages")
        .insert({
          page_number: body.page_number,
          title: text(body.title, 160, true),
          entry_date: text(body.entry_date || "", 120),
          transcript: text(body.transcript, 50000, true),
          needs_review: true,
        })
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505")
          return reply(
            { error: "That page number is already in the diary." },
            409,
          );
        throw new Error("The page could not be saved.");
      }
      return reply(data);
    }
    if (body.action === "update") {
      const p = body.page;
      if (
        !p ||
        typeof p.needs_review !== "boolean" ||
        !Number.isInteger(p.revision)
      )
        throw new Error("Invalid page details.");
      const { data, error } = await supabase
        .from("diary_pages")
        .update({
          title: text(p.title, 160, true),
          entry_date: text(p.entry_date, 120),
          transcript: text(p.transcript, 50000, true),
          needs_review: p.needs_review,
        })
        .eq("id", id(p.id))
        .eq("revision", p.revision)
        .select("id")
        .maybeSingle();
      if (error) throw new Error("Your changes could not be saved.");
      if (!data)
        return reply(
          {
            error:
              "This page has changed since you opened it. Reload the diary before editing again.",
          },
          409,
        );
      return reply({ ok: true });
    }
    if (body.action === "original") {
      const { data, error } = await supabase
        .from("diary_originals")
        .select("transcript")
        .eq("page_id", id(body.page_id))
        .single();
      if (error)
        throw new Error("The original transcription could not be loaded.");
      return reply(data);
    }
    if (body.action === "prepare-upload") {
      const pageId = id(body.page_id);
      const mime = body.mime;
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(mime) ||
        typeof body.is_scan !== "boolean"
      )
        throw new Error("Choose a JPEG, PNG, or WebP image.");
      const exists = await supabase
        .from("diary_pages")
        .select("id")
        .eq("id", pageId)
        .single();
      if (exists.error) throw new Error("The diary page does not exist.");
      // Permit retry of an expired or abandoned pending scan without replacing a saved original.
      await supabase
        .from("diary_photos")
        .delete()
        .eq("page_id", pageId)
        .eq("ready", false)
        .lt(
          "created_at",
          new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        );
      const photoId = crypto.randomUUID();
      const path = `${pageId}/${photoId}.${mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp"}`;
      const inserted = await supabase
        .from("diary_photos")
        .insert({
          id: photoId,
          page_id: pageId,
          storage_path: path,
          is_scan: body.is_scan,
          caption: text(body.caption || "", 300),
        });
      if (inserted.error)
        throw new Error(
          "A scan already exists or is uploading. Existing scans are preserved; try again later if an upload was interrupted.",
        );
      const { data, error } = await supabase.storage
        .from("diary-images")
        .createSignedUploadUrl(path, { upsert: false });
      if (error) throw new Error("An upload could not be prepared.");
      return reply({ path, token: data.token, photo_id: photoId });
    }
    if (body.action === "finish-upload") {
      const { data: photo, error } = await supabase
        .from("diary_photos")
        .select("*")
        .eq("id", id(body.photo_id))
        .single();
      if (error) throw new Error("The photograph could not be found.");
      const object = await supabase.storage
        .from("diary-images")
        .info(photo.storage_path);
      if (object.error)
        throw new Error(
          "The image upload is incomplete. Please try uploading again.",
        );
      const saved = await supabase
        .from("diary_photos")
        .update({ ready: true })
        .eq("id", photo.id);
      if (saved.error) throw new Error("The photograph could not be saved.");
      return reply({ ok: true });
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (error) {
    return reply(
      {
        error:
          error instanceof SyntaxError
            ? "Invalid request."
            : error instanceof Error
              ? error.message
              : "The request could not be completed.",
      },
      400,
    );
  }
});
