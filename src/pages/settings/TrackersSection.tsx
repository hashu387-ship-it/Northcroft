import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy, Eye, EyeOff, FileSpreadsheet, Plus, RefreshCw, Sheet, Trash2, Unplug } from "lucide-react";
import { useInvalidate, useProjects, useSettings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SUPABASE_URL } from "@/lib/config";
import { errorMessage, supabase } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/time";
import { pctText, trackerCall, useTrackers, type Tracker } from "@/lib/trackers";
import { Field, Pill, ProjectSelect, useConfirm, useToast } from "@/components/ui";
import { Section, copyText } from "./common";

/** Where Microsoft sends you back after you allow access. Goes in the Azure app registration. */
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/tracker/callback`;

const REASONS: Record<string, string> = {
  access_denied: "Access wasn't allowed on the Microsoft screen. Try again and press Accept.",
  consent_required: "Microsoft needs you to accept access. Press Connect again and press Accept.",
  expired: "That took longer than 15 minutes. Press Connect again.",
  not_manager: "Only a manager can connect Microsoft.",
  invalid_client: "Microsoft didn't accept the Client ID or client secret. Check both (the secret's Value, not its ID) and connect again.",
  invalid_grant: "Microsoft's sign-in code had already been used or expired. Press Connect again.",
  unauthorized_client: "The Azure app isn't set up for personal Microsoft accounts. Check step 2 and connect again.",
  no_refresh_token: "Microsoft didn't give lasting access. Press Connect again and accept.",
  scope: "Access to files wasn't allowed on the Microsoft screen. Connect again and accept.",
};

type MsStatus = { client_id: string | null; has_secret: boolean; signed_in: boolean; redirect_uri: string };

function TrackerRow({ t, projectName, isManager }: { t: Tracker; projectName: string | null; isManager: boolean }) {
  const { data: projects = [] } = useProjects();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState(false);

  async function patch(fields: Partial<Pick<Tracker, "project_id" | "active" | "title">>, done: string) {
    setBusy(true);
    try {
      const { error } = await supabase.from("trackers").update(fields).eq("id", t.id);
      if (error) throw error;
      await invalidate("trackers");
      toast(done);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Remove "${t.title}"?`,
      message: "The tracker and its daily history go from the app. The Excel file itself isn't touched.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("trackers").delete().eq("id", t.id);
      if (error) throw error;
      await invalidate("trackers");
      toast("Tracker removed", "info");
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusy(false);
    }
  }

  return (
    <div className="solid stack" style={{ padding: 14, gap: 10, borderRadius: 12 }}>
      <div className="row" style={{ gap: 12 }}>
        <span className="settings-icon" style={{ background: t.status === "error" ? "var(--red)" : t.active ? "var(--green)" : "var(--gray)" }}>
          <FileSpreadsheet />
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <Link to={`/trackers/${t.id}`} className="bold" style={{ color: "var(--text)" }}>
            {t.title}
          </Link>
          <div className="muted small">
            {projectName ?? "No project"}
            {t.file_changed_at ? ` · last change ${fmtDateTime(t.file_changed_at)}` : ""}
          </div>
        </div>
        <b style={{ fontSize: 18, fontVariantNumeric: "tabular-nums" }}>{pctText(t.data?.overall ?? t.overall)}</b>
      </div>
      {t.status === "error" && t.error && <p className="small" style={{ margin: 0, color: "var(--red)" }}>{t.error}</p>}
      {!t.active && <p className="muted small" style={{ margin: 0 }}>Hidden: not shown on Home or the project, and not checked.</p>}
      {isManager && (
        <div className="row wrap" style={{ gap: 8 }}>
          <div style={{ flex: "1 1 220px", minWidth: 0 }}>
            <ProjectSelect value={t.project_id} onChange={(id) => patch({ project_id: id }, id ? "Moved to the project" : "Taken off the project")} projects={projects} emptyLabel="No project" />
          </div>
          <button className="btn small ghost" type="button" disabled={busy} onClick={() => patch({ active: !t.active }, t.active ? "Tracker hidden" : "Tracker shown again")}>
            {t.active ? <EyeOff /> : <Eye />} {t.active ? "Hide" : "Show"}
          </button>
          <button className="btn small ghost" type="button" disabled={busy} onClick={remove}>
            <Trash2 /> Remove
          </button>
        </div>
      )}
    </div>
  );
}

export function TrackersSection() {
  const { isManager } = useAuth();
  const s = useSettings().data;
  const { data: trackers = [], isLoading } = useTrackers();
  const { data: projects = [] } = useProjects();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [params, setParams] = useSearchParams();
  const connected = !!s?.ms_connected_at;

  const status = useQuery({
    queryKey: ["tracker_ms_status"],
    enabled: isManager,
    queryFn: () => trackerCall<MsStatus>("status"),
    staleTime: 60_000,
  });
  const hasClient = !!status.data?.client_id && !!status.data?.has_secret;

  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Back from Microsoft: say how it went.
  useEffect(() => {
    const result = params.get("ms");
    if (!result) return;
    if (result === "connected") {
      toast("Microsoft connected. Trackers now read their Excel files every minute.");
      void invalidate("app_settings", "trackers", "tracker_ms_status");
    } else {
      const reason = params.get("reason") ?? "";
      toast(REASONS[reason] ?? `Microsoft didn't connect (${reason || "unknown reason"}). Try again.`, "error");
    }
    params.delete("ms");
    params.delete("reason");
    setParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy(true);
    try {
      const { url } = await trackerCall<{ url: string }>("configure", { client_id: clientId, client_secret: clientSecret });
      window.location.href = url;
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusy(false);
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: "Disconnect Microsoft?",
      message: "Trackers keep their last figures but stop updating until Microsoft is connected again.",
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await trackerCall("disconnect");
      await invalidate("app_settings", "tracker_ms_status");
      toast("Microsoft disconnected", "info");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    setAdding(true);
    try {
      const out = await trackerCall<{ tracker: Tracker; error: string | null }>("add", { url: link.trim(), title: title.trim() || undefined, project_id: projectId });
      await invalidate("trackers", "tracker_history");
      setLink("");
      setTitle("");
      if (out.error) toast(`Added, but the sheet couldn't be read yet: ${out.error}`, "error");
      else toast(`"${out.tracker.title}" added. It updates on its own whenever the Excel file changes.`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setAdding(false);
    }
  }

  async function copyRedirect() {
    toast((await copyText(REDIRECT_URI)) ? "Copied" : "Couldn't copy. Select the address instead.", "info");
  }

  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name ?? null : null);
  const setupOpen = isManager && (!connected || showSetup);

  return (
    <Section
      title="Excel trackers"
      sub="Progress sheets kept in OneDrive, shown live in the app. When someone updates the Excel file, the app picks it up within a minute: overall progress, each floor, each package and who's on it."
    >
      <div className="solid stack" style={{ padding: 16, gap: 10, borderRadius: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <span className="settings-icon" style={{ background: connected ? "var(--green)" : "var(--gray)" }}>
            <Sheet />
          </span>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="bold row" style={{ gap: 8 }}>
              {connected ? "Microsoft connected" : "Microsoft not connected"}
              {connected && <CheckCircle2 size={16} style={{ color: "var(--green)" }} />}
            </div>
            <div className="muted small ellipsis">
              {connected
                ? `${s?.ms_account ?? "Microsoft account"} · since ${fmtDateTime(s!.ms_connected_at!)}`
                : isManager
                  ? "Set it up once below, then add the Excel file's share link."
                  : "A manager connects Microsoft here, then trackers update on their own."}
            </div>
          </div>
          {connected && <Pill tone="green">Live</Pill>}
        </div>
        {connected && isManager && (
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn small ghost" type="button" onClick={() => setShowSetup((v) => !v)} disabled={busy}>
              <RefreshCw /> Reconnect
            </button>
            <button className="btn small ghost" type="button" onClick={disconnect} disabled={busy}>
              <Unplug /> Disconnect
            </button>
          </div>
        )}
      </div>

      {setupOpen && (
        <div className="stack" style={{ gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>One-time set-up (about 10 minutes, on a computer)</h3>
          <ol className="steps small">
            <li>
              Sign in to{" "}
              <a href="https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener noreferrer">
                App registrations in Azure
              </a>{" "}
              with your Microsoft account. It's free. If Azure asks you to set up an account or directory first, follow its steps and come back to App
              registrations.
            </li>
            <li>
              Press <b>New registration</b>. Name it <b>Northcroft</b>. Under <b>Supported account types</b> choose{" "}
              <b>Accounts in any organizational directory and personal Microsoft accounts</b>. Under <b>Redirect URI</b> choose <b>Web</b> and paste:
              <div className="cred-box" style={{ marginTop: 8 }}>
                <code style={{ wordBreak: "break-all" }}>{REDIRECT_URI}</code>
                <button className="icon-btn small" type="button" onClick={copyRedirect} aria-label="Copy the redirect address">
                  <Copy />
                </button>
              </div>
              Press <b>Register</b>.
            </li>
            <li>
              On the app's <b>Overview</b> page, copy the <b>Application (client) ID</b>.
            </li>
            <li>
              Open <b>Certificates &amp; secrets</b>, press <b>New client secret</b>, pick the longest expiry (24 months) and press <b>Add</b>. Copy the{" "}
              <b>Value</b> straight away (Azure shows it only once). Not the Secret ID.
            </li>
            <li>
              Paste both here and press <b>Connect Microsoft</b>. Sign in with the Microsoft account that has the Excel file and press <b>Accept</b>. Northcroft
              can only read files, never change them.
            </li>
          </ol>
          <div className="form-grid">
            <Field label="Application (client) ID" className="full">
              <input
                className="input"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={status.data?.client_id ? "Leave empty to keep the current one" : "1a2b3c4d-..."}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="Client secret Value" className="full">
              <input
                className="input"
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={status.data?.has_secret ? "Leave empty to keep the current one" : undefined}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
          </div>
          <div className="row wrap" style={{ gap: 10 }}>
            <button className="btn primary" type="button" onClick={connect} disabled={busy || (!hasClient && (!clientId.trim() || !clientSecret.trim()))}>
              <Sheet /> {busy ? "Opening Microsoft..." : connected ? "Reconnect Microsoft" : "Connect Microsoft"}
            </button>
            <span className="faint tiny">The client secret is stored encrypted and never shown again. When it runs out, add a new one here.</span>
          </div>
        </div>
      )}

      {isManager && connected && (
        <div className="stack" style={{ gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Add a tracker</h3>
          <p className="muted small" style={{ margin: 0 }}>
            In Excel or OneDrive, press <b>Share</b>, copy the link and paste it here. The sheet needs a heading row with the packages and the floors, like the
            Capella tracker.
          </p>
          <div className="form-grid">
            <Field label="Excel share link" className="full">
              <input
                className="input"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://1drv.ms/x/..."
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
              />
            </Field>
            <Field label="Name (optional)">
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The file's name" />
            </Field>
            <Field label="Project">
              <ProjectSelect value={projectId} onChange={setProjectId} projects={projects} emptyLabel="No project" />
            </Field>
          </div>
          <div className="row wrap" style={{ gap: 10 }}>
            <button className="btn primary" type="button" onClick={add} disabled={adding || !link.trim()}>
              <Plus /> {adding ? "Reading the file..." : "Add tracker"}
            </button>
          </div>
        </div>
      )}

      <div className="stack" style={{ gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>Trackers</h3>
        {isLoading ? (
          <p className="muted small" style={{ margin: 0 }}>Loading...</p>
        ) : trackers.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            {isManager ? (connected ? "None yet. Add the first one above." : "None yet. Connect Microsoft first, then add one.") : "None yet."}
          </p>
        ) : (
          trackers.map((t) => <TrackerRow key={t.id} t={t} projectName={projectName(t.project_id)} isManager={isManager} />)
        )}
      </div>
    </Section>
  );
}
