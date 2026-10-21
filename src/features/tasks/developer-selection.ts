export const maximumTaskAssignees = 20;

export function toggleDeveloperSelection(selectedIds: string[], developerId: string): string[] {
  if (selectedIds.includes(developerId)) {
    return selectedIds.filter((id) => id !== developerId);
  }
  if (selectedIds.length >= maximumTaskAssignees) return selectedIds;
  return [...selectedIds, developerId];
}
