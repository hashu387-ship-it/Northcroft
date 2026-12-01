// A VO's status in the tracker's own words ("Closed", "Duplicated under EI-210"), coloured by which
// of the tracker's seven groups it falls in. Used wherever a VO is listed.
import { Pill } from "./ui";
import { VO_BUCKET, voBucket, voStatusText } from "@/lib/volog";
import type { Variation } from "@/lib/types";

export function VoStatusPill({ v }: { v: Pick<Variation, "log_status" | "status"> }) {
  const text = voStatusText(v);
  return (
    <Pill tone={VO_BUCKET[voBucket(v)].tone} className={text.length > 20 ? "vo-status long" : "vo-status"}>
      <span title={text}>{text}</span>
    </Pill>
  );
}
