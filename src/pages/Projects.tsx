import { MorphLink } from "@/components/Morph";
import { useMemo, useState } from "react";
import { Building2, FolderKanban, MapPin, Plus, Trash2 } from "lucide-react";
import { useInvalidate, usePeople, useProjects, useTasks } from "@/lib/api";
import { useProjectTeams } from "@/lib/projectTeam";
import { nameList } from "@/lib/people";
import { useAuth, useMe } from "@/lib/auth";
import { SAMPLE_PROJECT_IDS, removeSampleData } from "@/lib/sampleData";
import { errorMessage } from "@/lib/supabase";
import { sar } from "@/lib/format";
import { todayISO } from "@/lib/time";
import type { Project } from "@/lib/types";
import { PageHead } from "@/components/PageHead";
import { AvatarStack, Empty, Loading, matchesSearch, Pill, Progress, SearchField, Segmented, useConfirm, useToast } from "@/components/ui";
import { ProjectCover, ProjectTile } from "@/components/ProjectCover";
import { ProjectForm } from "./project/ProjectForm";
import { useVariations, voTotals } from "./project/api";
import "@/styles/tasks.css";
import { useOpenFromLink } from "@/lib/useOpenFromLink";

type Filter = Project["status"];

export default function Projects() {
  const { canAssign } = useAuth();
  const { data: projects = [], isLoading } = useProjects();
  const tasks = useTasks().data ?? [];
  const vos = useVariations().data ?? [];
  const [filter, setFilter] = useState<Filter>("active");
  const [formOpen, setFormOpen] = useState(false);
  useOpenFromLink("1", () => setFormOpen(true), canAssign);
  const [search, setSearch] = useState("");
  const me = useMe();
  const people = usePeople();
  const { isManager } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [clearing, setClearing] = useState(false);
  const samples = projects.filter((p) => SAMPLE_PROJECT_IDS.includes(p.id));

  async function clearSamples() {
    const ok = await confirm({
      title: "Remove the sample data?",
      message: `This deletes ${samples.map((p) => p.name).join(", ")} with their tasks, VOs, BOQs and chats, plus the test tasks, sample announcements and test check-ins from before your real projects were added. Capella, HOAS, Babawa and everything since are not touched. This can't be undone.`,
      confirmLabel: "Remove sample data",
      danger: true,
    });
    if (!ok) return;
    setClearing(true);
    try {
      const n = await removeSampleData(me.id);
      toast(`Sample data removed (${n} ${n === 1 ? "project" : "projects"} and the test items).`);
      await invalidate("projects", "tasks", "variations", "boq_packages", "announcements", "events", "comments", "attendance", "notifications", "recurring_tasks", "activity");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setClearing(false);
    }
  }
  const today = todayISO();

  const stats = useMemo(() => {
    const m = new Map<string, { total: number; done: number; open: number; overdue: number }>();
    for (const t of tasks) {
      if (!t.project_id) continue;
      const s = m.get(t.project_id) ?? { total: 0, done: 0, open: 0, overdue: 0 };
      s.total++;
      if (t.status === "done") s.done++;
      else {
        s.open++;
        if (t.due_date && t.due_date < today && t.status !== "in_review") s.overdue++;
      }
      m.set(t.project_id, s);
    }
    return m;
  }, [tasks, today]);

  const counts = {
    active: projects.filter((p) => p.status === "active").length,
    on_hold: projects.filter((p) => p.status === "on_hold").length,
    completed: projects.filter((p) => p.status === "completed").length,
  };
  // Your own projects (the ones you're on the team of) come first.
  const teams = useProjectTeams();
  const mine = new Set(teams.projectsOf(me.id));
  const shown = projects
    // Searching looks through every project, whatever its status.
    .filter((p) => (search.trim() ? matchesSearch(search, p.name, p.code, p.client, p.city) : p.status === filter))
    .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || a.name.localeCompare(b.name));

  return (
    <div className="page">
      <PageHead
        title="Projects"
        sub={`${counts.active} active ${counts.active === 1 ? "project" : "projects"}`}
        actions={
          canAssign && (
            <button className="btn primary" onClick={() => setFormOpen(true)}>
              <Plus /> New project
            </button>
          )
        }
      />
      {isManager && samples.length > 0 && (
        <div className="banner glass" style={{ marginBottom: 16 }}>
          <FolderKanban />
          <div className="grow small">
            <b>{samples.length} sample {samples.length === 1 ? "project is" : "projects are"} still here from set-up</b>
            <div className="muted">Remove them and the test items so only your real work is left. Only managers see this.</div>
          </div>
          <button className="btn small danger" type="button" onClick={clearSamples} disabled={clearing}>
            <Trash2 /> {clearing ? "Removing..." : "Remove sample data"}
          </button>
        </div>
      )}
      <SearchField value={search} onChange={setSearch} placeholder="Search projects" />
      <div style={{ marginBottom: 16, display: search.trim() ? "none" : undefined }}>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "Active", count: counts.active },
            { value: "on_hold", label: "On hold", count: counts.on_hold },
            { value: "completed", label: "Completed", count: counts.completed },
          ]}
        />
      </div>

      {isLoading ? (
        <Loading />
      ) : shown.length === 0 ? (
        <div className="glass">
          <Empty
            icon={<FolderKanban />}
            title={filter === "active" ? "No active projects" : filter === "on_hold" ? "Nothing on hold" : "No completed projects yet"}
            action={canAssign && filter === "active" ? <button className="btn primary" onClick={() => setFormOpen(true)}><Plus /> Add a project</button> : undefined}
          />
        </div>
      ) : (
        <div className="project-grid">
          {shown.map((p) => {
            const s = stats.get(p.id) ?? { total: 0, done: 0, open: 0, overdue: 0 };
            const v = voTotals(vos.filter((x) => x.project_id === p.id));
            const pct = s.total ? (s.done / s.total) * 100 : 0;
            return (
              <MorphLink key={p.id} to={`/projects/${p.id}`} morphKey={`project-${p.id}`} className="project-card glass">
                <ProjectCover project={p} />
                <div className="row project-card-head" style={{ alignItems: p.cover_url ? "flex-start" : "center" }}>
                  {!p.cover_url && <ProjectTile project={p} />}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {p.code && p.cover_url && <div className="code">{p.code}</div>}
                    <h2>{p.name}</h2>
                    {(mine.has(p.id) || s.overdue > 0) && (
                      <div className="project-card-flags">
                        {mine.has(p.id) && <Pill tone="blue">Your project</Pill>}
                        {s.overdue > 0 && <Pill tone="red">{s.overdue} overdue</Pill>}
                      </div>
                    )}
                  </div>
                </div>
                {teams.team(p.id).length > 0 && (
                  <div className="row project-team-row" style={{ gap: 8 }}>
                    <AvatarStack people={teams.team(p.id).map((id) => people.get(id))} size={26} max={5} />
                    <span className="small muted ellipsis">{nameList(teams.team(p.id).map((id) => people.get(id)?.short_name ?? "someone"))}</span>
                  </div>
                )}
                <div className="row wrap muted small" style={{ gap: "4px 14px" }}>
                  {p.city && (
                    <span className="row" style={{ gap: 5 }}>
                      <MapPin size={14} />
                      {p.city}
                    </span>
                  )}
                  {p.client && (
                    <span className="row" style={{ gap: 5 }}>
                      <Building2 size={14} />
                      {p.client}
                    </span>
                  )}
                </div>
                <div>
                  <div className="row small muted" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <span>
                      {s.done} of {s.total} tasks done
                    </span>
                    <span>{s.open} open</span>
                  </div>
                  <Progress value={pct} color={p.color} />
                </div>
                <div className="figures">
                  <div>
                    <b>{sar(p.contract_value, { compact: true })}</b>
                    <span>Contract</span>
                  </div>
                  <div>
                    <b>{sar(v.approved, { compact: true, blank: "SAR 0" })}</b>
                    <span>VOs approved</span>
                  </div>
                  <div>
                    <b>{sar(v.pending, { compact: true, blank: "SAR 0" })}</b>
                    <span>VOs pending</span>
                  </div>
                </div>
              </MorphLink>
            );
          })}
        </div>
      )}
      <ProjectForm open={formOpen} onClose={() => setFormOpen(false)} />
    </div>
  );
}
