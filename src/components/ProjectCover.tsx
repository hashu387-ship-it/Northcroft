// A project's cover: its photo if one was added. Without one there is no banner; the project is
// shown by a tile with its code on its colour. Hassan and seniors can add, change or remove a photo.
import { useRef, useState } from "react";
import clsx from "clsx";
import { ImagePlus, Trash2 } from "lucide-react";
import { useInvalidate } from "@/lib/api";
import { coverCredit, removeProjectCover, setProjectCover } from "@/lib/covers";
import { errorMessage } from "@/lib/supabase";
import { inkOn } from "@/lib/color";
import type { Project } from "@/lib/types";
import { Spinner, useConfirm, useToast } from "./ui";

/** The project's code on its own colour: what stands in for a cover when there is no photo. */
export function ProjectTile({ project, size = 40 }: { project: Pick<Project, "name" | "code" | "color">; size?: number }) {
  const code = (project.code ?? project.name).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return (
    <span className="proj-tile" style={{ ["--size" as string]: `${size}px`, background: project.color ?? "var(--text-3)", color: inkOn(project.color) }} aria-hidden>
      {code}
    </span>
  );
}

function useCover(project: Project) {
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await setProjectCover(project.id, file, project.cover_url);
      await invalidate("projects");
      toast("Cover photo updated");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onRemove() {
    if (!(await confirm({ title: "Remove the cover photo?", message: "The project goes back to its plain header.", confirmLabel: "Remove", danger: true }))) return;
    setBusy(true);
    try {
      await removeProjectCover(project.id, project.cover_url);
      await invalidate("projects");
      toast("Cover photo removed");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const input = <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />;
  return { busy, pick: () => fileRef.current?.click(), onRemove, input };
}

/** "Add cover photo" for a project that has none, to sit beside Edit in the project's header. */
export function AddCoverButton({ project }: { project: Project }) {
  const cover = useCover(project);
  return (
    <>
      <button type="button" className="btn small" onClick={cover.pick} disabled={cover.busy} aria-label="Add a cover photo" title="Add a cover photo">
        {cover.busy ? <Spinner size={14} /> : <ImagePlus />} <span className="hide-mobile">Cover photo</span>
      </button>
      {cover.input}
    </>
  );
}

export function ProjectCover({ project, editable = false, size = "card" }: { project: Project; editable?: boolean; size?: "card" | "hero" }) {
  const cover = useCover(project);
  // No photo, no banner: the card and the project page show the project's tile instead.
  if (!project.cover_url) return null;

  // A cover photo the app ships with says who took it (on the project page; a tooltip on the card).
  const credit = coverCredit(project.cover_url);
  const creditText = credit ? `Photo: ${credit.by}, ${credit.licence}` : undefined;

  return (
    <div className={clsx("project-cover", size)} style={{ ["--pc" as string]: project.color }} title={size === "card" ? creditText : undefined}>
      <img src={project.cover_url} alt="" loading="lazy" decoding="async" />
      <span className="cover-shade" aria-hidden />
      {credit && size === "hero" && (
        <a className="cover-credit" href={credit.source} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          {creditText}
        </a>
      )}
      {editable && (
        <div className="cover-actions" onClick={(e) => e.preventDefault()}>
          <button type="button" className="btn small on-dark" onClick={cover.pick} disabled={cover.busy}>
            {cover.busy ? <Spinner size={14} /> : <ImagePlus />} Change cover
          </button>
          <button type="button" className="btn small on-dark" onClick={cover.onRemove} disabled={cover.busy} aria-label="Remove cover photo">
            <Trash2 />
          </button>
          {cover.input}
        </div>
      )}
    </div>
  );
}
