import type { ReactNode } from "react";

/** A page's title row. `sub` is information (counts, dates) and always shows; `help` explains what
 *  the page is for and is dropped on phones, where the room is better spent on the page itself. */
export function PageHead({ title, sub, help, actions }: { title: ReactNode; sub?: ReactNode; help?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
        {help && <div className="sub help">{help}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
