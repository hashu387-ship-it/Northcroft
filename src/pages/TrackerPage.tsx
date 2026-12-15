import { Link, useParams } from "react-router-dom";
import { ChevronLeft, FileSpreadsheet } from "lucide-react";
import { useProjectMap } from "@/lib/api";
import { useTrackers } from "@/lib/trackers";
import { TrackerView } from "@/components/TrackerView";
import { Empty, Loading } from "@/components/ui";

/** One Excel tracker on its own page (from Home, Settings or a shared link). */
export default function TrackerPage() {
  const { id } = useParams();
  const { data: trackers, isLoading } = useTrackers();
  const projects = useProjectMap();
  const t = trackers?.find((x) => x.id === id);
  const project = projects.get(t?.project_id);

  return (
    <div className="page">
      <div className="row" style={{ marginBottom: 8 }}>
        <Link to={project ? `/projects/${project.id}/tracker` : "/settings/trackers"} className="small row" style={{ gap: 2 }}>
          <ChevronLeft size={16} /> {project ? project.name : "Excel trackers"}
        </Link>
      </div>
      {isLoading ? (
        <Loading label="Loading the tracker" />
      ) : !t ? (
        <div className="glass card">
          <Empty icon={<FileSpreadsheet />} title="Tracker not found">
            It may have been removed. <Link to="/settings/trackers">See all trackers</Link>
          </Empty>
        </div>
      ) : (
        <TrackerView tracker={t} />
      )}
    </div>
  );
}
