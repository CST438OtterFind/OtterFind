import { createContext, useContext, type ReactNode } from "react";
import { useGitHubLogin } from "./useGitHubLogin";

const GitHubLoginContext = createContext<ReturnType<typeof useGitHubLogin> | null>(null);

/** Owns the pending request above the routes so the native callback shares its state and errors. */
export function GitHubLoginProvider({ children }: { children: ReactNode }) {
  const login = useGitHubLogin();
  return <GitHubLoginContext.Provider value={login}>{children}</GitHubLoginContext.Provider>;
}

export function useGitHubLoginSession() {
  const login = useContext(GitHubLoginContext);
  if (!login) throw new Error("useGitHubLoginSession requires GitHubLoginProvider");
  return login;
}
