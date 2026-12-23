import { Suspense, useEffect, type ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  BarChart3,
  Timer,
  CalendarDays,
  ChevronLeft,
  CircleCheckBig,
  ClipboardList,
  FileClock,
  FileSpreadsheet,
  FolderKanban,
  House,
  Inbox,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Settings,
  Users,
  CalendarRange,
} from "lucide-react";
import { applyColour, applyPageColour, navColour } from "@/lib/colour";
import { sendsDailyUpdate } from "@/lib/dailyUpdates";
import { openSearch } from "@/lib/search";
import { Avatar, Loading } from "@/components/ui";
import ChangePassword from "@/pages/ChangePassword";
import ProfileSetup from "@/pages/ProfileSetup";
import { SEARCH_SHORTCUT } from "@/components/Search";
import { OfflineBar, OutboxRunner } from "@/components/Offline";
import { QsMark } from "@/components/Brand";
import { ShellHosts, useShell } from "./shell";

function Wallpaper() {
  return (
    <div className="wallpaper" aria-hidden>
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <div className="blob b4" />
      <div className="blob b5" />
    </div>
  );
}

export function Background({ children }: { children: ReactNode }) {
  return (
    <>
      <Wallpaper />
      {children}
    </>
  );
}

/** Sign-in backdrop: the Northcroft tower, softly blurred behind the glass card. */
export function PhotoBackground({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="auth-photo" aria-hidden>
        <div className="img" />
        <div className="shade" />
      </div>
      {children}
    </>
  );
}

// The tab bar's four sections. Everything else opens on top of them, with a back button.
const TAB_ROOTS = ["/", "/my-tasks", "/chats", "/inbox"];

export default function AppShell() {
  const { me, canAssign, location, unread, unacked, chatUnread, subsDue, mainRef, layerRef, ptrRef, skipToContent, back, isRoot, appUpdate } = useShell(TAB_ROOTS);
  // The colourful look, on preview accounts only (lib/colour.ts).
  useEffect(() => {
    applyColour(me.id);
    return () => applyColour(null);
  }, [me.id]);
  useEffect(() => {
    applyPageColour(location.pathname);
  }, [location.pathname]);

  if (me.must_change_password) return <ChangePassword forced />;
  // Everyone needs a photo and a mobile number before using the app.
  if (!me.avatar_url || !me.phone) return <ProfileSetup />;

  // The side menu on computers and iPads, in sections, with the accent-coloured icons of a Mac sidebar.
  type Item = { to: string; label: string; icon: typeof House; end?: boolean; count?: number };
  const home: Item = { to: "/", label: "Home", icon: House, end: true };
  const sections: { label: string; items: Item[] }[] = [
    {
      label: "Work",
      items: [
        // Someone who only gives out tasks sees every assigned task there instead of their own.
        { to: "/my-tasks", label: me.assignable === false ? "Assigned tasks" : "My tasks", icon: CircleCheckBig },
        { to: "/projects", label: "Projects", icon: FolderKanban },
        // Every project's VOs in one table, laid out like the VO log spreadsheet.
        { to: "/vo-log", label: "VO log", icon: FileSpreadsheet },
        // Deadlines for what the team has to send, with the days left on each.
        { to: "/submissions", label: "Submissions", icon: FileClock, count: subsDue },
        // The team sends a daily update; managers and seniors read everyone's.
        ...(sendsDailyUpdate(me) || canAssign ? [{ to: "/updates", label: "Daily updates", icon: ClipboardList }] : []),
      ],
    },
    {
      label: "Team",
      items: [
        { to: "/team", label: "Team", icon: Users },
        { to: "/chats", label: "Chats", icon: MessageCircle, count: chatUnread },
        { to: "/calls", label: "Calls", icon: Phone },
        { to: "/announcements", label: "Announcements", icon: Megaphone, count: unacked },
        { to: "/calendar", label: "Calendar", icon: CalendarDays },
        { to: "/inbox", label: "Inbox", icon: Inbox, count: unread },
      ],
    },
    {
      label: "Attendance",
      // People who don't check in see "Attendance" (the team's board) if they manage, otherwise nothing.
      items: !me.attendance_exempt
        ? [{ to: "/attendance", label: "Check in", icon: MapPin }]
        : canAssign
          ? [{ to: "/attendance", label: "Attendance", icon: MapPin }]
          : [],
    },
    {
      label: "Manage",
      items: [
        ...(canAssign ? [{ to: "/week", label: "Weekly summary", icon: CalendarRange }] : []),
        ...(canAssign ? [{ to: "/workload", label: "Workload", icon: BarChart3 }] : []),
        { to: "/time", label: "Time report", icon: Timer },
        { to: "/settings", label: "Settings", icon: Settings },
      ],
    },
  ];
  const navLink = (n: Item) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.end}
      style={{ ["--nav-c" as string]: navColour(n.to) }}
      className={({ isActive }) => (isActive || (n.to === "/chats" && /^\/chats?(\/|$)/.test(location.pathname)) ? "active" : "")}
    >
      <n.icon />
      {n.label}
      {!!n.count && <span className="count">{n.count > 99 ? "99+" : n.count}</span>}
    </NavLink>
  );

  return (
    <div className="app">
      {/* Keyboard users land here first: one Tab, Enter, and they skip the sidebar's links. */}
      <a className="skip-link" href="#main" onClick={skipToContent}>
        Skip to content
      </a>
      <Wallpaper />

      <aside className="sidebar glass">
        <Link to="/" className="brand" aria-label="Northcroft home">
          <QsMark size={34} className="logo-mark" />
          <span>
            <span className="brand-word">Northcroft</span>
            <small>QS Team</small>
          </span>
        </Link>
        <button type="button" className="nav-search" onClick={openSearch} aria-label="Search">
          <Search />
          <span>Search</span>
          <kbd>{SEARCH_SHORTCUT}</kbd>
        </button>
        <nav className="nav">
          {navLink(home)}
          {sections
            .filter((sec) => sec.items.length > 0)
            .map((sec) => (
              <div className="nav-section" key={sec.label} role="group" aria-label={sec.label}>
                <div className="nav-label">{sec.label}</div>
                {sec.items.map(navLink)}
              </div>
            ))}
        </nav>
        <Link to="/more" className="sidebar-user">
          <Avatar person={me} size={36} />
          <span className="meta">
            <b>{me.short_name}</b>
            <span>{me.title}</span>
          </span>
        </Link>
      </aside>

      <header className="topbar">
        <div className="side">
          {!isRoot && (
            <button
              type="button"
              className="bar-btn lg"
              onClick={back}
              aria-label="Back"
            >
              <ChevronLeft />
            </button>
          )}
        </div>
        <div className="title" aria-hidden="true" />
        <div className="side right">
          {location.pathname !== "/more" && (
            <Link to="/more" className="bar-btn avatar-btn" aria-label="Account and more">
              <Avatar person={me} size={36} />
              {!!unacked && <span className="bar-dot" />}
            </Link>
          )}
        </div>
      </header>

      <OfflineBar />
      <OutboxRunner userId={me.id} />

      <main className="main" id="main" ref={mainRef}>
        <div className="ptr" ref={ptrRef} aria-hidden>
          <RefreshCw />
        </div>
        <div className="main-inner" ref={layerRef}>
          <Suspense fallback={<div className="center-screen"><Loading /></div>}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      <div className="tabbar-wrap">
        <nav className="tabbar" aria-label="Main">
          <NavLink to="/" end style={{ ["--nav-c" as string]: navColour("/") }}>
            <House />
            Home
          </NavLink>
          <NavLink to="/my-tasks" style={{ ["--nav-c" as string]: navColour("/my-tasks") }}>
            <CircleCheckBig />
            Tasks
          </NavLink>
          <NavLink to="/chats" className={() => (/^\/chats?(\/|$)/.test(location.pathname) ? "active" : "")} style={{ ["--nav-c" as string]: navColour("/chats") }}>
            <MessageCircle />
            Chats
            {!!chatUnread && <span className="dot">{chatUnread > 99 ? "99+" : chatUnread}</span>}
          </NavLink>
          <NavLink to="/inbox" style={{ ["--nav-c" as string]: navColour("/inbox") }}>
            <Inbox />
            Inbox
            {!!unread && <span className="dot">{unread > 99 ? "99+" : unread}</span>}
          </NavLink>
        </nav>
        <button type="button" className="tab-search" onClick={openSearch} aria-label="Search">
          <Search />
        </button>
      </div>
      <ShellHosts update={appUpdate} />
    </div>
  );
}
