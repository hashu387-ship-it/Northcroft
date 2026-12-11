// The app's messages ("Saved", "Couldn't send") and its "Are you sure?" questions, drawn with
// Liquid Glass UI. ui.tsx's useToast() and useConfirm() keep working as they did everywhere; they
// send to these while the glass is on, and to the app's own ones while Reduce transparency is on.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createConfirm, GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from "@/components/liquid-glass/glass-dialog";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";

export type ToastKind = "success" | "error" | "info";

/** Shows one message as frosted glass that comes up out of the top of the screen. */
export function glassToast(text: string, kind: ToastKind = "success") {
  const duration = kind === "error" ? 5200 : 3200;
  if (kind === "error") toast.error(text, { duration });
  else if (kind === "info") toast.info(text, { duration });
  else toast.success(text, { duration });
}

/** Where the glass messages appear: the top of the screen, in the middle on a phone, at the end on a computer. */
export function GlassToasts() {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 900px)").matches);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return (
    <div className="gl-toasts">
      <GlassToaster side="top" align={wide ? "end" : "center"} maxVisible={3} labels={{ less: "Show less", clear: "Clear" }} aria-label="Messages" />
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

/**
 * The "Are you sure?" question as a pane of glass that rises over the dimmed page. A press outside
 * doesn't close it, and focus starts on Cancel, the answer that loses nothing.
 */
export function useGlassConfirm() {
  const [ask] = useState(() => createConfirm());
  const [shown, setShown] = useState<ConfirmOptions | null>(null);
  const queue = useRef(Promise.resolve(true));
  const confirm = (o: ConfirmOptions) => {
    // One question at a time: a second one waits for the first to be answered.
    const answer = queue.current.then(async () => {
      setShown(o);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      return ask();
    });
    queue.current = answer.catch(() => false);
    return answer.then((v) => !!v, () => false);
  };
  const dialog = (
    <GlassDialog alert controller={ask.controller}>
      <GlassDialogContent className="gl-confirm">
        <GlassDialogTitle>{shown?.title}</GlassDialogTitle>
        {typeof shown?.message === "string" ? <GlassDialogDescription>{shown.message}</GlassDialogDescription> : shown?.message ? <div className="gl-confirm-body text-sm">{shown.message}</div> : null}
        <GlassDialogFooter>
          <GlassDialogClose>Cancel</GlassDialogClose>
          <GlassDialogClose variant={shown?.danger ? "destructive" : "solid"} value="confirm">
            {shown?.confirmLabel ?? "Confirm"}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
  return { confirm, dialog };
}
