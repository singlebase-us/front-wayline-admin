export type TaskGraphInstallReason =
  | "initial"
  | "source-sync"
  | "discard"
  | "relayout";

export function shouldFitTaskGraphViewport(reason: TaskGraphInstallReason): boolean {
  return reason === "initial";
}
