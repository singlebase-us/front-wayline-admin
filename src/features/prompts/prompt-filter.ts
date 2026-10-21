import type { AgentPrompt } from "@/lib/api/types";

export function promptCategory(key: string): string {
  const separator = key.indexOf(".");
  return separator > 0 ? key.slice(0, separator) : "root";
}

export function filterPrompts(
  prompts: AgentPrompt[],
  search: string,
  category: string,
): AgentPrompt[] {
  const normalizedSearch = search.trim().toLocaleLowerCase();
  return prompts.filter(
    (prompt) =>
      (!category || promptCategory(prompt.key) === category) &&
      (!normalizedSearch ||
        prompt.key.toLocaleLowerCase().includes(normalizedSearch) ||
        prompt.prompt.toLocaleLowerCase().includes(normalizedSearch)),
  );
}
