// "What's new": a short list of what changed in the app, shown once to each person after an
// update (a popup when the app opens) and again from More whenever they like. Each item says who
// it's for, so people only see what applies to them.
import type { LucideIcon } from "lucide-react";
import { isNativeApp } from "@/native/platform";
import {
  BellRing,
  Bookmark,
  NotebookPen,
  PhoneCall,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  AlarmClock,
  Hand,
  MousePointerClick,
  Search,
  SlidersHorizontal,
  ClipboardCheck,
  ClockAlert,
  Megaphone,
  Moon,
  Palette,
  Smartphone,
  Sparkles,
  SquareKanban,
  Timer,
  ChartColumn,
  UserRound,
  Users,
} from "lucide-react";

export interface WhatsNewContext {
  /** Checks in and out (not the Commercial Manager). */
  checksIn: boolean;
  /** Answers missed check-in requests (managers, Hassan and Fawaz). */
  approves: boolean;
  /** Sees the team (managers and seniors). */
  canAssign: boolean;
  /** Who their own missed check-in requests go to. */
  approverName: string;
}

export interface WhatsNewItem {
  id: string;
  icon: LucideIcon;
  color: string;
  title: (c: WhatsNewContext) => string;
  body: (c: WhatsNewContext) => string;
  to?: string;
  cta?: string;
  /** Shown only to these people. */
  for?: (c: WhatsNewContext) => boolean;
  /** Needs the missed check-in tables (held back until they're in place). */
  needsCheckinFix?: boolean;
}

export interface Release {
  id: string;
  date: string;
  items: WhatsNewItem[];
}

/** Newest first. Add a release at the top when something new ships. */
export const RELEASES: Release[] = [
  {
    id: "2026-12-11",
    date: "2026-12-11",
    items: [
      {
        id: "liquid-glass-controls",
        icon: Sparkles,
        color: "#374865",
        title: () => "Liquid glass you can touch",
        body: () =>
          "Switches, tabs, tick boxes and dropdowns are now made of real liquid glass that bends the light behind it. The main buttons (Save, Sign in, the + button) are glass too, and \"Saved\" messages and \"Are you sure?\" questions rise as glass panes. If you'd rather have plain controls, turn on Reduce transparency in Settings > Appearance.",
        to: "/settings/appearance",
        cta: "Appearance settings",
      },
      {
        id: "glass-check-in",
        icon: MousePointerClick,
        color: "#1F8A5B",
        title: () => "Check in with one press",
        body: () => "The Check in button now shows you what's happening: it says Checking in while it records you, then Checked in once it's done.",
        to: "/attendance",
        cta: "Open Check in",
        for: (c) => c.checksIn,
      },
      {
        id: "slide-to-approve",
        icon: Hand,
        color: "#9B1C22",
        title: () => "Slide to approve",
        body: () =>
          "Approving a missed check-in or a leave request is now a slide, so nothing gets approved by an accidental tap. Decline is still a button next to it.",
        for: (c) => c.approves,
      },
    ],
  },
  {
    id: "2026-12-03",
    date: "2026-12-03",
    items: [
      {
        id: "dark-standard",
        icon: Moon,
        color: "#374865",
        title: () => "Dark is now the standard look",
        body: () =>
          "The app now opens in Dark for the whole team. If you prefer Light, or want it to follow your phone or computer, choose it in Settings > Appearance and it stays that way.",
        to: "/settings/appearance",
        cta: "Appearance settings",
      },
      {
        id: "sharper-text",
        icon: Sparkles,
        color: "#9B1C22",
        title: () => "Sharper text on the glass",
        body: () =>
          "The white glow behind text is gone. The glass is a little more frosted instead, so everything stays easy to read. Light mode now has navy and red across the whole screen, with no white background.",
      },
    ],
  },
  {
    // Same day again: "2026-12-02-glass" sorts after "2026-12-02-calls", so it is shown as new.
    id: "2026-12-02-glass",
    date: "2026-12-02",
    items: [
      {
        id: "qs-team-glass",
        icon: Palette,
        color: "#374865",
        title: () => "A new look: QS Team Glass",
        body: () =>
          "The app now floats on a slow navy and red colour stage, with clear, thick glass for everything you read and tap. Your place in the app is in navy, the chosen tab or filter in red. Overdue stays red; done is teal and due soon amber. If the glass is hard to read for you, turn on Reduce transparency in Settings > Appearance.",
        to: "/settings/appearance",
        cta: "Appearance settings",
      },
      {
        id: "message-menu",
        icon: Sparkles,
        color: "#9B1C22",
        title: () => "Message actions, right at the message",
        body: () =>
          "Press and hold a message (or right-click it on a computer) and its actions open in a glass menu beside it: a reaction, Reply, Forward, Pin, Copy text, Seen by and Delete.",
      },
    ],
  },
  {
    // Same day as the release below: the id still sorts after it ("2026-12-02-calls" > "2026-12-02"),
    // so people who have seen that one are shown this one.
    id: "2026-12-02-calls",
    date: "2026-12-02",
    items: [
      {
        id: "group-calls",
        icon: PhoneCall,
        color: "#30D158",
        title: () => "Group calls, and video",
        body: () =>
          "Call several people at once from Calls > New call or from a group chat, and add people while you talk. Video works with up to 4 people; on a computer you can share your screen. The small arrow tucks the call away so you can use the app while you talk.",
        to: "/calls?new=1",
        cta: "Start a call",
      },
      {
        id: "call-notes",
        icon: NotebookPen,
        color: "#BF5AF2",
        title: () => "Notes of a call",
        body: () =>
          "Tap Notes during a call to type your own notes, or turn on Write up this call: the call is recorded, everyone on it sees that, and afterwards you get a summary, the decisions and who is to do what. Each action can become a task. The recording is deleted once it is written up.",
        to: "/calls",
        cta: "Open Calls",
      },
      {
        id: "calls-ring",
        icon: BellRing,
        color: "#FF9F0A",
        title: () => "Calls that reach people",
        body: () =>
          "A call now rings again every few seconds on the other person's phone until they answer, shows when they open the app, and leaves Missed call if you hang up first. Keep notifications turned on for Northcroft so calls can reach you.",
        to: "/settings",
        cta: "Check notifications",
      },
    ],
  },
  {
    id: "2026-12-02",
    date: "2026-12-02",
    items: [
      {
        id: "vo-log-tracker",
        icon: FileSpreadsheet,
        color: "#30B0C7",
        title: () => "The VO log now reads like the tracker",
        body: (c) =>
          `Summary first, then the register in the tracker's own columns, ECJV replies and what each variation covers. Download Excel gives the same workbook.${c.canAssign ? " Update from Excel loads a newer tracker and shows what will change first." : ""}`,
        to: "/vo-log",
        cta: "Open the VO log",
      },
      {
        id: "vo-needs-action",
        icon: ClipboardList,
        color: "#FF3B30",
        title: () => "VO log: what needs action",
        body: (c) =>
          `A list of entries past their 35-day date, ready to submit, past their expected date or waiting on ECJV.${c.canAssign ? " Remind sends a note to the entry's owners." : ""}`,
        to: "/vo-log?view=action",
        cta: "See the list",
      },
      {
        id: "quick-actions",
        icon: Search,
        color: "#007AFF",
        title: () => "Search can do things too",
        body: () => "Open Search and pick New task, Check in or out, Request leave or Add event, or type the name of any screen to go there. On a computer, Ctrl K opens it.",
      },
      {
        id: "saved-views",
        icon: Bookmark,
        color: "#34C759",
        title: () => "Your filters are remembered",
        body: () => "Tasks, the VO log and Submissions open the way you left them. Set a filter and tap Save view to keep it under a name on this device.",
      },
      {
        id: "week-summary",
        icon: CalendarRange,
        color: "#5856D6",
        title: () => "The week on one page",
        body: () => "Weekly summary adds up the team's week: tasks finished and late, hours, attendance and the VO log's changes. It prints as a document and downloads as Excel.",
        to: "/week",
        cta: "Open Weekly summary",
        for: (c) => c.canAssign,
      },
      {
        id: "easier-to-read",
        icon: Palette,
        color: "#8E8E93",
        title: () => "Easier to read and to tap",
        body: () => "Dates, hints and labels are darker, small buttons answer to a larger area under your thumb, and Projects shows more on a screen.",
      },
    ],
  },
  {
    id: "2026-11-26",
    date: "2026-11-26",
    items: [
      {
        id: "apple-look",
        icon: Palette,
        color: "#007AFF",
        title: () => "A cleaner look, made like Apple's own apps",
        body: () =>
          "One design in Light, Dark or Automatic, with Liquid Glass bars that float over your work. The tab bar is now Home, Tasks, Chats and Inbox, with Search on its own. Everything else is under your photo at the top right.",
        to: "/settings/appearance",
        cta: "Open Appearance",
      },
      {
        id: "press-and-hold",
        icon: Hand,
        color: "#FF9500",
        title: () => "Press and hold for quick actions",
        body: () => "Hold a task, a chat or a notification to start it, mark it read, call someone, open the project or copy the link. On a computer, right-click.",
      },
      {
        id: "catch-up",
        icon: Sparkles,
        color: "#AF52DE",
        title: () => "Catch up on a busy chat",
        body: () => "Tap Catch up in a chat or your inbox for a short summary of what happened and what's waiting on you. Tasks have a Summary button above their comments.",
      },
      {
        id: "search-lists",
        icon: Search,
        color: "#8E8E93",
        title: () => "Search in every list",
        body: () => "Tasks, chats, your inbox and projects each have a search field at the top.",
      },
      {
        id: "make-it-yours",
        icon: SlidersHorizontal,
        color: "#34C759",
        title: () => "Make it yours",
        body: () => "Choose how see-through the glass is, the text size and how roomy the lists are. In the iPhone app you can also pick the app icon.",
        to: "/settings/appearance",
        cta: "Open Appearance",
      },
      {
        id: "iphone-more",
        icon: Smartphone,
        color: "#5856D6",
        title: () => "More on your iPhone",
        body: () =>
          "The widget has a Check in button and comes in a large size and a round lock screen size. Ask Siri \"What's due today in Northcroft\". Add Northcroft to a Focus to keep chats quiet while you work.",
        for: () => isNativeApp(),
      },
    ],
  },
  {
    id: "2026-11-22",
    date: "2026-11-22",
    items: [
      {
        id: "missed-checkin",
        icon: ClockAlert,
        color: "#BF5AF2",
        title: (c) => `Forgot to check in? Ask ${c.approverName}`,
        body: (c) => `Pick the day and the times you came in and left. Once ${c.approverName} approves it, it's in your attendance. Up to 3 a month.`,
        to: "/attendance",
        cta: "Open Check in",
        for: (c) => c.checksIn,
        needsCheckinFix: true,
      },
      {
        id: "checkin-reminder",
        icon: AlarmClock,
        color: "#FF9F0A",
        title: () => "A reminder when you haven't checked in",
        body: (c) => `Open the app after office hours start without checking in, and it reminds you, with a quick way to ask ${c.approverName}.`,
        for: (c) => c.checksIn,
      },
      {
        id: "approve-missed",
        icon: ClipboardCheck,
        color: "#5E5CE6",
        title: () => "Missed check-ins to approve",
        body: () => "When someone forgets to check in, their request pops up when you open the app. Approve or decline it right there.",
        to: "/attendance",
        cta: "Open Attendance",
        for: (c) => c.approves,
        needsCheckinFix: true,
      },
      {
        id: "announcement-popups",
        icon: Megaphone,
        color: "#F13E44",
        title: () => "Announcements pop up",
        body: () => "New announcements show when you open the app. Ones that need acknowledging keep showing until you press Acknowledge.",
        to: "/announcements",
        cta: "Open Announcements",
      },
      {
        id: "home-photo",
        icon: UserRound,
        color: "#0A84FF",
        title: () => "Your photo on Home",
        body: () => "Your photo now sits next to the greeting on Home. Tap it to see your profile.",
      },
      {
        id: "photos-names",
        icon: Users,
        color: "#30D158",
        title: () => "Photos next to names",
        body: () => "Everyone's photo shows next to their name on tasks, comments, files and registers.",
      },
      {
        id: "stopwatch",
        icon: Timer,
        color: "#0FA37F",
        title: () => "A stopwatch on every task",
        body: () => "Start it on any task you're on, and Home shows who's working on what right now. It stops by itself when you check out.",
        to: "/my-tasks",
        cta: "Open My tasks",
      },
      {
        id: "time-report",
        icon: ChartColumn,
        color: "#0FA37F",
        title: () => "Time report",
        body: (c) =>
          c.canAssign
            ? "How long the team spent on each task, by person or by task, with an Excel download."
            : "How long you spent on each task this week, with an Excel download.",
        to: "/time",
        cta: "Open Time report",
      },
      {
        id: "task-board",
        icon: SquareKanban,
        color: "#5E5CE6",
        title: () => "Board view in My tasks",
        body: () => "Switch My tasks to Board, then drag a task from To do to In progress, or drag it to In review to hand it in.",
        to: "/my-tasks",
        cta: "Open My tasks",
      },
      {
        id: "motion",
        icon: Sparkles,
        color: "#FF9F0A",
        title: () => "Smoother screens",
        body: () => "Cards open into their page, numbers roll up, and the deadline countdown flips.",
      },
      {
        id: "aurora",
        icon: Palette,
        color: "#1B3570",
        title: () => "A new look: Aurora glass",
        body: () => "Try it in Settings, Appearance. Your current look stays until you switch.",
        to: "/settings/appearance",
        cta: "Open Appearance",
      },
      {
        id: "shortcuts",
        icon: Smartphone,
        color: "#3A6EA5",
        title: () => "Shortcuts on the app icon",
        body: () => "On your phone, press and hold the Northcroft icon for Check in, New task, Daily update and Time report.",
      },
    ],
  },
];

export const LATEST = RELEASES[0];

const key = (userId: string) => `nc-whatsnew-seen:${userId}`;

/** The release this person last saw, or null. */
export function seenRelease(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId));
  } catch {
    return null;
  }
}

export function markReleaseSeen(userId: string, id = LATEST.id) {
  try {
    localStorage.setItem(key(userId), id);
  } catch {
    /* private mode: shows again next time */
  }
}

/** Releases newer than the one this person last saw (all of them if they've seen none), newest first. */
export function releasesSince(seen: string | null): Release[] {
  return RELEASES.filter((r) => !seen || r.id > seen);
}

/** The items of these releases that apply to this person, newest release first. */
export function itemsFor(releases: Release[], c: WhatsNewContext, checkinFixReady: boolean): WhatsNewItem[] {
  return releases.flatMap((r) => r.items).filter((i) => (!i.for || i.for(c)) && (!i.needsCheckinFix || checkinFixReady));
}
