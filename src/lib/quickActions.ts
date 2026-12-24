// Quick actions: the things people do most, reachable from Search (and Ctrl+K) without finding the
// right screen first. Each one is a link the screen already understands; nothing here acts on its own.
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  ClipboardList,
  ClipboardPen,
  FileDiff,
  FilePlus2,
  FolderKanban,
  FolderPlus,
  Home,
  Inbox,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  PhoneCall,
  Send,
  Settings,
  SquareCheckBig,
  SquarePlus,
  Timer,
  TreePalm,
  Users,
} from "lucide-react";

export interface QuickAction {
  id: string;
  label: string;
  /** One short line under the label. */
  hint: string;
  /** Extra words that should find it. */
  words: string;
  icon: LucideIcon;
  to: string;
  kind: "do" | "go";
}

export interface ActionContext {
  /** Hassan and the seniors: can add projects and announcements, see Workload and the Time report. */
  canAssign: boolean;
  /** Someone who checks in and sends a daily update (not the Commercial Head). */
  checksIn: boolean;
  sendsUpdate: boolean;
}

export function quickActions(ctx: ActionContext): QuickAction[] {
  const list: (QuickAction | false)[] = [
    { id: "new-task", kind: "do", label: "New task", hint: "Give someone a task, or note one for yourself", words: "add create assign todo", icon: SquarePlus, to: "/my-tasks?new=1" },
    ctx.checksIn && { id: "check-in", kind: "do", label: "Check in or out", hint: "Record the start or end of your day", words: "attendance arrive leave office site checkin checkout", icon: MapPin, to: "/attendance" },
    ctx.sendsUpdate && { id: "send-update", kind: "do", label: "Send today's update", hint: "Say how far your tasks got today", words: "daily update progress report", icon: Send, to: "/updates" },
    ctx.checksIn && { id: "request-leave", kind: "do", label: "Request leave", hint: "Annual, sick or other leave", words: "holiday vacation day off absence ask", icon: TreePalm, to: "/attendance?new=leave" },
    { id: "new-call", kind: "do", label: "New call", hint: "Voice or video, one person or a group", words: "phone ring video group meeting talk", icon: PhoneCall, to: "/calls?new=1" },
    { id: "new-submission", kind: "do", label: "New submission", hint: "Something the team has to send, with its deadline", words: "add deadline vo boq payment letter", icon: FilePlus2, to: "/submissions?new=1" },
    { id: "add-event", kind: "do", label: "Add event", hint: "A meeting, site visit or deadline on the calendar", words: "new calendar meeting visit", icon: CalendarPlus, to: "/calendar?new=1" },
    ctx.canAssign && { id: "new-project", kind: "do", label: "New project", hint: "Add a project to the list", words: "add create", icon: FolderPlus, to: "/projects?new=1" },
    ctx.canAssign && { id: "new-announcement", kind: "do", label: "New announcement", hint: "Tell the whole team something", words: "post news notice", icon: Megaphone, to: "/announcements?new=1" },
    { id: "vo-followups", kind: "do", label: "VO log: needs action", hint: "Past due, waiting on ECJV, or ready to submit", words: "variation follow up late overdue reminder ei", icon: ClipboardList, to: "/vo-log?view=action" },
    { id: "go-home", kind: "go", label: "Home", hint: "", words: "dashboard start", icon: Home, to: "/" },
    { id: "go-tasks", kind: "go", label: "My tasks", hint: "", words: "todo list", icon: SquareCheckBig, to: "/my-tasks" },
    { id: "go-targets", kind: "go", label: "Programme", hint: "", words: "targets ei dates plan gantt timeline deadline", icon: CalendarRange, to: "/targets" },
    { id: "go-projects", kind: "go", label: "Projects", hint: "", words: "", icon: FolderKanban, to: "/projects" },
    { id: "go-vo", kind: "go", label: "VO log", hint: "", words: "variations vos ei tracker register", icon: FileDiff, to: "/vo-log" },
    { id: "go-submissions", kind: "go", label: "Submissions", hint: "", words: "deadlines", icon: ClipboardPen, to: "/submissions" },
    { id: "go-updates", kind: "go", label: "Daily updates", hint: "", words: "weekly", icon: Send, to: "/updates" },
    { id: "go-team", kind: "go", label: "Team", hint: "", words: "people staff", icon: Users, to: "/team" },
    { id: "go-chats", kind: "go", label: "Chats", hint: "", words: "messages", icon: MessageCircle, to: "/chats" },
    { id: "go-calls", kind: "go", label: "Calls", hint: "", words: "phone ring", icon: Phone, to: "/calls" },
    { id: "go-announcements", kind: "go", label: "Announcements", hint: "", words: "news", icon: Megaphone, to: "/announcements" },
    { id: "go-calendar", kind: "go", label: "Calendar", hint: "", words: "dates events", icon: CalendarDays, to: "/calendar" },
    { id: "go-inbox", kind: "go", label: "Inbox", hint: "", words: "notifications", icon: Inbox, to: "/inbox" },
    { id: "go-attendance", kind: "go", label: ctx.checksIn ? "Check in" : "Attendance", hint: "", words: "attendance leave", icon: MapPin, to: "/attendance" },
    ctx.canAssign && { id: "go-week", kind: "go", label: "Weekly summary", hint: "", words: "week report review team", icon: CalendarRange, to: "/week" },
    ctx.canAssign && { id: "go-workload", kind: "go", label: "Workload", hint: "", words: "capacity", icon: BarChart3, to: "/workload" },
    { id: "go-time", kind: "go", label: "Time report", hint: "", words: "hours stopwatch", icon: Timer, to: "/time" },
    { id: "go-settings", kind: "go", label: "Settings", hint: "", words: "profile appearance password notifications", icon: Settings, to: "/settings" },
  ];
  return list.filter(Boolean) as QuickAction[];
}

/** Actions whose name or extra words start with, or contain, every word typed. */
export function matchActions(all: QuickAction[], q: string): QuickAction[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = all
    .map((a) => {
      const label = a.label.toLowerCase();
      const hay = `${label} ${a.words}`;
      if (!words.every((w) => hay.includes(w))) return null;
      // Names that start with what was typed come first, then names that contain it, then extra words.
      const score = label.startsWith(words[0]) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2;
      return { a, score };
    })
    .filter(Boolean) as { a: QuickAction; score: number }[];
  return scored.sort((x, y) => x.score - y.score || Number(x.a.kind === "go") - Number(y.a.kind === "go")).map((x) => x.a);
}
