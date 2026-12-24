// Everything the app frame does behind the screens, in one place: live updates, who is online,
// notifications, the badge, scrolling, swipe back, pull to refresh, calls, search, Face ID and the
// update bar. The current frame (AppShell) and the new one (next/Shell) both use this, so neither can
// miss a part the other has. Nothing here decides how the frame looks.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isMorphing, morphBack } from "@/lib/morph";
import { usePeople, useUnreadCount } from "@/lib/api";
import { useChats } from "@/lib/chats";
import { useAuth, useMe } from "@/lib/auth";
import { useRealtime } from "@/lib/realtime";
import { useSubmissionsDue } from "@/lib/submissions";
import { useOnlineTracking } from "@/lib/online";
import { registerServiceWorker, setBadge, syncPushSubscription } from "@/lib/push";
import { useAppUpdates } from "@/lib/updates";
import { supabase } from "@/lib/supabase";
import { ContextMenuHost } from "@/components/ContextMenu";
import { PersonCardHost } from "@/components/People";
import { CallHost } from "@/calls/CallScreen";
import { CelebrationHost } from "@/components/Celebration";
import { AppPopups } from "@/components/AppPopups";
import { isAndroidApp, isNativeApp } from "@/native/platform";
import { FaceIdLock } from "@/native/FaceIdLock";
import { SearchHost } from "@/components/Search";
import { blockStrayDrops } from "@/components/DropZone";
import { useEdgeSwipeBack, usePullToRefresh } from "@/lib/gestures";

// The iPhone app's own parts (notification buttons, check-in at the office, share sheet); never loaded in a browser.
const NativeBridge = lazy(() => import("@/native/NativeBridge"));
const AndroidBridge = lazy(() => import("@/native/AndroidBridge"));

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

/** `tabRoots`: the bar's own sections. Everything else opens on top of them, with a back button. */
export function useShell(tabRoots: string[]) {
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
  // Going back lands where the list was left; anything else starts at the top.
  const spots = useRef(new Map<string, number>());
  const keyRef = useRef(location.key);
  keyRef.current = location.key;
  useEffect(() => {
    const note = () => spots.current.set(keyRef.current, Math.max(window.scrollY, mainRef.current?.scrollTop ?? 0));
    const main = mainRef.current;
    window.addEventListener("scroll", note, { passive: true });
    main?.addEventListener("scroll", note, { passive: true });
    return () => {
      window.removeEventListener("scroll", note);
      main?.removeEventListener("scroll", note);
    };
  }, [shellShown]);
  const navType = useNavigationType();
  useEffect(() => {
    const to = navType === "POP" ? spots.current.get(location.key) ?? 0 : 0;
    const go = () => {
      window.scrollTo({ top: to });
      mainRef.current?.scrollTo({ top: to });
      return Math.max(window.scrollY, mainRef.current?.scrollTop ?? 0) >= to - 2;
    };
    window.dispatchEvent(new Event("nc-route"));
    let raf = 0;
    let tries = 0;
    // The list may still be filling in, so it keeps trying for a moment, unless someone starts scrolling.
    const again = () => {
      if (!go() && tries++ < 45) raf = requestAnimationFrame(again);
    };
    again();
    const stop = () => cancelAnimationFrame(raf);
    window.addEventListener("pointerdown", stop, { once: true, passive: true });
    window.addEventListener("wheel", stop, { once: true, passive: true });
    return () => {
      stop();
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("wheel", stop);
    };
    // Only when the screen changes: a filter in the address keeps its place.
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pages slide in the way you're going: forward from the right, back from the left. Switching
  // between the tab bar's sections just cross-fades (they sit side by side, not on top). After a
  // swipe back from the edge the old page has already slid away, so the new one just settles in.
  // Set before the new page is painted, so it starts with the right movement.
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
    const tabs = tabRoots.includes(from) && tabRoots.includes(location.pathname);
    layer.dataset.nav = isMorphing() ? "morph" : tabs ? "fade" : navType === "POP" ? "back" : "forward";
  }, [location.key, location.pathname, navType, tabRoots]);

  // Phone gestures: swipe from the left edge to go back, pull down to refresh.
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  const canGoBack = useCallback(() => !tabRoots.includes(pathRef.current) && ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0, [tabRoots]);
  const goBack = useCallback(() => navigate(-1), [navigate]);
  useEdgeSwipeBack(mainRef, layerRef, canGoBack, goBack, shellShown, location.key);
  const qc = useQueryClient();
  const refresh = useCallback(() => qc.refetchQueries({ type: "active" }), [qc]);
  usePullToRefresh(mainRef, layerRef, ptrRef, refresh, shellShown);

  /** The back button. */
  const back = () => (window.history.length > 1 ? morphBack(navigate) || navigate(-1) : navigate("/"));

  return { me, canAssign, location, unread, unacked, chatUnread, subsDue, mainRef, layerRef, ptrRef, skipToContent, back, isRoot: tabRoots.includes(location.pathname), appUpdate };
}

/** What floats over any screen: person cards, calls, pop-ups, menus, search, the phone apps' parts, Face ID and the update bar. */
export function ShellHosts({ update }: { update: ReturnType<typeof useAppUpdates> }) {
  return (
    <>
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
      {update.ready && (
        <div className="update-bar" role="status">
          <span>A new version of the app is ready.</span>
          <button className="btn small primary" type="button" onClick={update.update}>
            Update
          </button>
        </div>
      )}
    </>
  );
}
