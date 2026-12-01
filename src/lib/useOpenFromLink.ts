import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

/** Opens a screen's "new" dialog when its address carries ?new=<value> (Search's quick actions and
 *  links use this), then takes the marker out of the address so Back and a refresh don't reopen it. */
export function useOpenFromLink(value: string, open: () => void, allowed = true) {
  const [params, setParams] = useSearchParams();
  const hit = params.get("new") === value;
  useEffect(() => {
    if (!hit) return;
    if (allowed) open();
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hit, allowed]);
}
