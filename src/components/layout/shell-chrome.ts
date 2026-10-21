import { createContext, useContext } from "react";

export interface ShellChromeControls {
  chromeVisible: boolean;
  toggleChrome: () => void;
}

export const ShellChromeContext = createContext<ShellChromeControls | null>(null);

export function useShellChrome(): ShellChromeControls {
  const controls = useContext(ShellChromeContext);
  if (!controls) throw new Error("useShellChrome must be used inside AppShell");
  return controls;
}

export function isTaskGraphEditorPath(pathname: string): boolean {
  return /^\/tasks\/[^/]+\/graph\/?$/.test(pathname);
}

export function shouldShowShellChrome(
  pathname: string,
  editorPathWithChrome: string | null,
): boolean {
  return !isTaskGraphEditorPath(pathname) || editorPathWithChrome === pathname;
}
