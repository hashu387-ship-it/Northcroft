// Live trackers from Excel files in OneDrive or SharePoint.
//
// A manager connects a Microsoft account once (Settings > Excel trackers) and adds a tracker by
// pasting the file's share link. Every minute the database calls this function; it asks OneDrive
// whether each file has changed and, only when it has, downloads it, reads the progress table and
// saves the figures. The app shows them live.
//
// The figures are Excel's own: percentages are read from the cells as the sheet shows them, never
// worked out again here. The table is found by its headings, so moving or adding floors or packages
// in the sheet keeps working.
//
// POST from the database (header x-push-secret)    { mode: "sync" }: check every tracker
// POST (signed-in team member, JSON {action}):
//   status       manager: is Microsoft connected, and the address to give Azure
//   configure    manager: save the Azure app's Client ID and secret, get the Microsoft sign-in link
//   disconnect   manager: stop reading the files (the trackers keep their last figures)
//   add          manager: add a tracker from an Excel share link (and read it straight away)
//   sync         anyone: check a tracker now ({tracker_id}); a manager can force a fresh read
// GET /tracker/callback   Microsoft sends the manager back here after they allow access
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseWorkbook, type Snapshot } from "./parse.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/tracker/callback`;
const LOGIN = Deno.env.get("MS_LOGIN_ORIGIN") ?? "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = Deno.env.get("MS_GRAPH_ORIGIN") ?? "https://graph.microsoft.com/v1.0";
const SCOPE = "offline_access User.Read Files.Read.All";
const ITEM_FIELDS = "id,name,cTag,eTag,lastModifiedDateTime,lastModifiedBy,size,webUrl,parentReference,file";
const MAX_BYTES = 25 * 1024 * 1024;
const LINK_HOSTS = /(^|\.)(1drv\.ms|onedrive\.live\.com|onedrive\.com|sharepoint\.com)$/i;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

class UserError extends Error {
  constructor(message: string, public status = 400, public code = "error") {
    super(message);
  }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type Me = { id: string; role: string; active: boolean };
type Config = {
  ms_client_id?: string;
  ms_client_secret?: string;
  ms_refresh_token?: string;
  ms_access_token?: string;
  ms_access_until?: string;
  ms_state_secret?: string;
};
type Item = {
  id: string;
  name: string;
  cTag?: string;
  eTag?: string;
  size?: number;
  webUrl?: string;
  lastModifiedDateTime?: string;
  lastModifiedBy?: { user?: { displayName?: string; email?: string } };
  parentReference?: { driveId?: string };
  file?: { mimeType?: string };
};
type Tracker = { id: string; title: string; status: string; active: boolean };
type Source = { tracker_id: string; share_url: string; drive_id: string | null; item_id: string | null; ctag: string | null; fails: number };

/* ---------------------------------------------------------------- config and tokens */
async function config(): Promise<Config> {
  const { data, error } = await admin.rpc("get_ms_config");
  if (error) throw new Error(`Could not read Microsoft settings: ${error.message}`);
  return (data ?? {}) as Config;
}
async function setSecret(name: string, value: string) {
  const { error } = await admin.rpc("set_ms_secret", { p_name: name, p_value: value });
  if (error) throw new Error(`Could not save ${name}: ${error.message}`);
}

let token: { value: string; until: number } | null = null;

async function saveTokens(out: { access_token: string; refresh_token?: string; expires_in?: number }) {
  // Five minutes' margin, so a call never starts with a token about to run out.
  const until = Date.now() + (Number(out.expires_in ?? 3600) - 300) * 1000;
  token = { value: out.access_token, until };
  await setSecret("ms_access_token", out.access_token);
  await setSecret("ms_access_until", String(until));
  // Microsoft gives a new refresh token each time; the old one stops working later.
  if (out.refresh_token) await setSecret("ms_refresh_token", out.refresh_token);
}

/** A Microsoft Graph token: kept between calls in the vault, renewed about once an hour. */
async function accessToken(renew = false): Promise<string> {
  if (!renew && token && Date.now() < token.until) return token.value;
  const c = await config();
  const until = Number(c.ms_access_until ?? 0);
  if (!renew && c.ms_access_token && Date.now() < until) {
    token = { value: c.ms_access_token, until };
    return token.value;
  }
  if (!c.ms_refresh_token || !c.ms_client_id || !c.ms_client_secret) {
    throw new UserError("Microsoft isn't connected yet. A manager can connect it in Settings > Excel trackers.", 503, "ms_off");
  }
  const res = await fetch(`${LOGIN}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: c.ms_client_id,
      client_secret: c.ms_client_secret,
      refresh_token: c.ms_refresh_token,
      grant_type: "refresh_token",
      scope: SCOPE,
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.access_token) {
    console.error("Token refresh failed", res.status, out.error, String(out.error_description ?? "").slice(0, 200));
    if (out.error === "invalid_grant" || out.error === "invalid_client" || out.error === "unauthorized_client") {
      // Signed out, password changed, access removed or the Azure secret expired: stop asking
      // every minute until a manager connects again.
      await setSecret("ms_access_token", "");
      await admin.from("app_settings").update({ ms_connected_at: null }).eq("id", 1);
      const why = out.error === "invalid_client"
        ? "The Azure app's client secret has expired or changed."
        : "The Microsoft sign-in has expired or access was removed.";
      throw new UserError(`${why} A manager needs to connect again in Settings > Excel trackers.`, 503, "ms_expired");
    }
    throw new UserError("Couldn't reach Microsoft. Try again in a moment.", 502);
  }
  await saveTokens(out);
  return token!.value;
}

/** A Microsoft Graph call; renews the token once if Microsoft says it's no longer good. */
async function graph(path: string, init: RequestInit = {}): Promise<Response> {
  const url = path.startsWith("https://") ? path : `${GRAPH}${path}`;
  const go = async (renew: boolean) =>
    fetch(url, { ...init, headers: { Authorization: `Bearer ${await accessToken(renew)}`, ...(init.headers ?? {}) } });
  let res = await go(false);
  if (res.status === 401) {
    await res.body?.cancel();
    res = await go(true);
  }
  return res;
}

/* ---------------------------------------------------------------- signing */
async function hmac(text: string): Promise<string> {
  const c = await config();
  if (!c.ms_state_secret) throw new Error("Microsoft state key missing");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(c.ms_state_secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return b64url(new Uint8Array(sig));
}
function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function same(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

let secretCache: { value: string; at: number } | null = null;
async function webhookSecret(): Promise<string> {
  if (secretCache && Date.now() - secretCache.at < 5 * 60_000) return secretCache.value;
  const { data, error } = await admin.rpc("get_push_config");
  if (error) throw new Error(`Could not load config: ${error.message}`);
  secretCache = { value: String((data as { push_webhook_secret?: string })?.push_webhook_secret ?? ""), at: Date.now() };
  return secretCache.value;
}

/* ---------------------------------------------------------------- connect */
function manager(me: Me, what: string) {
  if (me.role !== "manager") throw new UserError(`Only a manager can ${what}.`, 403);
}

async function status(me: Me) {
  manager(me, "set up Excel trackers");
  const c = await config();
  return { client_id: c.ms_client_id || null, has_secret: !!c.ms_client_secret, signed_in: !!c.ms_refresh_token, redirect_uri: REDIRECT_URI };
}

async function configure(body: { client_id?: string; client_secret?: string }, me: Me, origin: string) {
  manager(me, "connect Microsoft");
  const clientId = String(body.client_id ?? "").trim();
  const clientSecret = String(body.client_secret ?? "").trim();
  const c = await config();
  if (clientId) {
    if (!GUID.test(clientId)) throw new UserError("That Client ID doesn't look right. It's the Application (client) ID on the app's Overview page in Azure, like 1a2b3c4d-....");
    await setSecret("ms_client_id", clientId);
  } else if (!c.ms_client_id) {
    throw new UserError("Paste the Application (client) ID from Azure first.");
  }
  if (clientSecret) {
    if (GUID.test(clientSecret)) throw new UserError("That's the secret's ID. Copy the secret's Value instead (Azure shows it only once, right after you add it).");
    if (clientSecret.length < 16 || /\s/.test(clientSecret)) throw new UserError("That client secret doesn't look right. Copy the whole Value from Azure.");
    await setSecret("ms_client_secret", clientSecret);
  } else if (!c.ms_client_secret) {
    throw new UserError("Paste the client secret's Value from Azure first.");
  }

  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) && !/^http:\/\/localhost(:\d+)?$/.test(origin)) throw new UserError("Open the app from its normal web address and try again.");
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ u: me.id, o: origin, e: Date.now() + 15 * 60_000 })));
  const state = `${payload}.${await hmac(`state:${payload}`)}`;
  const url = new URL(`${LOGIN}/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId || c.ms_client_id!,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    response_mode: "query",
    scope: SCOPE,
    prompt: "select_account",
    state,
  }).toString();
  return { url: url.toString(), redirect_uri: REDIRECT_URI };
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}

async function callback(url: URL): Promise<Response> {
  const back = (origin: string, q: string) => Response.redirect(`${origin}/settings/trackers?${q}`, 302);
  const state = url.searchParams.get("state") ?? "";
  const [payload, sig] = state.split(".");
  if (!payload || !sig || !same(sig, await hmac(`state:${payload}`))) {
    return new Response("This sign-in link isn't valid. Start again from Settings > Excel trackers.", { status: 400 });
  }
  const st = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { u: string; o: string; e: number };
  if (Date.now() > st.e) return back(st.o, "ms=error&reason=expired");
  if (url.searchParams.get("error")) return back(st.o, `ms=error&reason=${encodeURIComponent(url.searchParams.get("error")!)}`);
  const { data: who } = await admin.from("profiles").select("role, active").eq("id", st.u).maybeSingle();
  if (!who?.active || who.role !== "manager") return back(st.o, "ms=error&reason=not_manager");

  const c = await config();
  const res = await fetch(`${LOGIN}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: url.searchParams.get("code") ?? "",
      client_id: c.ms_client_id ?? "",
      client_secret: c.ms_client_secret ?? "",
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
      scope: SCOPE,
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.access_token || !out.refresh_token) {
    console.error("Code exchange failed", res.status, out.error, String(out.error_description ?? "").slice(0, 300));
    return back(st.o, `ms=error&reason=${encodeURIComponent(out.error ?? "no_refresh_token")}`);
  }
  if (!/files\.read/i.test(String(out.scope ?? ""))) return back(st.o, "ms=error&reason=scope");
  await saveTokens(out);

  const meRes = await graph("/me?$select=displayName,mail,userPrincipalName");
  const prof = await meRes.json().catch(() => ({}));
  const account = prof?.mail || prof?.userPrincipalName || prof?.displayName || null;
  await admin.from("app_settings").update({ ms_account: account, ms_connected_at: new Date().toISOString() }).eq("id", 1);
  // Read every tracker afresh with the new sign-in.
  await admin.from("tracker_sources").update({ ctag: null, fails: 0 }).not("tracker_id", "is", null);
  try {
    await syncAll(true);
  } catch (e) {
    console.error("First read after connecting", e);
  }
  return back(st.o, "ms=connected");
}

async function disconnect(me: Me) {
  manager(me, "disconnect Microsoft");
  await setSecret("ms_refresh_token", "");
  await setSecret("ms_access_token", "");
  await setSecret("ms_access_until", "");
  token = null;
  await admin.from("app_settings").update({ ms_connected_at: null }).eq("id", 1);
  return { ok: true };
}

/* ---------------------------------------------------------------- finding the file */
/**
 * A new-style personal OneDrive link (1drv.ms/x/c/<account>/<token>) carries the file's id: the
 * token's bytes after the first two are the item's GUID, the way Windows writes one.
 */
function itemFromToken(cid: string, tok: string): string | null {
  try {
    const b = fromB64url(tok);
    if (b.length < 18 || b[0] !== 0x21) return null;
    const h = (i: number) => b[i].toString(16).padStart(2, "0");
    const guid = [5, 4, 3, 2].map(h).join("") + [7, 6].map(h).join("") + [9, 8].map(h).join("") + [10, 11, 12, 13, 14, 15, 16, 17].map(h).join("");
    return `${cid.toUpperCase()}!s${guid}`;
  } catch {
    return null;
  }
}

async function getItem(driveId: string, itemId: string): Promise<Item | null> {
  const res = await graph(`/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}?$select=${ITEM_FIELDS}`);
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  return (await res.json()) as Item;
}

/** The OneDrive file a pasted share link points to. */
async function resolveLink(raw: string): Promise<{ driveId: string; item: Item }> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new UserError("That isn't a link. In Excel or OneDrive use Share > Copy link, then paste it here.");
  }
  if (u.protocol !== "https:" || !LINK_HOSTS.test(u.hostname)) {
    throw new UserError("That isn't a OneDrive or SharePoint link. In Excel or OneDrive use Share > Copy link, then paste it here.");
  }
  const found = (item: Item | null, fallbackDrive?: string) =>
    item && (item.parentReference?.driveId || fallbackDrive) ? { driveId: (item.parentReference?.driveId || fallbackDrive)!, item } : null;

  // 1. New personal links carry the file's id.
  const m = u.hostname.toLowerCase() === "1drv.ms" ? u.pathname.match(/^\/[a-z]\/c\/([0-9a-f]{12,16})\/([A-Za-z0-9_-]{20,})/i) : null;
  if (m) {
    const id = itemFromToken(m[1], m[2]);
    if (id) {
      const hit = found(await getItem(m[1].toLowerCase(), id), m[1].toLowerCase());
      if (hit) return hit;
    }
  }
  // 2. Microsoft's own way to open a share link.
  const shareId = "u!" + b64url(new TextEncoder().encode(u.toString()));
  const res = await graph(`/shares/${shareId}/driveItem?$select=${ITEM_FIELDS}`);
  if (res.ok) {
    const hit = found((await res.json()) as Item);
    if (hit) return hit;
  } else {
    await res.body?.cancel();
  }
  // 3. Where the short link leads: onedrive.live.com/...?resid=<id>&cid=<account>.
  try {
    let next = u.toString();
    for (let i = 0; i < 4; i++) {
      const r = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(6000) });
      await r.body?.cancel();
      const loc = r.headers.get("location");
      if (!loc) break;
      const l = new URL(loc, next);
      if (!LINK_HOSTS.test(l.hostname) && !/(^|\.)live\.com$/i.test(l.hostname)) break;
      const resid = l.searchParams.get("resid") ?? l.searchParams.get("id");
      const cid = l.searchParams.get("cid") ?? resid?.split("!")[0];
      if (resid && cid && /^[0-9a-f]{12,16}$/i.test(cid)) {
        const hit = found(await getItem(cid.toLowerCase(), resid), cid.toLowerCase());
        if (hit) return hit;
      }
      next = l.toString();
    }
  } catch (e) {
    console.error("Following the link", e);
  }
  throw new UserError("Microsoft couldn't open that file with the connected account. Make sure the link is to the Excel file and that this account can open it.", 404, "not_found");
}

function isExcel(item: Item) {
  return /\.(xlsx|xlsm|xlsb|xls)$/i.test(item.name) || /spreadsheet|excel/i.test(item.file?.mimeType ?? "");
}

/* ---------------------------------------------------------------- syncing */
function riyadhDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
}

/**
 * Show a problem on the tracker. With the file's tag it's a problem with the file itself (not Excel,
 * no table): it stays until the file changes. Without, it's reaching the file: it clears itself as
 * soon as the file can be read again.
 */
async function markError(t: Tracker, s: Source, message: string, ctag?: string | null) {
  const aboutFile = ctag !== undefined;
  await admin
    .from("tracker_sources")
    .update({ checked_at: new Date().toISOString(), ...(aboutFile ? { ctag, fails: 0 } : { fails: s.fails + 1 }) })
    .eq("tracker_id", t.id);
  await admin.from("trackers").update({ status: "error", error: message }).eq("id", t.id);
}

/** Look at one tracker's file; read it again only when it has changed (or when forced). */
async function syncOne(t: Tracker, s: Source, force: boolean): Promise<{ changed: boolean; error?: string }> {
  if (!s.drive_id || !s.item_id) {
    const found = await resolveLink(s.share_url);
    s.drive_id = found.driveId;
    s.item_id = found.item.id;
    await admin.from("tracker_sources").update({ drive_id: s.drive_id, item_id: s.item_id }).eq("tracker_id", t.id);
  }
  const res = await graph(`/drives/${encodeURIComponent(s.drive_id)}/items/${encodeURIComponent(s.item_id)}?$select=${ITEM_FIELDS}`);
  if (!res.ok) {
    await res.body?.cancel();
    if (res.status === 404 || res.status === 403) {
      const msg = "The Excel file can't be opened any more. It may have been moved, deleted or unshared.";
      await markError(t, s, msg);
      return { changed: false, error: msg };
    }
    // A passing problem at Microsoft: only show it once it keeps happening.
    if (s.fails + 1 >= 5) {
      const msg = "Microsoft hasn't answered for a few minutes. The figures are from the last good read.";
      await markError(t, s, msg);
      return { changed: false, error: msg };
    }
    await admin.from("tracker_sources").update({ fails: s.fails + 1 }).eq("tracker_id", t.id);
    return { changed: false };
  }
  const item = (await res.json()) as Item;
  const now = new Date().toISOString();
  const tag = item.cTag ?? item.eTag ?? item.lastModifiedDateTime ?? null;
  if (!force && tag && tag === s.ctag) {
    await admin.from("tracker_sources").update({ checked_at: now, fails: 0 }).eq("tracker_id", t.id);
    // The file can be reached again after a passing problem: back to its last good figures.
    if (t.status === "error" && s.fails > 0) await admin.from("trackers").update({ status: "ok", error: null }).eq("id", t.id).not("data", "is", null);
    return { changed: false };
  }
  if (!isExcel(item)) {
    const msg = "That link isn't to an Excel file.";
    await markError(t, s, msg, tag);
    return { changed: false, error: msg };
  }
  if ((item.size ?? 0) > MAX_BYTES) {
    const msg = "The Excel file is too big to read (over 25 MB).";
    await markError(t, s, msg, tag);
    return { changed: false, error: msg };
  }

  const file = await graph(`/drives/${encodeURIComponent(s.drive_id)}/items/${encodeURIComponent(s.item_id)}/content`);
  if (!file.ok) {
    await file.body?.cancel();
    await admin.from("tracker_sources").update({ fails: s.fails + 1 }).eq("tracker_id", t.id);
    return { changed: false };
  }
  const buf = await file.arrayBuffer();
  let snap: Snapshot;
  try {
    const read = parseWorkbook(buf);
    if (!read) throw new UserError("Couldn't find the progress table in this file. It needs a heading row with the package names and an Overall column.", 422, "no_table");
    snap = read;
  } catch (e) {
    const msg = e instanceof UserError ? e.message : "Couldn't read the Excel file.";
    if (!(e instanceof UserError)) console.error("Parse", e);
    // Keep the last good figures; try again when the file changes.
    await markError(t, s, msg, tag);
    return { changed: false, error: msg };
  }

  const by = item.lastModifiedBy?.user?.displayName ?? null;
  const { error: upErr } = await admin
    .from("trackers")
    .update({
      data: snap,
      overall: snap.overall,
      file_changed_at: item.lastModifiedDateTime ?? now,
      file_changed_by: by,
      file_name: item.name,
      synced_at: now,
      status: "ok",
      error: null,
    })
    .eq("id", t.id);
  if (upErr) throw new Error(upErr.message);
  await admin.from("tracker_sources").update({ ctag: tag, checked_at: now, fails: 0 }).eq("tracker_id", t.id);
  await admin.from("tracker_history").upsert(
    {
      tracker_id: t.id,
      day: riyadhDay(),
      overall: snap.overall,
      zones: snap.zones.map((z, i) => ({ name: z, pct: snap.zone_totals[i] })),
      packages: snap.packages.map((p) => ({ name: p.name, pct: p.overall, na: p.overall_na })),
      recorded_at: now,
    },
    { onConflict: "tracker_id,day" },
  );
  return { changed: true };
}

async function trackerWithSource(id: string) {
  const { data: t } = await admin.from("trackers").select("id, title, status, active").eq("id", id).maybeSingle<Tracker>();
  const { data: s } = await admin.from("tracker_sources").select("tracker_id, share_url, drive_id, item_id, ctag, fails").eq("tracker_id", id).maybeSingle<Source>();
  return t && s ? { t, s } : null;
}

async function syncAll(force = false) {
  const { data: list } = await admin.from("trackers").select("id, title, status, active").eq("active", true).order("sort");
  const { data: sources } = await admin.from("tracker_sources").select("tracker_id, share_url, drive_id, item_id, ctag, fails");
  const byId = new Map((sources ?? []).map((s) => [s.tracker_id, s as Source]));
  let changed = 0;
  for (const t of (list ?? []) as Tracker[]) {
    const s = byId.get(t.id);
    if (!s) continue;
    try {
      if ((await syncOne(t, s, force)).changed) changed++;
    } catch (e) {
      if (e instanceof UserError && (e.code === "ms_off" || e.code === "ms_expired")) {
        // Nothing more can be read until a manager connects again.
        await admin.from("trackers").update({ status: "error", error: e.message }).eq("active", true);
        break;
      }
      console.error("Sync", t.id, e);
    }
  }
  return { changed };
}

async function add(body: { url?: string; title?: string; project_id?: string | null }, me: Me) {
  manager(me, "add trackers");
  const link = String(body.url ?? "").trim();
  if (!link) throw new UserError("Paste the Excel file's share link first.");
  const { driveId, item } = await resolveLink(link);
  if (!isExcel(item)) throw new UserError("That link isn't to an Excel file.");
  const { data: dup } = await admin.from("tracker_sources").select("tracker_id").eq("drive_id", driveId).eq("item_id", item.id).maybeSingle();
  if (dup) throw new UserError("That Excel file is already a tracker.", 409, "duplicate");
  let projectId: string | null = body.project_id ? String(body.project_id) : null;
  if (projectId) {
    const { data: p } = await admin.from("projects").select("id").eq("id", projectId).maybeSingle();
    if (!p) projectId = null;
  }
  const { count } = await admin.from("trackers").select("id", { count: "exact", head: true });
  const title = String(body.title ?? "").trim().slice(0, 120) || item.name.replace(/\.(xlsx|xlsm|xlsb|xls)$/i, "");
  const { data: t, error } = await admin
    .from("trackers")
    .insert({ title, project_id: projectId, web_url: link, file_name: item.name, created_by: me.id, sort: count ?? 0 })
    .select("id, title, status, active")
    .single<Tracker>();
  if (error || !t) throw new Error(error?.message ?? "Could not add the tracker");
  const s: Source = { tracker_id: t.id, share_url: link, drive_id: driveId, item_id: item.id, ctag: null, fails: 0 };
  const { error: sErr } = await admin.from("tracker_sources").insert(s);
  if (sErr) {
    await admin.from("trackers").delete().eq("id", t.id);
    throw new Error(sErr.message);
  }
  const result = await syncOne(t, s, true);
  const { data: row } = await admin.from("trackers").select("*").eq("id", t.id).single();
  return { tracker: row, error: result.error ?? null };
}

async function syncNow(body: { tracker_id?: string; force?: boolean }, me: Me) {
  const force = !!body.force && me.role === "manager";
  if (!body.tracker_id) {
    manager(me, "check every tracker at once");
    return await syncAll(force);
  }
  const found = await trackerWithSource(String(body.tracker_id));
  if (!found) throw new UserError("That tracker no longer exists.", 404);
  const out = await syncOne(found.t, found.s, force);
  return { changed: out.changed ? 1 : 0, error: out.error ?? null };
}

/* ---------------------------------------------------------------- entry */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      if (url.pathname.endsWith("/callback")) return await callback(url);
      return new Response("Not found", { status: 404, headers: CORS });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const body = await req.json().catch(() => ({}));
    const pushed = req.headers.get("x-push-secret");
    if (pushed) {
      if (!same(pushed, await webhookSecret())) return json({ error: "Unauthorized" }, 401);
      return json(await syncAll(false));
    }

    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = await admin.auth.getUser(jwt);
    if (!auth?.user) return json({ error: "Please sign in again." }, 401);
    const { data: me } = await admin.from("profiles").select("id, role, active").eq("id", auth.user.id).maybeSingle<Me>();
    if (!me?.active) return json({ error: "Your account doesn't have access." }, 403);

    const origin = req.headers.get("origin") ?? "";
    switch (body.action) {
      case "status":
        return json(await status(me));
      case "configure":
        return json(await configure(body, me, origin));
      case "disconnect":
        return json(await disconnect(me));
      case "add":
        return json(await add(body, me));
      case "sync":
        return json(await syncNow(body, me));
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message, code: e.code }, e.status);
    console.error(e);
    return json({ error: "Something went wrong with the Excel tracker. Try again." }, 500);
  }
});
