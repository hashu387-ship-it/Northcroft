import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Splash } from "@/components/Splash";
import AppShell from "@/layout/AppShell";
import { useNewApp } from "@/next/flag";
import Login from "@/pages/Login";

const Enter = lazy(() => import("@/pages/Enter"));

// The new app (src/next), for the people who have it.
const NextShell = lazy(() => import("@/next/Shell"));
const NextToday = lazy(() => import("@/next/Today"));
const NextWork = lazy(() => import("@/next/Work"));
const NextTeam = lazy(() => import("@/next/Team"));
const NextAttendance = lazy(() => import("@/next/Attendance"));
const Practice = lazy(() => import("@/next/practice"));
const Amounts = lazy(() => import("@/next/Amounts"));
const Programme = lazy(() => import("@/next/Programme"));
const Vos = lazy(() => import("@/next/Vos"));
const EiPage = lazy(() => import("@/next/Ei"));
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
  return <Frame />;
}

function Frame() {
  if (!useNewApp()) return <AppShell />;
  return (
    <Suspense fallback={<Splash />}>
      <NextShell />
    </Suspense>
  );
}

/** The same address, a different screen in each app. */
function Pick({ now, next }: { now: ReactNode; next: ReactNode }) {
  return useNewApp() ? next : now;
}

/** An EI has its own page in the new app; on a device with the current screens it opens in the log. */
function EiRoute() {
  const { id } = useParams();
  return useNewApp() ? <EiPage /> : <Navigate to={`/vo-log?vo=${id}`} replace />;
}

function PracticeRoute() {
  const { isManager } = useAuth();
  return useNewApp() && isManager ? <Practice /> : <Navigate to="/" replace />;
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
          <Route index element={<Pick now={<Home />} next={<NextToday />} />} />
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
          <Route path="attendance" element={<Pick now={<Attendance />} next={<NextAttendance />} />} />
          <Route path="team" element={<Pick now={<Team />} next={<NextTeam />} />} />
          <Route path="work" element={<Pick now={<Navigate to="/my-tasks" replace />} next={<NextWork />} />} />
          <Route path="practice" element={<PracticeRoute />} />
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
          <Route path="vo-log" element={<Pick now={<VoLogPage />} next={<Vos />} />} />
          <Route path="vo-log/full" element={<VoLogPage />} />
          <Route path="ei/:id" element={<EiRoute />} />
          <Route path="ei/:id/:place" element={<EiRoute />} />
          <Route path="targets" element={<Pick now={<Navigate to="/my-tasks" replace />} next={<Programme />} />} />
          <Route path="vo-amounts" element={<Pick now={<Navigate to="/vo-log" replace />} next={<Amounts />} />} />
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
