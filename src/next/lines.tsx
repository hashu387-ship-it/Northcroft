// A task as a line of a list.
import type { Project, Task } from "@/lib/types";
import { Mark, deep } from "./icons";
import { Bar, Row, Status } from "./ui";
import { dueWords, isLate } from "./words";

export function TaskLine({ t, today, project, link = true }: { t: Pick<Task, "id" | "title" | "due_date" | "status" | "hold" | "progress">; today: string; project?: Pick<Project, "name" | "color">; link?: boolean }) {
  const late = isLate(t, today);
  const due = dueWords(t.due_date, today);
  return (
    <Row
      lead={project && <Mark name={project.name} colour={project.color} small />}
      title={t.title}
      sub={project?.name}
      to={link ? `/tasks/${t.id}` : undefined}
      under={
        <>
          <span className="nx-r" style={{ marginTop: 7, gap: 10 }}>
            <Bar label={t.title} value={t.progress ?? 0} colour={project && deep(project.color)} />
            <b className="nx-n" style={{ fontSize: 14 }}>{t.progress ?? 0}%</b>
          </span>
          {(late || t.status === "in_review" || t.hold === "on" || due) && (
            <span style={{ display: "block", marginTop: 8 }}>
              {t.hold === "on" ? (
                <Status icon="pause">On hold</Status>
              ) : t.status === "in_review" ? (
                <Status kind="wait">Being checked</Status>
              ) : late ? (
                <Status kind="bad">{due}</Status>
              ) : (
                <Status>{due.charAt(0).toUpperCase() + due.slice(1)}</Status>
              )}
            </span>
          )}
        </>
      }
    />
  );
}
