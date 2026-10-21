import type { ReactNode } from "react";

export function FormField({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="wl-field">
      <span className="wl-field__label">{label}</span>
      {children}
      {error ? <span className="wl-field__error">{error}</span> : hint ? <span className="wl-field__hint">{hint}</span> : null}
    </label>
  );
}
