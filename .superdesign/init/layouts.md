# Layouts

There is one app shell, `src/layout/AppShell.tsx`, rendered by the `Gate` route element in `src/App.tsx` for every signed-in route (`<Outlet />` inside `<main className="main">`). Sidebar, top bar and tab bar are all **inline JSX inside AppShell** (no separate component files). Providers around it come from `src/main.tsx`: `QueryClientProvider` → `BrowserRouter` → `AuthProvider` → `ToastProvider` → `ConfirmProvider` (the last two are in `src/components/ui.tsx`, see `components.md`).

What the shell renders, top to bottom:
1. `a.skip-link` (hidden until keyboard focus).
2. `<Wallpaper/>` → `.wallpaper` with five `.blob` divs (blobs are `display:none`; the liquid stage paints `.wallpaper::before/::after` with drifting navy and red radial gradients; see `theme.md`).
3. `aside.sidebar.glass` — **computer/iPad only (≥900px)**: floating glass pane 264px wide, 10px from the edges, radius 26. Brand row (`QsMark` 34px tile + "Northcroft" 19px/700 display + "QS Team" 12px), a search capsule with a "⌘K" / "Ctrl K" hint, the nav (Home, then sections "Work", "Team", "Attendance", "Manage", each with a 12px/600 muted label), and the signed-in user row (avatar 36 + name + title) at the bottom. Active link = navy glass capsule (`--qg-glass-primary`, on-primary text). Red count badges.
4. `header.topbar` — **phone only (<900px)**: 52px + safe area, transparent at the top of the page; a soft blurred edge fades in once the page scrolls (`data-scrolled`). Left: round 44px Back button (`.bar-btn.lg`, chevron; `.lg` makes it floating glass) on non-root pages. Centre: an empty `.title` (filled with the page title while scrolled). Right: the user's avatar (36px) linking to `/more`, with a red dot when announcements need acknowledging.
5. `OfflineBar`, `OutboxRunner` (offline banner/queue).
6. `main.main#main > .ptr` (pull-to-refresh spinner) `+ .main-inner` (page transition layer, `data-nav="forward|back|fade|morph|settle"`) `> <Suspense><Outlet/></Suspense>`. Each page renders `div.page` (max-width 1120, page-in animation).
7. `.tabbar-wrap` — **phone only**: floating glass capsule `nav.tabbar` (64px tall, inset 14px left/right, 6px above the home indicator) with four tabs: **Home (`House`), Tasks (`CircleCheckBig`), Chats (`MessageCircle`), Inbox (`Inbox`)**, icon 25px over a 12px label; the active tab is a navy glass pill. A separate round `button.tab-search` (64px circle of glass, `Search` icon) sits to its right. Red number dots for unread chats/inbox. Scrolling down collapses the bar to just the active tab (`data-scroll-down`). A gradient scroll-edge fade sits under it.
8. Global hosts: `PersonCardHost`, `CallHost`, `CelebrationHost`, `AppPopups`, `ContextMenuHost`, `SearchHost`, native bridges, `FaceIdLock`, and the `.update-bar` ("A new version of the app is ready" + Update button).

The four tab roots are `TAB_ROOTS = ["/", "/my-tasks", "/chats", "/inbox"]`: on these the top bar has no Back button and switching between them cross-fades; every other page slides in with a Back button.

`--nav-c` / `navColour()` (from `src/lib/colour.ts`) is set on every nav link but is **inert** unless `<html data-colour="on">` (the experimental colourful preview). The real nav palette is ink icons + navy-glass active state.

Other layout-ish wrappers:
- `Background` / `PhotoBackground` (exported from AppShell): the stage behind sign-in, password change and profile set-up screens (`.auth-photo` is replaced by the same stage under liquid).
- `src/components/PageHead.tsx`: the per-page title row (see `components.md`); under liquid it is a glass panel (radius 34, padding 14/16).

## `src/layout/AppShell.tsx` (full source)
```tsx
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { isMorphing, morphBack } from "@/lib/morph";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePeople, useUnreadCount } from "@/lib/api";
import { useChats } from "@/lib/chats";
import { useAuth, useMe } from "@/lib/auth";
import { useRealtime } from "@/lib/realtime";
import { applyColour, applyPageColour, navColour } from "@/lib/colour";
import { useSubmissionsDue } from "@/lib/submissions";
import { useOnlineTracking } from "@/lib/online";
import { registerServiceWorker, setBadge, syncPushSubscription } from "@/lib/push";
import { useAppUpdates } from "@/lib/updates";
import { sendsDailyUpdate } from "@/lib/dailyUpdates";
import { supabase } from "@/lib/supabase";
import { Avatar, Loading } from "@/components/ui";
import ChangePassword from "@/pages/ChangePassword";
import ProfileSetup from "@/pages/ProfileSetup";
import { ContextMenuHost } from "@/components/ContextMenu";
import { PersonCardHost } from "@/components/People";
import { CallHost } from "@/calls/CallScreen";
import { CelebrationHost } from "@/components/Celebration";
import { AppPopups } from "@/components/AppPopups";
import { isAndroidApp, isNativeApp } from "@/native/platform";
import { FaceIdLock } from "@/native/FaceIdLock";

// The iPhone app's own parts (notification buttons, check-in at the office, share sheet); never loaded in a browser.
const NativeBridge = lazy(() => import("@/native/NativeBridge"));
const AndroidBridge = lazy(() => import("@/native/AndroidBridge"));
import { SEARCH_SHORTCUT, SearchHost } from "@/components/Search";
import { openSearch } from "@/lib/search";
import { OfflineBar, OutboxRunner } from "@/components/Offline";
import { blockStrayDrops } from "@/components/DropZone";
import { QsMark } from "@/components/Brand";
import { useEdgeSwipeBack, usePullToRefresh } from "@/lib/gestures";

function useUnackedCount(userId: string) {
  return useQuery({
    queryKey: ["announcements", "unacked", userId],
    queryFn: async () => {
      const [{ data: anns }, { data: acks }] = await Promise.all([
        supabase.from("announcements").select("id, author_id, requires_ack").eq("requires_ack", true).gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()),
        supabase.from("announcement_acks").select("announcement_id").eq("user_id", userId),
      ]);
      const done = new Set((acks ?? []).map((a) => a.announcement_id));
      return (anns ?? []).filter((a) => a.author_id !== userId && !done.has(a.id)).length;
    },
  });
}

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
  const me = useMe();
  const { canAssign } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useUnreadCount(me.id).data ?? 0;
  const unacked = useUnackedCount(me.id).data ?? 0;
  const people = usePeople();
  const chatUnread = useChats(me.id, people).unread;
  const subsDue = useSubmissionsDue();

  useRealtime(me.id);
  useOnlineTracking(me.id);
  // The colourful look, on preview accounts only (lib/colour.ts).
  useEffect(() => {
    applyColour(me.id);
    return () => applyColour(null);
  }, [me.id]);
  useEffect(() => {
    applyPageColour(location.pathname);
  }, [location.pathname]);
  // A file dropped outside an attach area doesn't open in the browser.
  useEffect(() => blockStrayDrops(), []);
  const appUpdate = useAppUpdates();

  useEffect(() => {
    registerServiceWorker().then(() => syncPushSubscription());
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "navigate" && typeof e.data.url === "string") {
        const u = new URL(e.data.url, window.location.origin);
        navigate(u.pathname + u.search);
      }
      if (e.data?.type === "resubscribe") syncPushSubscription();
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, [navigate]);

  useEffect(() => {
    setBadge(unread);
    document.title = unread ? `(${unread}) Northcroft` : "Northcroft";
  }, [unread]);

  // On phones the content scrolls inside the app frame rather than the whole page. iPhones on
  // iOS 26 can let the tab bar, the + button and the background slide up with a scrolling page;
  // with the page itself still, they stay put. (Desktop keeps normal page scrolling.)
  // Only while the app's own screens show (not the first-time password and profile set-up pages).
  const shellShown = !me.must_change_password && !!me.avatar_url && !!me.phone;
  useEffect(() => {
    if (!shellShown) return;
    const root = document.documentElement;
    root.classList.add("shell-scroll");
    return () => root.classList.remove("shell-scroll");
  }, [shellShown]);

  const mainRef = useRef<HTMLElement>(null);
  // Focus the page's title (or the page itself) without changing the address, so the router doesn't treat "#main" as a new page.
  const skipToContent = (e: ReactMouseEvent) => {
    e.preventDefault();
    const main = mainRef.current;
    if (!main) return;
    const target = main.querySelector<HTMLElement>("h1") ?? main;
    if (!target.hasAttribute("tabindex")) {
      target.setAttribute("tabindex", "-1");
      target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    }
    target.focus();
  };
  const layerRef = useRef<HTMLDivElement>(null);
  const ptrRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    mainRef.current?.scrollTo({ top: 0 });
    window.dispatchEvent(new Event("nc-route"));
  }, [location.pathname]);

  // Pages slide in the way you're going: forward from the right, back from the left. Switching
  // between the tab bar's sections just cross-fades (they sit side by side, not on top). After a
  // swipe back from the edge the old page has already slid away, so the new one just settles in.
  // Set before the new page is painted, so it starts with the right movement.
  const navType = useNavigationType();
  const prevPath = useRef(location.pathname);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const from = prevPath.current;
    prevPath.current = location.pathname;
    if (from === location.pathname) return;
    if (layer.dataset.swiped) {
      delete layer.dataset.swiped;
      layer.dataset.nav = "settle";
      return;
    }
    const tabs = TAB_ROOTS.includes(from) && TAB_ROOTS.includes(location.pathname);
    layer.dataset.nav = isMorphing() ? "morph" : tabs ? "fade" : navType === "POP" ? "back" : "forward";
  }, [location.key, location.pathname, navType]);

  // Phone gestures: swipe from the left edge to go back, pull down to refresh.
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  const canGoBack = useCallback(() => !TAB_ROOTS.includes(pathRef.current) && ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0, []);
  const goBack = useCallback(() => navigate(-1), [navigate]);
  useEdgeSwipeBack(mainRef, layerRef, canGoBack, goBack, shellShown, location.key);
  const qc = useQueryClient();
  const refresh = useCallback(() => qc.refetchQueries({ type: "active" }), [qc]);
  usePullToRefresh(mainRef, layerRef, ptrRef, refresh, shellShown);

  if (me.must_change_password) return <ChangePassword forced />;
  // Everyone needs a photo and a mobile number before using the app.
  if (!me.avatar_url || !me.phone) return <ProfileSetup />;

  const isRoot = TAB_ROOTS.includes(location.pathname);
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
              onClick={() => (window.history.length > 1 ? morphBack(navigate) || navigate(-1) : navigate("/"))}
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
      <PersonCardHost />
      <CallHost />
      <CelebrationHost />
      <AppPopups />
      <ContextMenuHost />
      <SearchHost />
      {isNativeApp() && (
        <Suspense fallback={null}>
          <NativeBridge />
        </Suspense>
      )}
      {isAndroidApp() && (
        <Suspense fallback={null}>
          <AndroidBridge />
        </Suspense>
      )}
      <FaceIdLock />
      {appUpdate.ready && (
        <div className="update-bar" role="status">
          <span>A new version of the app is ready.</span>
          <button className="btn small primary" type="button" onClick={appUpdate.update}>
            Update
          </button>
        </div>
      )}
    </div>
  );
}
```

## Shell CSS: `src/styles/core.css` lines 431–778 (app layout)
Sidebar, brand, nav, nav search, sidebar user, `.main`, `.page`, `.page-head`, phone `.topbar`, `.tabbar-wrap` / `.tabbar` / `.tab-search`, the scroll-down collapse and the 899px phone switch. Liquid re-skins these surfaces (floating glass, navy active tab/nav, ink colours, 12px tab labels): see `theme.md` → liquid lines 468–530.
```css
/* src/styles/core.css lines 431-778 */
/* ================================================================== app layout */
.app {
  min-height: 100dvh;
}

/* ---- side menu (computers and iPad): a floating pane of glass, like Music on the Mac */
.sidebar {
  position: fixed;
  top: 10px;
  bottom: 10px;
  left: 10px;
  width: var(--sidebar-w);
  display: flex;
  flex-direction: column;
  padding: 14px 10px 10px;
  z-index: 30;
  border-radius: 26px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px 12px;
  color: var(--text);
}
.brand .brand-word {
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.brand small { display: block; font-weight: 500; font-size: 12px; color: var(--text-2); }
.nav { display: flex; flex-direction: column; gap: 1px; overflow-y: auto; flex: 1; margin: 0 -2px; padding: 0 2px; }
.nav-section { display: flex; flex-direction: column; gap: 1px; }
.nav-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  padding: 14px 10px 5px;
}
.nav a {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: 11px;
  color: var(--text);
  font-weight: 500;
  font-size: 14.5px;
  transition: background 0.25s var(--ease), transform 0.3s var(--spring);
}
.nav a svg { width: 19px; height: 19px; color: var(--accent); flex-shrink: 0; stroke-width: 1.9; }
.nav a:hover { background: var(--fill); }
.nav a:active { transform: scale(0.98); }
.nav a.active {
  background: var(--glass-lens);
  font-weight: 600;
  box-shadow: inset 0 0.5px 0 var(--glass-edge), 0 2px 8px -3px rgba(0, 0, 0, 0.18);
}
:root[data-theme="dark"] .nav a.active { background: var(--fill-2); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .nav a.active { background: var(--fill-2); } }
.nav .count {
  margin-left: auto;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--brand-red);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  display: grid;
  place-items: center;
}
.nav-search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  margin: 0 0 8px;
  padding: 0 10px;
  border: 0;
  border-radius: 11px;
  background: var(--fill);
  color: var(--text-2);
  font-size: 14.5px;
  text-align: left;
}
.nav-search svg { width: 16px; height: 16px; }
.nav-search span { flex: 1; }
.nav-search kbd { font-family: inherit; font-size: 12px; color: var(--text-3); }
.sidebar-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  margin-top: 8px;
  border-radius: 14px;
  color: var(--text);
  transition: background 0.2s var(--ease);
}
.sidebar-user:hover { background: var(--fill); }
.sidebar-user .meta { min-width: 0; flex: 1; }
.sidebar-user .meta b { display: block; font-size: 14px; font-weight: 600; }
.sidebar-user .meta span { display: block; font-size: 12px; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---- the content area */
.main {
  margin-left: calc(var(--sidebar-w) + 20px);
  padding: 24px 28px 48px 8px;
  min-height: 100dvh;
}
.page {
  max-width: 1120px;
  margin: 0 auto;
  animation: page-in 0.4s var(--ease);
}
@keyframes page-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}

/* ---- large titles, as in every Apple app */
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin: 2px 2px 18px;
  flex-wrap: wrap;
}
.page-head > div:first-child { min-width: 0; }
.page-head h1 {
  font-family: var(--font-display);
  font-size: var(--t-large);
  line-height: 1.12;
  font-weight: 700;
  letter-spacing: 0.005em;
  color: var(--text);
}
.page-head .sub { color: var(--text-2); margin-top: 4px; font-size: var(--t-sub); max-width: 72ch; }
.page-head .actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }

/* ---- phone top bar: clear at the top of a page; once the page scrolls under it, a soft glass
   edge fades in with the page's title in the middle (iOS 27's scroll edge). */
.topbar {
  display: none;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 25;
  height: calc(var(--safe-top) + var(--topbar-h));
  padding: var(--safe-top) 12px 0;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.topbar::before {
  content: "";
  position: absolute;
  inset: 0 0 -22px;
  z-index: -1;
  background: linear-gradient(180deg, var(--bg) 0%, color-mix(in srgb, var(--bg) 90%, transparent) 60%, transparent 100%);
  -webkit-backdrop-filter: blur(14px) saturate(160%);
  backdrop-filter: blur(14px) saturate(160%);
  -webkit-mask-image: linear-gradient(180deg, #000 60%, transparent);
  mask-image: linear-gradient(180deg, #000 60%, transparent);
  opacity: 0;
  transition: opacity 0.3s var(--ease);
}
:root[data-scrolled="true"] .topbar::before { opacity: 1; }
.topbar > * { pointer-events: auto; }
.topbar .side { min-width: 44px; display: flex; gap: 8px; align-items: center; }
.topbar .side.right { justify-content: flex-end; }
.topbar .title {
  flex: 1;
  min-width: 0;
  text-align: center;
  font-size: 17px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 0.25s var(--ease), transform 0.35s var(--spring);
  pointer-events: none;
}
:root[data-title-shown="true"] .topbar .title { opacity: 1; transform: none; }
/* Round glass buttons in the top bar (back, account). */
.topbar .bar-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--text);
  padding: 0;
  transition: transform 0.35s var(--spring);
}
.topbar .bar-btn:active { transform: scale(0.9); }
.topbar .bar-btn svg { width: 22px; height: 22px; stroke-width: 2.1; }
.topbar .bar-btn.avatar-btn { background: none; border: 0; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
.topbar .bar-btn .avatar { box-shadow: 0 0 0 0.5px var(--separator), 0 2px 8px rgba(0, 0, 0, 0.12); }

/* ---- phone tab bar: a floating capsule of glass with a separate round Search button, the way
   Music and Photos look on iOS 26 and 27. Scrolling down a page shrinks it to the current tab. */
.tabbar-wrap {
  display: none;
  position: fixed;
  left: 14px;
  right: 14px;
  bottom: calc(var(--safe-bottom) + 6px);
  z-index: 40;
  gap: 10px;
  align-items: stretch;
  pointer-events: none;
}
.tabbar-wrap > * { pointer-events: auto; }
/* The bottom scroll edge: what scrolls under the tab bar softens and fades, so the bar never sits
   on top of sharp text (iOS 26's scroll edge effect). */
.tabbar-wrap::before {
  content: "";
  position: absolute;
  z-index: -1;
  left: -14px;
  right: -14px;
  bottom: calc(-1 * (var(--safe-bottom) + 6px));
  height: calc(var(--tabbar-h) + var(--safe-bottom) + 34px);
  background: linear-gradient(to top, color-mix(in srgb, var(--bg) 88%, transparent) 30%, transparent);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  -webkit-mask-image: linear-gradient(to top, #000 45%, transparent);
  mask-image: linear-gradient(to top, #000 45%, transparent);
  pointer-events: none;
}
.tabbar {
  flex: 1;
  height: var(--tabbar-h);
  display: flex;
  align-items: stretch;
  padding: 4px;
  border-radius: 999px;
  transition: flex-grow 0.5s var(--spring-soft), max-width 0.5s var(--spring-soft);
  max-width: 100%;
}
.tabbar a {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border-radius: 999px;
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0;
  position: relative;
  overflow: hidden;
  transition: color 0.25s var(--ease), background 0.35s var(--spring), transform 0.35s var(--spring), flex-grow 0.45s var(--spring-soft), opacity 0.25s var(--ease);
}
.tabbar a svg { width: 25px; height: 25px; stroke-width: 1.8; transition: transform 0.35s var(--spring); }
.tabbar a:active svg { transform: scale(0.86); }
.tabbar a.active {
  color: var(--accent);
  background: var(--glass-lens);
  box-shadow: inset 0 0.5px 0 var(--glass-edge), 0 3px 10px -4px rgba(0, 0, 0, 0.25);
}
:root[data-theme="dark"] .tabbar a.active { background: var(--fill-2); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .tabbar a.active { background: var(--fill-2); } }
.tabbar a.active svg { stroke-width: 2.1; }
.tabbar .dot {
  position: absolute;
  top: 5px;
  left: calc(50% + 5px);
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--brand-red);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  display: grid;
  place-items: center;
}
.tab-search {
  flex: none;
  width: var(--tabbar-h);
  height: var(--tabbar-h);
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--text);
  padding: 0;
  transition: transform 0.35s var(--spring);
}
.tab-search:active { transform: scale(0.9); }
.tab-search svg { width: 24px; height: 24px; stroke-width: 2; }
/* Scrolling down: only the current tab stays, as a small round lens. */
:root[data-scroll-down="true"] .tabbar { flex: 0 0 auto; }
:root[data-scroll-down="true"] .tabbar a:not(.active) { flex: 0 0 0; width: 0; opacity: 0; padding: 0; }
/* On a page that isn't one of the tabs (Settings, a project), the shrunk bar keeps Home. */
:root[data-scroll-down="true"] .tabbar:not(:has(a.active)) a:first-child { flex: 0 0 auto; width: 56px; opacity: 1; font-size: 0; gap: 0; }
:root[data-scroll-down="true"] .tabbar a.active { flex: 0 0 auto; width: 56px; font-size: 0; gap: 0; }
:root[data-scroll-down="true"] .tabbar a.active .dot { display: none; }

@media (max-width: 899px) {
  .sidebar { display: none; }
  .topbar { display: flex; }
  .tabbar-wrap { display: flex; }
  .main {
    margin-left: 0;
    padding: calc(var(--safe-top) + var(--topbar-h) + 2px) var(--pad) calc(var(--tabbar-h) + var(--safe-bottom) + 34px);
  }
  /* The page stays still and only the content scrolls (see AppShell). */
  html.shell-scroll,
  html.shell-scroll body {
    height: 100%;
    overflow: hidden;
    overscroll-behavior: none;
  }
  html.shell-scroll body { min-height: 0; }
  html.shell-scroll #root { height: 100%; }
  html.shell-scroll .app {
    height: 100%;
    min-height: 0;
    position: relative;
  }
  html.shell-scroll .main {
    height: 100%;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
  }
  .page-head { margin-bottom: 14px; }
  .page-head .actions .btn { height: 34px; }
  .hide-mobile { display: none !important; }
}
@media (min-width: 900px) {
  .hide-desktop { display: none !important; }
}
```
