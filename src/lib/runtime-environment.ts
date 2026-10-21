export const runtimeEnvironments = ["development", "production"] as const;

export type RuntimeEnvironment = (typeof runtimeEnvironments)[number];

const environmentStorageKey = "wayline-admin-environment";

function isRuntimeEnvironment(value: string | null): value is RuntimeEnvironment {
  return runtimeEnvironments.some((environment) => environment === value);
}

export function defaultRuntimeEnvironment(): RuntimeEnvironment {
  return import.meta.env.PROD ? "production" : "development";
}

export function getRuntimeEnvironment(): RuntimeEnvironment {
  try {
    const stored = localStorage.getItem(environmentStorageKey);
    return isRuntimeEnvironment(stored) ? stored : defaultRuntimeEnvironment();
  } catch {
    return defaultRuntimeEnvironment();
  }
}

export function setRuntimeEnvironment(environment: RuntimeEnvironment): void {
  localStorage.setItem(environmentStorageKey, environment);
}

export function authStorageKey(environment = getRuntimeEnvironment()): string {
  return `wayline-admin-session:${environment}`;
}
