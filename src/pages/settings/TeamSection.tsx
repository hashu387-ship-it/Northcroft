import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, KeyRound, Link2, RefreshCw, Send, ShieldCheck, UserPlus, UserX, UserCheck } from "lucide-react";
import { useInvalidate, usePeople, useSettings } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { errorMessage, supabase } from "@/lib/supabase";
import { randomPassword } from "@/lib/format";
import { formatPhone, localDigits, normalizeSaudiMobile, whatsappLink } from "@/lib/phone";
import type { Profile } from "@/lib/types";
import { PhoneInput, WhatsAppButton, openPersonCard } from "@/components/People";
import { Avatar, Field, Pill, PersonSelect, Sheet, Switch, useConfirm, useToast } from "@/components/ui";
import { Section, adminCall, copyText } from "./common";
import { showsManagerLabel } from "@/lib/people";

function RoleBadge({ p }: { p: Profile }) {
  if (!p.active) return <Pill tone="red">Access off</Pill>;
  if (p.role === "manager" && !showsManagerLabel(p)) return <Pill tone="blue">{p.title}</Pill>;
  if (p.role === "manager") return <Pill tone="blue">{p.assignable === false ? "Manager · gives tasks" : "Manager"}</Pill>;
  if (p.can_assign) return <Pill tone="purple">Can assign</Pill>;
  return <Pill>Member</Pill>;
}

function Credentials({ name, email, password }: { name: string; email: string; password: string }) {
  const toast = useToast();
  const text = `Northcroft sign-in for ${name}\nLink: ${window.location.origin}\nEmail: ${email}\nTemporary password: ${password}\nYou'll be asked to choose your own password when you first sign in.`;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="cred-box">
        <span className="muted small" style={{ width: 70 }}>
          Email
        </span>
        <code>{email}</code>
      </div>
      <div className="cred-box">
        <span className="muted small" style={{ width: 70 }}>
          Password
        </span>
        <code>{password}</code>
      </div>
      <button
        className="btn primary"
        style={{ alignSelf: "flex-start" }}
        onClick={async () => toast((await copyText(text)) ? "Copied. Paste it into WhatsApp or email." : "Couldn't copy. Select the text instead.", "info")}
        type="button"
      >
        <Copy /> Copy sign-in details
      </button>
      <div className="muted small">They'll be asked to choose their own password the first time they sign in. Share this privately.</div>
    </div>
  );
}

export function TeamSection() {
  const me = useMe();
  const { isManager } = useAuth();
  const people = usePeople();
  const [manage, setManage] = useState<Profile | null>(null);
  const [adding, setAdding] = useState(false);

  const list = [...people.all].sort((a, b) =>
    a.active !== b.active ? (a.active ? -1 : 1) : a.role !== b.role ? (a.role === "manager" ? -1 : 1) : a.short_name.localeCompare(b.short_name),
  );
  const current = manage ? people.get(manage.id) ?? manage : null;

  return (
    <div className="stack" style={{ gap: 16 }}>
    <Section
      title="Team"
      sub={isManager ? "Choose who can assign work, reset passwords and add new people." : "Everyone on the Northcroft QS team."}
      actions={
        isManager ? (
          <button className="btn small primary" onClick={() => setAdding(true)} type="button">
            <UserPlus /> Add person
          </button>
        ) : undefined
      }
    >
      <div className="list">
        {list.map((p) => (
          <div key={p.id} className="list-item">
            {/* Managers open the manage panel; everyone else sees the person's profile card. */}
            <button className="list-main" onClick={() => (isManager ? setManage(p) : openPersonCard(p.id))} type="button">
              <Avatar person={p} size={40} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="title" style={{ opacity: p.active ? 1 : 0.55 }}>
                  {p.full_name}
                  {p.id === me.id && <span className="faint small"> (you)</span>}
                </div>
                <div className="meta">
                  <span>{p.title}</span>
                  {p.phone ? <span className="num">{formatPhone(p.phone)}</span> : <span className="faint">No mobile yet</span>}
                  <span className="faint ellipsis hide-mobile">{p.email}</span>
                </div>
              </div>
              <RoleBadge p={p} />
            </button>
            <WhatsAppButton person={p} />
            {isManager && <ChevronRight size={18} className="faint hide-mobile" />}
          </div>
        ))}
      </div>
      {isManager && current && <ManagePerson person={current} onClose={() => setManage(null)} />}
      {isManager && <AddPerson open={adding} onClose={() => setAdding(false)} />}
    </Section>
    <SignoffSection />
    </div>
  );
}

/** Who checks handed-in work: the first check, then the final OK. */
function SignoffSection() {
  const { isManager } = useAuth();
  const people = usePeople();
  const settings = useSettings().data;
  const toast = useToast();
  const invalidate = useInvalidate();
  const [first, setFirst] = useState<string | null>(null);
  const [final, setFinal] = useState<string | null>(null);
  const [taskFinal, setTaskFinal] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setFirst(settings?.first_checker_id ?? null);
    setFinal(settings?.final_checker_id ?? null);
    setTaskFinal(settings?.task_final_ok !== false);
  }, [settings?.first_checker_id, settings?.final_checker_id, settings?.task_final_ok]);
  const changed =
    first !== (settings?.first_checker_id ?? null) ||
    final !== (settings?.final_checker_id ?? null) ||
    taskFinal !== (settings?.task_final_ok !== false);
  const firstP = people.get(first);
  const finalP = people.get(final);

  async function save() {
    if (first && first === final) {
      toast("Pick two different people, or leave the first check empty", "error");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase
        .from("app_settings")
        .update({ first_checker_id: first, final_checker_id: final, task_final_ok: taskFinal })
        .eq("id", 1);
      if (error) throw error;
      await invalidate("app_settings");
      toast(final ? "Sign-off saved" : "Back to one reviewer per task");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const summary = finalP
    ? firstP
      ? taskFinal
        ? `Handed-in work goes to ${firstP.short_name} first. Once ${firstP.short_name} approves it, ${finalP.short_name} gives the final OK, and only then is it done. ${firstP.short_name}'s own tasks go straight to ${finalP.short_name}.`
        : `Tasks: ${firstP.short_name}'s OK finishes them. Leave requests: ${firstP.short_name} approves first, then ${finalP.short_name} gives the final OK.`
      : `Handed-in work goes to ${finalP.short_name}, who approves it.`
    : "Each task has one reviewer, chosen on the task.";

  return (
    <Section title="Task sign-off" sub={summary}>
      {isManager ? (
        <div className="form-grid">
          <Field label="First check" hint="Checks the work and passes it on">
            <PersonSelect value={first} onChange={setFirst} people={people.assigners} placeholder="Nobody" disabled={busy} />
          </Field>
          <Field label="Final OK" hint="Gives the last approval">
            <PersonSelect value={final} onChange={setFinal} people={people.assigners} placeholder="Nobody (one reviewer per task)" disabled={busy} />
          </Field>
          {first && final && (
            <div className="full group-row no-tile still">
              <span className="label">
                Final OK on tasks
                <small>
                  {taskFinal
                    ? `Tasks need ${people.get(final)?.short_name ?? "the final"}'s OK after the first check.`
                    : `Off: ${people.get(first)?.short_name ?? "the first checker"}'s OK finishes a task. Leave still gets the final OK.`}
                </small>
              </span>
              <Switch checked={taskFinal} onChange={setTaskFinal} disabled={busy} label="Final OK on tasks" />
            </div>
          )}
          <div className="full row" style={{ justifyContent: "flex-end" }}>
            <button className="btn primary small" type="button" onClick={save} disabled={busy || !changed}>
              {busy ? "Saving..." : "Save sign-off"}
            </button>
          </div>
        </div>
      ) : null}
    </Section>
  );
}

function ManagePerson({ person, onClose }: { person: Profile; onClose: () => void }) {
  const settings = useSettings().data;
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [title, setTitle] = useState(person.title);
  const [phone, setPhone] = useState(person.phone ? localDigits(person.phone) : "");
  const [leaveDays, setLeaveDays] = useState(String(person.annual_leave_days ?? 21));
  useEffect(() => setLeaveDays(String(person.annual_leave_days ?? 21)), [person.annual_leave_days]);
  const leaveNum = /^\d{1,3}$/.test(leaveDays.trim()) ? Number(leaveDays.trim()) : NaN;
  const leaveOk = Number.isInteger(leaveNum) && leaveNum >= 0 && leaveNum <= 365;
  const [resetOpen, setResetOpen] = useState(false);
  const [password, setPassword] = useState(randomPassword());
  const [newCreds, setNewCreds] = useState<string | null>(null);
  const [signinLink, setSigninLink] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const isSelf = person.id === me.id;
  const isManagerRow = person.role === "manager";

  useEffect(() => setTitle(person.title), [person.title]);
  useEffect(() => setPhone(person.phone ? localDigits(person.phone) : ""), [person.phone]);
  const normalizedPhone = normalizeSaudiMobile(phone);

  async function update(patch: Partial<Profile>, msg: string) {
    setBusy(true);
    try {
      const { error } = await supabase.from("profiles").update(patch).eq("id", person.id);
      if (error) throw error;
      await invalidate("profiles");
      toast(msg);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (password.length < 8) {
      toast("Use at least 8 characters", "error");
      return;
    }
    if (!(await confirm({ title: `Reset ${person.short_name}'s password?`, message: "Their current password stops working straight away.", confirmLabel: "Reset password" }))) return;
    setBusy(true);
    try {
      await adminCall({ action: "reset_password", user_id: person.id, password });
      setNewCreds(password);
      setResetOpen(false);
      await invalidate("profiles");
      toast("Password reset");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  async function makeSigninLink() {
    setLinkBusy(true);
    setCopied(false);
    try {
      const r = await adminCall<{ link: string }>({ action: "signin_link", user_id: person.id, to: "/updates?tab=week", origin: window.location.origin });
      setSigninLink(r.link);
      // Put it on the clipboard straight away, so it's ready to paste into a message.
      if (await copyText(r.link)) {
        setCopied(true);
        toast("Sign-in link copied");
      }
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLinkBusy(false);
    }
  }

  const linkMessage = (link: string) => `Hi ${person.short_name}, tap this to open your Northcroft weekly update. It signs you in, no password:\n${link}`;

  async function setActive(active: boolean) {
    const ok = await confirm(
      active
        ? { title: `Restore ${person.short_name}'s access?`, message: "They'll be able to sign in again with their password.", confirmLabel: "Restore access" }
        : {
            title: `Switch off ${person.short_name}'s access?`,
            message: "They're signed out everywhere and can't sign in. Their tasks and history stay in place. You can restore access later.",
            confirmLabel: "Switch off access",
            danger: true,
          },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await adminCall({ action: "set_active", user_id: person.id, active });
      await invalidate("profiles");
      toast(active ? "Access restored" : "Access switched off");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={person.full_name}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="row">
          <Avatar person={person} size={56} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="bold">{person.full_name}</div>
            <div className="muted small ellipsis">{person.email}</div>
            <div style={{ marginTop: 6 }}>
              <RoleBadge p={person} />
            </div>
          </div>
        </div>

        <div className="solid stack" style={{ padding: "4px 16px", gap: 0, borderRadius: 10 }}>
          <div className="setting-row">
            <div className="grow">
              <b>Can assign tasks</b>
              <small>
                {isManagerRow
                  ? "Managers can always assign tasks, post announcements and review work."
                  : "Lets them create and assign tasks, review work, post announcements and see the team's attendance."}
              </small>
            </div>
            <Switch
              checked={isManagerRow || person.can_assign}
              disabled={isManagerRow || busy || !person.active}
              onChange={(v) => update({ can_assign: v }, v ? `${person.short_name} can now assign tasks` : `${person.short_name} can no longer assign tasks`)}
              label="Can assign tasks"
            />
          </div>
          <div className="setting-row">
            <div className="grow">
              <b>Checks in and out</b>
              <small>Off for people who don't record attendance. They get no Check in tab and aren't shown as missing or late.</small>
            </div>
            <Switch
              checked={!person.attendance_exempt}
              disabled={busy || !person.active}
              onChange={(v) =>
                update({ attendance_exempt: !v }, v ? `${person.short_name} now checks in` : `${person.short_name} no longer needs to check in`)
              }
              label="Checks in and out"
            />
          </div>
          {!person.attendance_exempt && (
            <div className="setting-row" style={{ flexWrap: "wrap" }}>
              <Field label="Annual leave days a year" className="grow" hint="Working days. 21 for most people, 30 after five years.">
                <input
                  className="input"
                  inputMode="numeric"
                  value={leaveDays}
                  onChange={(e) => setLeaveDays(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                  aria-invalid={!leaveOk}
                  style={{ maxWidth: 140 }}
                />
              </Field>
              <button
                className="btn small"
                disabled={busy || !leaveOk || leaveNum === (person.annual_leave_days ?? 21)}
                onClick={() => update({ annual_leave_days: leaveNum }, `${person.short_name} now has ${leaveNum} annual leave days a year`)}
                type="button"
                style={{ alignSelf: "flex-end", marginBottom: 4 }}
              >
                Save days
              </button>
            </div>
          )}
          {!person.attendance_exempt && (
            <div className="setting-row">
              <div className="grow">
                <b>Sends a daily update</b>
                <small>Before checking out they say how far each task got and what they did on it. A reminder goes at 5:00 pm.</small>
              </div>
              <Switch
                checked={person.daily_update === true}
                disabled={busy || !person.active}
                onChange={(v) =>
                  update({ daily_update: v }, v ? `${person.short_name} now sends a daily update` : `${person.short_name} no longer sends a daily update`)
                }
                label="Sends a daily update"
              />
            </div>
          )}
          {!person.attendance_exempt && settings?.break_rules_on !== false && (
            <div className="setting-row">
              <div className="grow">
                <b>Follows break rules</b>
                <small>Taps Start break and Close break when going out at lunch, and confirms they're in the office when staying in.</small>
              </div>
              <Switch
                checked={person.break_rules !== false}
                disabled={busy || !person.active}
                onChange={(v) =>
                  update({ break_rules: v }, v ? `${person.short_name} now follows break rules` : `${person.short_name} no longer follows break rules`)
                }
                label="Follows break rules"
              />
            </div>
          )}
          {(isManagerRow || person.can_assign) && (
            <div className="setting-row">
              <div className="grow">
                <b>Sees check-in times</b>
                <small>Off: they see who is present, absent or on leave, but not check-in or check-out times or places.</small>
              </div>
              <Switch
                checked={person.attendance_times !== false}
                disabled={busy || !person.active}
                onChange={(v) =>
                  update({ attendance_times: v }, v ? `${person.short_name} now sees check-in times` : `${person.short_name} now sees present or absent only`)
                }
                label="Sees check-in times"
              />
            </div>
          )}
          <div className="setting-row">
            <div className="grow">
              <b>Can be given tasks</b>
              <small>Off for someone who only gives out work. Nobody else can assign them a task; they can still give themselves one.</small>
            </div>
            <Switch
              checked={person.assignable !== false}
              disabled={busy || !person.active}
              onChange={(v) =>
                update({ assignable: v }, v ? `Tasks can now be given to ${person.short_name}` : `Nobody else can give ${person.short_name} tasks now`)
              }
              label="Can be given tasks"
            />
          </div>
          <div className="setting-row" style={{ flexWrap: "wrap" }}>
            <Field label="Job title" className="grow">
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <button
              className="btn small"
              disabled={busy || !title.trim() || title === person.title}
              onClick={() => update({ title: title.trim() }, "Title updated")}
              type="button"
              style={{ alignSelf: "flex-end", marginBottom: 4 }}
            >
              Save title
            </button>
          </div>
          <div className="setting-row" style={{ flexWrap: "wrap" }}>
            <Field label="Mobile number" className="grow">
              <PhoneInput value={phone} onChange={setPhone} invalid={phone.length > 0 && !normalizedPhone} />
            </Field>
            <button
              className="btn small"
              disabled={busy || !normalizedPhone || normalizedPhone === person.phone}
              onClick={() => update({ phone: normalizedPhone }, "Mobile number updated")}
              type="button"
              style={{ alignSelf: "flex-end", marginBottom: 4 }}
            >
              Save number
            </button>
          </div>
        </div>

        {!isSelf && person.phone && (
          <div className="row wrap" style={{ gap: 8 }}>
            <WhatsAppButton person={person} variant="button" />
            <a className="btn" href={`tel:${person.phone}`}>
              Call {person.short_name}
            </a>
          </div>
        )}

        {!isSelf && (
          <div className="stack" style={{ gap: 10 }}>
            <b>Password</b>
            {newCreds ? (
              <Credentials name={person.short_name} email={person.email} password={newCreds} />
            ) : resetOpen ? (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row">
                  <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="New temporary password" style={{ fontFamily: "ui-monospace, Menlo, monospace" }} />
                  <button className="icon-btn" onClick={() => setPassword(randomPassword())} aria-label="Make a new password" type="button">
                    <RefreshCw />
                  </button>
                </div>
                <div className="row wrap">
                  <button className="btn primary small" onClick={resetPassword} disabled={busy} type="button">
                    <KeyRound /> Set this password
                  </button>
                  <button className="btn small" onClick={() => setResetOpen(false)} type="button">
                    Cancel
                  </button>
                </div>
                <div className="muted small">{person.short_name} will be asked to change it when they next sign in.</div>
              </div>
            ) : (
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setResetOpen(true)} type="button">
                <KeyRound /> Reset password
              </button>
            )}
          </div>
        )}

        {!isSelf && (
          <div className="stack" style={{ gap: 10 }}>
            <b>One-tap sign-in link</b>
            {signinLink ? (
              <div className="stack" style={{ gap: 10 }}>
                <div className="cred-box" style={{ wordBreak: "break-all" }}>
                  <span className="small" style={{ fontFamily: "ui-monospace, Menlo, monospace" }}>{signinLink}</span>
                </div>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button
                    className="btn small"
                    type="button"
                    onClick={async () => {
                      const ok = await copyText(signinLink);
                      setCopied(ok);
                      toast(ok ? "Sign-in link copied" : "Couldn't copy, select and copy it", ok ? "success" : "error");
                    }}
                  >
                    {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
                  </button>
                  {person.phone && (
                    <a className="btn small" href={whatsappLink(person.phone, linkMessage(signinLink))} target="_blank" rel="noreferrer">
                      <Send /> Send on WhatsApp
                    </a>
                  )}
                  {typeof navigator !== "undefined" && "share" in navigator && (
                    <button className="btn small" type="button" onClick={() => navigator.share({ text: linkMessage(signinLink) }).catch(() => {})}>
                      <Send /> Share
                    </button>
                  )}
                  <button className="btn small ghost" type="button" onClick={() => setSigninLink(null)}>
                    Done
                  </button>
                </div>
                <div className="muted small">
                  Single-use, and it stops working after about an hour. {person.short_name} taps it, lands on the weekly update signed in, and stays signed in on that phone.
                </div>
              </div>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                <button className="btn" style={{ alignSelf: "flex-start" }} onClick={makeSigninLink} disabled={linkBusy || !person.active} type="button">
                  <Link2 /> {linkBusy ? "Making the link..." : "Make a sign-in link"}
                </button>
                <div className="muted small">
                  A link that signs {person.short_name} into their own account with no password and opens the weekly update. Send it to them; it's single-use and expires.
                </div>
              </div>
            )}
          </div>
        )}

        {!isSelf && !isManagerRow && (
          <div className="stack" style={{ gap: 10 }}>
            <b>Access</b>
            {person.active ? (
              <button className="btn danger" style={{ alignSelf: "flex-start" }} onClick={() => setActive(false)} disabled={busy} type="button">
                <UserX /> Switch off access
              </button>
            ) : (
              <button className="btn success" style={{ alignSelf: "flex-start" }} onClick={() => setActive(true)} disabled={busy} type="button">
                <UserCheck /> Restore access
              </button>
            )}
          </div>
        )}
        {isSelf && (
          <div className="row muted small">
            <ShieldCheck size={18} /> This is you. Change your own password in Settings, then Password.
          </div>
        )}
      </div>
    </Sheet>
  );
}

function AddPerson({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const [fullName, setFullName] = useState("");
  const [shortName, setShortName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("Quantity Surveyor");
  const [canAssign, setCanAssign] = useState(false);
  const [password, setPassword] = useState(randomPassword());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; email: string; password: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFullName("");
    setShortName("");
    setEmail("");
    setTitle("Quantity Surveyor");
    setCanAssign(false);
    setPassword(randomPassword());
    setDone(null);
  }, [open]);

  async function create() {
    const e = email.trim().toLowerCase();
    if (!fullName.trim()) return toast("Enter their full name", "error");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast("Enter a valid work email", "error");
    if (password.length < 8) return toast("The password needs at least 8 characters", "error");
    setBusy(true);
    try {
      await adminCall({
        action: "create_user",
        email: e,
        full_name: fullName.trim(),
        short_name: (shortName.trim() || fullName.trim().split(/\s+/)[0]).replace(/\s+/g, ""),
        title: title.trim() || "Quantity Surveyor",
        can_assign: canAssign,
        password,
      });
      await invalidate("profiles");
      setDone({ name: shortName.trim() || fullName.trim().split(/\s+/)[0], email: e, password });
      toast(`${fullName.trim()} added to the team`);
    } catch (err) {
      const msg = errorMessage(err);
      toast(/already been registered|already exists/i.test(msg) ? "Someone with that email already has an account." : msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={done ? "Person added" : "Add a team member"}
      footer={
        done ? (
          <button className="btn primary" onClick={onClose} type="button">
            Done
          </button>
        ) : (
          <>
            <button className="btn" onClick={onClose} type="button">
              Cancel
            </button>
            <button className="btn primary" onClick={create} disabled={busy} type="button">
              <UserPlus /> {busy ? "Adding..." : "Add person"}
            </button>
          </>
        )
      }
    >
      {done ? (
        <div className="stack" style={{ gap: 14 }}>
          <p>
            <b>{done.name}</b> can sign in now. Send them these details:
          </p>
          <Credentials name={done.name} email={done.email} password={done.password} />
        </div>
      ) : (
        <div className="form-grid">
          <Field label="Full name">
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus />
          </Field>
          <Field label="Short name" hint="Used for @mentions">
            <input className="input" value={shortName} onChange={(e) => setShortName(e.target.value.replace(/\s+/g, ""))} />
          </Field>
          <Field label="Work email" className="full">
            <input className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@northcroftme.com" />
          </Field>
          <Field label="Job title">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Temporary password">
            <div className="row">
              <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} style={{ fontFamily: "ui-monospace, Menlo, monospace" }} />
              <button className="icon-btn" onClick={() => setPassword(randomPassword())} aria-label="Make a new password" type="button">
                <RefreshCw />
              </button>
            </div>
          </Field>
          <div className="full setting-row" style={{ borderBottom: 0 }}>
            <div className="grow">
              <b>Can assign tasks</b>
              <small>You can change this any time.</small>
            </div>
            <Switch checked={canAssign} onChange={setCanAssign} label="Can assign tasks" />
          </div>
        </div>
      )}
    </Sheet>
  );
}
