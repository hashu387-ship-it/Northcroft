# Routes

Config-based routing with **React Router 7** (`react-router-dom`, `<BrowserRouter>` in `src/main.tsx`). The whole route table is in `src/App.tsx` (reproduced below). Every page is `React.lazy()`-loaded. Signed-in routes are children of a pathless `<Route element={<Gate/>}>`; `Gate` shows `Splash` while auth loads, redirects to `/login` when signed out, and otherwise renders **`AppShell`** (`src/layout/AppShell.tsx`), which renders the page in its `<Outlet/>`. AppShell itself swaps in `ChangePassword` (forced) or `ProfileSetup` before the shell when the account isn't set up.

**Phone tab roots** (`TAB_ROOTS` in AppShell): `/`, `/my-tasks`, `/chats`, `/inbox` → tab bar items Home, Tasks, Chats, Inbox (+ a round Search button). Everything else opens on top with a Back button. On computers the sidebar lists: Home; Work (My tasks, Projects, VO log, Submissions, Daily updates); Team (Team, Chats, Calls, Announcements, Calendar, Inbox); Attendance (Check in); Manage (Weekly summary, Workload, Time report, Settings).

| Path | Component file | Layout | Notes |
|---|---|---|---|
| `/login` | `src/pages/Login.tsx` | none (stage `PhotoBackground`) | sign-in card; redirects to `/` when signed in |
| `/enter` | `src/pages/Enter.tsx` | none | manager-made sign-in link |
| `/` (index) | `src/pages/Home.tsx` | AppShell | **Home: tab root, most important screen (phone)** |
| `/my-tasks` | `src/pages/MyTasks.tsx` | AppShell | tab root "Tasks"; views Mine / To approve / To review / People / Projects / Done |
| `/tasks/:id` | `src/pages/TaskDetail.tsx` | AppShell | one task |
| `/projects` | `src/pages/Projects.tsx` | AppShell | project card grid |
| `/projects/:id`, `/projects/:id/:tab` | `src/pages/ProjectDetail.tsx` | AppShell | tabs: Overview (""), Tracker (only when the project has one), Tasks, Variations, EIs & registers, Submissions, BOQ, Chat, Files, Activity |
| `/inbox` | `src/pages/Inbox.tsx` | AppShell | tab root; notifications |
| `/announcements` | `src/pages/Announcements.tsx` | AppShell | |
| `/calendar` | `src/pages/Calendar.tsx` | AppShell | |
| `/chat`, `/chats`, `/chats/project/:projectId`, `/chats/:id` | `src/pages/Chats.tsx` | AppShell | tab root; list + open conversation |
| `/attendance` | `src/pages/Attendance.tsx` | AppShell | "Check in" |
| `/team` | `src/pages/Team.tsx` | AppShell | |
| `/people/:id`, `/people/:id/:tab` | `src/pages/Person.tsx` | AppShell | person page with navy `.pp-hero` |
| `/workload` | `src/pages/Workload.tsx` | AppShell | managers |
| `/trackers/:id` | `src/pages/TrackerPage.tsx` | AppShell | one live Excel tracker |
| `/settings`, `/settings/:section` | `src/pages/Settings.tsx` | AppShell | sections: profile, notifications, appearance, password, team, hours, places, drive, trackers, about (+ iphone in the native app) |
| `/more` | `src/pages/More.tsx` | AppShell | account + everything not in the tab bar (phone) |
| `/files/:id` | `src/pages/FileView.tsx` | AppShell | file viewer/editors |
| `/share` | `src/pages/Share.tsx` | AppShell | share target |
| `/updates`, `/updates/report`, `/updates/check` | `DailyUpdates.tsx`, `UpdateReport.tsx`, `WeeklyCheck.tsx` | AppShell | daily updates |
| `/vo-log` | `src/pages/VoLogPage.tsx` | AppShell | VO log table |
| `/submissions` | `src/pages/Submissions.tsx` | AppShell | |
| `/time` | `src/pages/TimeReport.tsx` | AppShell | |
| `/week` | `src/pages/WeekSummary.tsx` | AppShell | managers |
| `/calls`, `/call/:id` | `src/pages/Calls.tsx` | AppShell | |
| `/design` | `src/pages/DesignPreview.tsx` | AppShell | managers-only gallery of the look with sample data (useful reference, not a token source) |
| `*` | → `Navigate to "/"` | | |

## Key page summaries
- **Home `/`** (`Home.tsx`, `div.page.home-calm`): navy glass hero (`header.hc-head.home-title`: uppercase date, "Good morning, {first name}" 34px, one-line summary of the day, `New task` button); a 3-number strip (`nav.hc-strip.glass`: Open / Late / To review or With reviewer); "Working now" strip; then cards in `.hc-grid` (one column on phones, 1.6fr/1fr from 1000px): check-in status, daily update reminder, review queue, approvals, leave to approve, "Next up" tasks, EIS, submissions, tracked tasks | team today / who's online, Excel trackers, Team tasks note, "Coming up" events, announcement, QS alerts (BOQ), team updates, last seven days. Full detail in `pages.md`.
- **My tasks `/my-tasks`**: `PageHead` + `Segmented` view switch (Mine / To approve / To review / People / Projects / Done, by role) + List/Board toggle + `SearchField` + saved views; task lists in `.glass` groups, folds by person/project (`TaskFolds`), or a board (`TaskBoard`); `Fab` "New task" on phones.
- **Projects `/projects`**: `PageHead` (+ "New project" for managers), `SearchField`, `Segmented` filter (Active / On hold / Completed, with counts), `.project-grid` of `MorphLink.project-card.glass` cards (cover photo or `ProjectTile`, name, status, team, client/city, figures).
- **Project detail `/projects/:id/:tab`**: `.td-crumb` (desktop), navy glass `.project-hero` (cover or tile, name 34px, status pill, Edit, facts: client, city, contract value, dates), a horizontal `nav.tabs.glass` of sections (selected = red glass), then the section content in `.glass.card`s.
- **Check in `/attendance`**: `PageHead` "Check in"; `.attendance-grid` with my column (break card, check-in card with the teal glass `CheckInAction`, missed check-in, my leave, site visits, my history) and, for managers, a team column (fixes to answer, leave to approve, team board, team leave, monthly report).
- **Chats `/chats`**: two-pane `.chats-layout`: `aside.chat-list.glass` (conversation rows with avatar/tile, name, time, preview, unread badge; New group / New chat buttons) and `section.chat-pane.glass` (solid glass; header with who + voice/video call buttons; `CommentThread` messages and composer). On phones one pane at a time.
- **Inbox `/inbox`**: `PageHead`, `SearchField`, `Segmented` (All / Unread / Mentions / Assigned to me / Assigned by me / Archived), one `.glass.card` list of swipeable notification rows with context menus; Catch up sheet.
- **Settings `/settings`**: iOS-style grouped lists: profile row (avatar + name) then `.group-title` + `.group` of `.group-row`s (icon on a small solid tile in an iOS system colour such as #007AFF / #FF3B30 / #34C759, label, hint, chevron); on phones each section opens as its own page; on computers a two-column master/detail.
- **Excel tracker `/trackers/:id`** (`TrackerPage.tsx`): back link to the project (or Excel trackers), then `TrackerView` (live Excel sheet rendered as a styled table with summary figures, `tracker.css`) or an `Empty` state in a `.glass.card`.

## `src/App.tsx` (full router config)
```tsx
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Splash } from "@/components/Splash";
import AppShell from "@/layout/AppShell";
import Login from "@/pages/Login";

const Enter = lazy(() => import("@/pages/Enter"));

const Home = lazy(() => import("@/pages/Home"));
const MyTasks = lazy(() => import("@/pages/MyTasks"));
const TaskDetail = lazy(() => import("@/pages/TaskDetail"));
const Projects = lazy(() => import("@/pages/Projects"));
const DesignPreview = lazy(() => import("@/pages/DesignPreview"));
const ProjectDetail = lazy(() => import("@/pages/ProjectDetail"));
const Inbox = lazy(() => import("@/pages/Inbox"));
const Announcements = lazy(() => import("@/pages/Announcements"));
const Calendar = lazy(() => import("@/pages/Calendar"));
const Chats = lazy(() => import("@/pages/Chats"));
const Attendance = lazy(() => import("@/pages/Attendance"));
const Workload = lazy(() => import("@/pages/Workload"));
const Settings = lazy(() => import("@/pages/Settings"));
const More = lazy(() => import("@/pages/More"));
const FileView = lazy(() => import("@/pages/FileView"));
const Share = lazy(() => import("@/pages/Share"));
const DailyUpdates = lazy(() => import("@/pages/DailyUpdates"));
const UpdateReport = lazy(() => import("@/pages/UpdateReport"));
const VoLogPage = lazy(() => import("@/pages/VoLogPage"));
const Submissions = lazy(() => import("@/pages/Submissions"));
const TimeReport = lazy(() => import("@/pages/TimeReport"));
const WeekSummary = lazy(() => import("@/pages/WeekSummary"));
const WeeklyCheck = lazy(() => import("@/pages/WeeklyCheck"));
const Calls = lazy(() => import("@/pages/Calls"));
const Person = lazy(() => import("@/pages/Person"));
const Team = lazy(() => import("@/pages/Team"));
const TrackerPage = lazy(() => import("@/pages/TrackerPage"));

function Gate() {
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  if (loading || (session && !profile)) return <Splash />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <AppShell />;
}

export default function App() {
  const { session, loading } = useAuth();
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={!loading && session ? <Navigate to="/" replace /> : <Login />} />
        {/* A manager-made sign-in link lands here; it works signed out, so it sits outside the gate. */}
        <Route path="/enter" element={<Enter />} />
        <Route element={<Gate />}>
          <Route index element={<Home />} />
          <Route path="my-tasks" element={<MyTasks />} />
          <Route path="tasks/:id" element={<TaskDetail />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="projects/:id/:tab" element={<ProjectDetail />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="chat" element={<Chats />} />
          <Route path="chats" element={<Chats />} />
          <Route path="chats/project/:projectId" element={<Chats />} />
          <Route path="chats/:id" element={<Chats />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="team" element={<Team />} />
          <Route path="people/:id" element={<Person />} />
          <Route path="people/:id/:tab" element={<Person />} />
          <Route path="workload" element={<Workload />} />
          <Route path="trackers/:id" element={<TrackerPage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/:section" element={<Settings />} />
          <Route path="more" element={<More />} />
          <Route path="files/:id" element={<FileView />} />
          <Route path="share" element={<Share />} />
          <Route path="updates" element={<DailyUpdates />} />
          <Route path="updates/report" element={<UpdateReport />} />
          <Route path="updates/check" element={<WeeklyCheck />} />
          <Route path="vo-log" element={<VoLogPage />} />
          <Route path="submissions" element={<Submissions />} />
          <Route path="time" element={<TimeReport />} />
          <Route path="week" element={<WeekSummary />} />
          <Route path="calls" element={<Calls />} />
          <Route path="design" element={<DesignPreview />} />
          <Route path="call/:id" element={<Calls />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
```

## `src/main.tsx` (entry: providers and global CSS order)
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/lib/auth";
import { ConfirmProvider, ToastProvider } from "@/components/ui";
import { startScrollHints } from "@/lib/scrollHints";
import App from "./App";
import { applyAppearance, migrateAppearance } from "@/lib/appearance";
import { ensureLens } from "@/lib/lens";
import { startChrome } from "@/lib/chrome";
import "./styles/core.css";
import "./styles/index.css";
import "./styles/polish.css";
import "./styles/feel.css";
import "./styles/motion.css";
import "./styles/depth.css";
import "./styles/calm.css";
import "./styles/liquid.css";
import "./styles/glass-kit.css";
import "./styles/colour.css";

// Appearance (Settings > Appearance) is per device: Automatic, Light or Dark, how see-through the
// glass is, text size and list density. The new Apple-standard design replaced the eight older
// looks; every device moves to Dark once, the team's standard (migrateAppearance).
try {
  migrateAppearance();
} catch {
  /* storage can be blocked */
}
applyAppearance();
// The glass lens edges (Chromium only; does nothing elsewhere).
if (document.body) ensureLens();
else document.addEventListener("DOMContentLoaded", ensureLens);

startScrollHints();
startChrome();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
```
