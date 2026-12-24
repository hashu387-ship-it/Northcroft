// The new app's frame: the Silk background, the glass bar at the bottom and nothing at the side.
// What a frame has to do behind the screens is shared with the current one (layout/shell.tsx).
import "./next.css";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Link, Outlet } from "react-router-dom";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { ShellHosts, useShell } from "@/layout/shell";
import { OfflineBar, OutboxRunner } from "@/components/Offline";
import { Avatar, Loading } from "@/components/ui";
import { todayISO } from "@/lib/time";
import ChangePassword from "@/pages/ChangePassword";
import ProfileSetup from "@/pages/ProfileSetup";
import { Dock } from "./Dock";
import { useLook } from "./flag";
import { canBend } from "./lens";
import { LateHost } from "./LateAlert";
import { startScene, type Scene } from "./scene";
import { SayHost } from "./ui";
import { isChristmas } from "./xmas/season";

const Snow = lazy(() => import("./xmas/Snow"));

/** The bar's own sections. Everything else opens on top of them, with a back button. */
const TAB_ROOTS = ["/", "/work", "/team", "/chats"];
/** Screens made for the new app: they carry their own title, bell and picture. */
const NEW = new Set(["/", "/work", "/team", "/practice", "/vo-amounts", "/attendance", "/targets", "/vo-log"]);

export default function Shell() {
  const look = useLook();
  // Set before anything is drawn, and taken away if this device goes back to the current screens.
  useLayoutEffect(() => {
    const d = document.documentElement.dataset;
    d.nx = look.night ? "night" : "day";
    // "nxGlass" on <html> and "data-nx-glass" on a card are read apart: scene.ts only looks inside the page.
    d.nxGlass = look.glass;
    d.nxMove = look.move ? "on" : "off";
    if (canBend && look.glass !== "solid") d.nxBend = "";
    else delete d.nxBend;
  }, [look]);
  useLayoutEffect(
    () => () => {
      const d = document.documentElement.dataset;
      for (const k of ["nx", "nxGlass", "nxMove", "nxBend"]) delete d[k];
    },
    [],
  );
  const s = useShell(TAB_ROOTS);
  if (s.me.must_change_password) return <ChangePassword forced />;
  // Everyone needs a photo and a mobile number before using the app.
  if (!s.me.avatar_url || !s.me.phone) return <ProfileSetup />;
  return <Frame s={s} look={look} />;
}

function Frame({ s, look }: { s: ReturnType<typeof useShell>; look: ReturnType<typeof useLook> }) {
  const path = s.location.pathname;
  const fresh = NEW.has(path) || path.startsWith("/ei/");
  const wrap = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  useEffect(() => {
    if (!wrap.current || !s.layerRef.current) return;
    const made = startScene(wrap.current, s.layerRef.current);
    scene.current = made;
    return () => {
      scene.current = null;
      made.destroy();
    };
  }, [s.layerRef]);
  // A current screen has words straight on the background, so the silk is quieter behind it.
  useEffect(() => {
    scene.current?.look({ night: look.night, glass: look.glass, move: look.move, veil: fresh ? 0 : 0.6 });
  }, [look, fresh]);
  useEffect(() => scene.current?.refresh(), [path]);

  return (
    <div className="app nx-app">
      <a className="skip-link" href="#main" onClick={s.skipToContent}>
        Skip to content
      </a>
      {!fresh && (
        <header className="topbar">
          <div className="side">
            {!s.isRoot && (
              <button type="button" className="bar-btn lg" onClick={s.back} aria-label="Back">
                <ChevronLeft />
              </button>
            )}
          </div>
          <div className="title" aria-hidden="true" />
          <div className="side right">
            {path !== "/more" && (
              <Link to="/more" className="bar-btn avatar-btn" aria-label="Your account and everything else">
                <Avatar person={s.me} size={36} />
                {!!s.unacked && <span className="bar-dot" />}
              </Link>
            )}
          </div>
        </header>
      )}
      <OfflineBar />
      <OutboxRunner userId={s.me.id} />
      <main className="main" id="main" ref={s.mainRef}>
        <div className="nx-scene" ref={wrap} aria-hidden />
        {look.move && fresh && isChristmas(todayISO()) && <Suspense fallback={null}><Snow night={look.night} /></Suspense>}
        <div className="ptr" ref={s.ptrRef} aria-hidden>
          <RefreshCw />
        </div>
        <div className="main-inner" ref={s.layerRef}>
          <Suspense fallback={<div className="center-screen"><Loading /></div>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <Dock path={path} chats={s.chatUnread} />
      <SayHost />
      <LateHost />
      <ShellHosts update={s.appUpdate} />
    </div>
  );
}
