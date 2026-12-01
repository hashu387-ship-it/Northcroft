// A screen's saved views: a row of named filters to tap, and "Save view" when the filters on screen
// aren't one of them yet. Views are kept on this device, per person (lib/savedViews).
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Bookmark, BookmarkPlus, X } from "lucide-react";
import { useMe } from "@/lib/auth";
import { lastView, rememberView, sameView, useSavedViews, type ViewState } from "@/lib/savedViews";
import { Field, useConfirm, useToast } from "./ui";
import { Sheet } from "./Sheet";

export function SavedViews({
  screen,
  state,
  suggest,
  canSave = true,
  onApply,
}: {
  screen: string;
  /** The filters on screen now; an empty object is the screen's plain state. */
  state: ViewState;
  /** A name to offer when saving, from the filters themselves ("Capella, Open"). */
  suggest: string;
  /** Whether what is on screen is worth offering to save (a filter is set, not only a tab). */
  canSave?: boolean;
  onApply: (state: ViewState) => void;
}) {
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const { views, save, remove } = useSavedViews(me.id, screen);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const set = Object.fromEntries(Object.entries(state).filter(([, v]) => v));
  const plain = Object.keys(set).length === 0;
  const current = views.find((v) => sameView(v.state, set));
  const offer = !plain && !current && canSave;
  if (!views.length && !offer) return null;

  function onSave() {
    const n = name.trim();
    if (!n) return;
    save(n, set);
    setNaming(false);
    toast(`Saved the view "${n}"`);
  }

  return (
    <div className="views-row" role="group" aria-label="Saved views">
      {views.length > 0 && <Bookmark className="views-icon" aria-hidden />}
      {views.map((v) => {
        const on = current?.id === v.id;
        return (
          <span key={v.id} className={clsx("view-chip", on && "on")}>
            <button type="button" aria-pressed={on} onClick={() => onApply(on ? {} : v.state)} title={on ? "Showing this view. Tap to clear it." : `Show the view "${v.name}"`}>
              {v.name}
            </button>
            {on && (
              <button
                type="button"
                className="view-x"
                aria-label={`Remove the view ${v.name}`}
                onClick={async () => {
                  if (await confirm({ title: `Remove the view "${v.name}"?`, message: "Only the saved view goes. Nothing in the list is changed.", confirmLabel: "Remove", danger: true })) remove(v.id);
                }}
              >
                <X />
              </button>
            )}
          </span>
        );
      })}
      {offer && (
        <button
          type="button"
          className="view-chip view-save"
          onClick={() => {
            setName(suggest.slice(0, 40));
            setNaming(true);
          }}
        >
          <BookmarkPlus aria-hidden /> Save view
        </button>
      )}
      <Sheet
        open={naming}
        onClose={() => setNaming(false)}
        title="Save this view"
        footer={
          <>
            <button className="btn" type="button" onClick={() => setNaming(false)}>
              Cancel
            </button>
            <button className="btn primary" type="button" onClick={onSave} disabled={!name.trim()}>
              Save view
            </button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          <Field label="Name" hint="The filters on screen now are kept under this name, on this device.">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
          </Field>
        </form>
      </Sheet>
    </div>
  );
}

/** Opens a screen with the filters it was last left with (unless the address already chose some),
 *  and keeps note of them as they change. `state` should leave out anything not worth restoring,
 *  such as search text. */
export function useRememberView(screen: string, state: ViewState, explicit: boolean, onRestore: (state: ViewState) => void) {
  const me = useMe();
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (explicit) return;
    const last = lastView(me.id, screen);
    if (last && Object.keys(last).length) onRestore(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Declared after the restore above, so what was remembered has been read before this notes the
  // state the screen opened in.
  const key = JSON.stringify(state);
  useEffect(() => {
    rememberView(me.id, screen, state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
