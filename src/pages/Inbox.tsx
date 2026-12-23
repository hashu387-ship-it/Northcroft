import "@/styles/comms.css";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Archive, ArchiveRestore, ArrowUpRight, AtSign, Bell, BellRing, Building2, CalendarClock, CalendarDays, CalendarRange, CheckCheck, CircleCheck, ClipboardCheck, ClipboardList, Clock, ClockAlert, Coffee, FileClock, FileText, Hourglass, Inbox as InboxIcon, Layers, ListChecks, LogIn, LogOut, Mail, MailOpen, MapPin, Megaphone, MessageCircle, MessagesSquare, Pause, RotateCcw, Send, Sparkles, SquareCheckBig, TreePalm, TriangleAlert, type LucideIcon, NotebookPen, PhoneCall, PhoneMissed } from "lucide-react";
import { PageHead } from "@/components/PageHead";
import { SwipeRow } from "@/components/Swipe";
import { MenuTarget } from "@/components/ContextMenu";
import { CatchUpSheet } from "@/components/CatchUp";
import { Avatar, Empty, Loading, matchesSearch, SearchField, Segmented, useToast } from "@/components/ui";
import { useInvalidate, usePeople, useTasks } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { errorMessage, supabase } from "@/lib/supabase";
import { dateOf, diffDays, timeAgo, todayISO } from "@/lib/time";
import type { Notification } from "@/lib/types";
import { useNotifications } from "./home/data";

type View = "all" | "unread" | "mentions" | "assigned" | "by_me" | "archived";

const TYPE_META: Record<string, { icon: LucideIcon; color: string; label: string }> = {
  task_assigned: { icon: SquareCheckBig, color: "#0A84FF", label: "New task" },
  task_submitted: { icon: Send, color: "#BF5AF2", label: "Submitted for review" },
  task_approved: { icon: CircleCheck, color: "#30D158", label: "Approved" },
  task_changes: { icon: RotateCcw, color: "#FF9F0A", label: "Changes requested" },
  task_reopened: { icon: RotateCcw, color: "#FF9F0A", label: "Reopened" },
  task_updated: { icon: CalendarClock, color: "#5AC8FA", label: "Task updated" },
  task_request: { icon: Hourglass, color: "#BF5AF2", label: "Task to approve" },
  task_request_approved: { icon: CircleCheck, color: "#30D158", label: "Task approved" },
  task_request_declined: { icon: RotateCcw, color: "#FF3B30", label: "Task turned down" },
  task_hold: { icon: Pause, color: "#FF9F0A", label: "On hold" },
  your_day: { icon: SquareCheckBig, color: "#0A84FF", label: "Your day" },
  daily_update: { icon: ClipboardList, color: "#0A84FF", label: "Daily update" },
  daily_update_edit: { icon: ClipboardList, color: "#0A84FF", label: "Daily update" },
  daily_update_reply: { icon: MessageCircle, color: "#FF9F0A", label: "Blocker reply" },
  weekly_update: { icon: CalendarRange, color: "#30B0C7", label: "Weekly update" },
  weekly_check: { icon: ClipboardCheck, color: "#0A84FF", label: "Check your weekly update" },
  weekly_checked: { icon: ClipboardCheck, color: "#30D158", label: "Weekly update sent back" },
  checklist_assigned: { icon: ListChecks, color: "#0A84FF", label: "Checklist step" },
  mention: { icon: AtSign, color: "#FF375F", label: "Mention" },
  comment: { icon: MessageCircle, color: "#30B0C7", label: "Comment" },
  chat: { icon: MessagesSquare, color: "#30D158", label: "Message" },
  group_added: { icon: MessagesSquare, color: "#30D158", label: "Group" },
  announcement: { icon: Megaphone, color: "#FF9F0A", label: "Announcement" },
  ack_nudge: { icon: BellRing, color: "#FF9F0A", label: "Reminder" },
  due_soon: { icon: Clock, color: "#FF9F0A", label: "Due soon" },
  due_today: { icon: Clock, color: "#FF9F0A", label: "Due today" },
  overdue: { icon: TriangleAlert, color: "#FF3B30", label: "Overdue" },
  review_digest: { icon: ClipboardList, color: "#BF5AF2", label: "Review" },
  call: { icon: PhoneCall, color: "#30D158", label: "Call" },
  missed_call: { icon: PhoneMissed, color: "#FF3B30", label: "Missed call" },
  call_notes: { icon: NotebookPen, color: "#BF5AF2", label: "Call notes" },
  event: { icon: CalendarDays, color: "#0A84FF", label: "Calendar" },
  event_today: { icon: CalendarDays, color: "#0A84FF", label: "Today" },
  vo_assigned: { icon: FileText, color: "#BF5AF2", label: "Variation" },
  vo_update: { icon: FileText, color: "#BF5AF2", label: "Variation" },
  vo_due: { icon: FileText, color: "#FF3B30", label: "Variation" },
  boq_assigned: { icon: Layers, color: "#30B0C7", label: "BOQ" },
  boq_update: { icon: Layers, color: "#30B0C7", label: "BOQ" },
  boq_due: { icon: Layers, color: "#FF3B30", label: "BOQ" },
  submission: { icon: FileClock, color: "#DC6B19", label: "Submission" },
  submission_due: { icon: FileClock, color: "#FF3B30", label: "Submission due" },
  register: { icon: ClipboardList, color: "#0A84FF", label: "EIs and registers" },
  checkin_reminder: { icon: LogIn, color: "#0A84FF", label: "Check in" },
  checkout_reminder: { icon: LogOut, color: "#FF9F0A", label: "Check out" },
  checkin_request: { icon: ClockAlert, color: "#BF5AF2", label: "Missed check-in to approve" },
  checkin_answer: { icon: ClockAlert, color: "#30B0C7", label: "Missed check-in" },
  leave_request: { icon: TreePalm, color: "#BF5AF2", label: "Leave to approve" },
  leave_update: { icon: TreePalm, color: "#30B0C7", label: "Leave" },
  leave_approved: { icon: TreePalm, color: "#30D158", label: "Leave approved" },
  leave_declined: { icon: TreePalm, color: "#FF3B30", label: "Leave declined" },
  leave_cancelled: { icon: TreePalm, color: "#5B74A8", label: "Leave cancelled" },
  break_prompt: { icon: Coffee, color: "#FF9F0A", label: "Lunch break" },
  break_left: { icon: Coffee, color: "#FF9F0A", label: "Lunch break" },
  break_over: { icon: Coffee, color: "#FF3B30", label: "Lunch break" },
  break_late: { icon: Coffee, color: "#FF3B30", label: "Break over" },
  break_away: { icon: MapPin, color: "#FF3B30", label: "Away from the office" },
  office_confirm: { icon: Building2, color: "#0A84FF", label: "Office check" },
  office_missed: { icon: Building2, color: "#FF9F0A", label: "Office check" },
  office_outside: { icon: MapPin, color: "#FF9F0A", label: "Office check" },
  lunch_digest: { icon: Building2, color: "#FF9F0A", label: "Office check" },
  test: { icon: Bell, color: "#5B74A8", label: "Test" },
};
const ASSIGNED = new Set(["task_assigned", "checklist_assigned", "vo_assigned", "boq_assigned"]);

function meta(type: string) {
  return TYPE_META[type] ?? { icon: Bell, color: "#5B74A8", label: "Update" };
}

export default function Inbox() {
  const me = useMe();
  const people = usePeople();
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [view, setView] = useState<View>("all");
  const [catchUpOpen, setCatchUp] = useState(false);
  const [search, setSearch] = useState("");
  const q = useNotifications(me.id);
  const createdByMe = useTasks({ createdBy: me.id });
  const myTaskIds = useMemo(() => new Set((createdByMe.data ?? []).map((t) => t.id)), [createdByMe.data]);

  const all = q.data ?? [];
  const live = all.filter((n) => !n.archived_at);
  const unreadCount = live.filter((n) => !n.read_at).length;

  const list = useMemo(() => {
    const pick = () => {
    switch (view) {
      case "unread":
        return live.filter((n) => !n.read_at);
      case "mentions":
        return live.filter((n) => n.type === "mention");
      case "assigned":
        return live.filter((n) => ASSIGNED.has(n.type));
      case "by_me":
        return live.filter((n) => n.task_id && myTaskIds.has(n.task_id));
      case "archived":
        return all.filter((n) => n.archived_at);
      default:
        return live;
    }
    };
    // Searching looks through the inbox and the archive.
    if (search.trim()) return all.filter((n) => matchesSearch(search, n.title, n.body, people.get(n.actor_id)?.full_name));
    return pick();
  }, [view, all, live, myTaskIds, search, people]);

  const groups = useMemo(() => {
    const today = todayISO();
    const out: { label: string; items: Notification[] }[] = [];
    for (const n of list) {
      const d = diffDays(today, dateOf(n.created_at));
      const label = d <= 0 ? "Today" : d === 1 ? "Yesterday" : d < 7 ? "This week" : "Earlier";
      const g = out.find((x) => x.label === label);
      if (g) g.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }, [list]);

  async function update(ids: string[], patch: Partial<Pick<Notification, "read_at" | "archived_at">>) {
    if (!ids.length) return;
    const { error } = await supabase.from("notifications").update(patch).in("id", ids);
    if (error) toast(errorMessage(error), "error");
    await invalidate("notifications");
  }

  async function open(n: Notification) {
    if (!n.read_at) update([n.id], { read_at: new Date().toISOString() });
    if (n.link) navigate(n.link);
  }

  async function markAllRead() {
    const ids = live.filter((n) => !n.read_at).map((n) => n.id);
    await update(ids, { read_at: new Date().toISOString() });
    toast("All caught up");
  }

  const options: { value: View; label: string; count?: number }[] = [
    { value: "all", label: "All" },
    { value: "unread", label: "Unread", count: unreadCount || undefined },
    { value: "mentions", label: "Mentions" },
    { value: "assigned", label: "Assigned to me" },
    { value: "by_me", label: "Assigned by me" },
    { value: "archived", label: "Archived" },
  ];

  return (
    <div className="page">
      <PageHead
        title="Inbox"
        sub={unreadCount ? `${unreadCount} unread` : "You're all caught up"}
        actions={
          unreadCount > 0 && (
            <div className="row" style={{ gap: 8 }}>
              {unreadCount >= 2 && (
                <button className="btn glassy" onClick={() => setCatchUp(true)}>
                  <Sparkles /> Catch up
                </button>
              )}
              <button className="btn glassy" onClick={markAllRead} aria-label="Mark all read" title="Mark all read">
                <CheckCheck /> <span className="hide-phone">Mark all read</span>
              </button>
            </div>
          )
        }
      />
      <CatchUpSheet target={catchUpOpen ? { kind: "inbox" } : null} onClose={() => setCatchUp(false)} />
      <SearchField value={search} onChange={setSearch} placeholder="Search notifications" />
      {!search.trim() && (
        <div className="inbox-toolbar">
          <Segmented value={view} onChange={setView} options={options} />
        </div>
      )}

      <div className="glass card" style={{ padding: 8 }}>
        {q.isLoading ? (
          <Loading />
        ) : list.length === 0 ? (
          <Empty icon={<InboxIcon />} title={view === "archived" ? "Nothing archived" : view === "unread" ? "No unread notifications" : "Nothing here yet"}>
            {view === "all"
              ? "New tasks, mentions, reviews and announcements will show up here, and on your phone if notifications are on."
              : view === "by_me"
                ? "Updates on tasks you've assigned, like submissions and comments, land here."
                : null}
          </Empty>
        ) : (
          groups.map((g) => (
            <div key={g.label}>
              <div className="section-title" style={{ margin: "10px 10px 4px" }}>
                {g.label}
              </div>
              {g.items.map((n) => {
                const m = meta(n.type);
                const Icon = m.icon;
                const actor = people.get(n.actor_id);
                // On a phone: swipe right to mark read (or unread), left to archive (or bring back).
                const readNow = !n.read_at;
                return (
                  <SwipeRow
                    key={n.id}
                    leading={
                      n.archived_at
                        ? null
                        : {
                            label: readNow ? "Read" : "Unread",
                            icon: readNow ? <MailOpen /> : <Mail />,
                            color: "#0a84ff",
                            run: () => update([n.id], { read_at: readNow ? new Date().toISOString() : null }),
                          }
                    }
                    trailing={{
                      label: n.archived_at ? "Back to inbox" : "Archive",
                      icon: n.archived_at ? <ArchiveRestore /> : <Archive />,
                      color: n.archived_at ? "#5b74a8" : "#e67e00",
                      leave: true,
                      run: () =>
                        update([n.id], n.archived_at ? { archived_at: null } : { archived_at: new Date().toISOString(), read_at: n.read_at ?? new Date().toISOString() }),
                    }}
                  >
                    <MenuTarget
                      title={n.title}
                      items={() => [
                        { label: "Open", icon: <ArrowUpRight />, run: () => open(n) },
                        !n.archived_at && {
                          label: readNow ? "Mark as read" : "Mark as unread",
                          icon: readNow ? <MailOpen /> : <Mail />,
                          run: () => update([n.id], { read_at: readNow ? new Date().toISOString() : null }),
                        },
                        null,
                        {
                          label: n.archived_at ? "Move back to inbox" : "Archive",
                          icon: n.archived_at ? <ArchiveRestore /> : <Archive />,
                          run: () =>
                            update([n.id], n.archived_at ? { archived_at: null } : { archived_at: new Date().toISOString(), read_at: n.read_at ?? new Date().toISOString() }),
                        },
                      ]}
                    >
                    <div
                      className={clsx("notif", !n.read_at && !n.archived_at && "unread")}
                      role="button"
                      tabIndex={0}
                      onClick={() => open(n)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open(n))}
                    >
                      <span className="lead">
                        {actor ? (
                          <>
                            <Avatar person={actor} size={38} />
                            <span className="type" style={{ background: m.color }}>
                              <Icon />
                            </span>
                          </>
                        ) : (
                          <span className="sys" style={{ background: `linear-gradient(145deg, ${m.color}, color-mix(in srgb, ${m.color} 70%, #000))` }}>
                            <Icon />
                          </span>
                        )}
                      </span>
                      <span className="content">
                        <span className="t" style={{ display: "block" }}>
                          {n.title}
                        </span>
                        {n.body && <span className="b">{n.body}</span>}
                      </span>
                      <span className="side">
                        <span className="row" style={{ gap: 6 }}>
                          <span className="when">{timeAgo(n.created_at)}</span>
                          {!n.read_at && !n.archived_at && <i className="notice-dot" aria-label="Unread" />}
                        </span>
                        <span className="acts" onClick={(e) => e.stopPropagation()}>
                          {!n.archived_at && (
                            <button
                              className="icon-btn small plain"
                              title={n.read_at ? "Mark as unread" : "Mark as read"}
                              aria-label={n.read_at ? "Mark as unread" : "Mark as read"}
                              onClick={() => update([n.id], { read_at: n.read_at ? null : new Date().toISOString() })}
                            >
                              {n.read_at ? <Mail /> : <MailOpen />}
                            </button>
                          )}
                          <button
                            className="icon-btn small plain"
                            title={n.archived_at ? "Move back to inbox" : "Archive"}
                            aria-label={n.archived_at ? "Move back to inbox" : "Archive"}
                            onClick={() =>
                              update(
                                [n.id],
                                n.archived_at ? { archived_at: null } : { archived_at: new Date().toISOString(), read_at: n.read_at ?? new Date().toISOString() },
                              )
                            }
                          >
                            {n.archived_at ? <ArchiveRestore /> : <Archive />}
                          </button>
                        </span>
                      </span>
                    </div>
                    </MenuTarget>
                  </SwipeRow>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
