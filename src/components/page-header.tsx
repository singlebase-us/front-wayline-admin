import type { ReactNode } from "react";

export function PageHeader({
  code,
  title,
  description,
  action,
}: {
  code: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="wl-page-header">
      <div>
        <div className="wl-eyebrow">{code} // WAYLINE CONTROL</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action ? <div className="wl-page-header__action">{action}</div> : null}
    </header>
  );
}
