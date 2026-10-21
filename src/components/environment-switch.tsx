import { getApiBaseUrl } from "@/lib/api/config";
import {
  getRuntimeEnvironment,
  setRuntimeEnvironment,
  type RuntimeEnvironment,
} from "@/lib/runtime-environment";

export function EnvironmentSwitch() {
  const environment = getRuntimeEnvironment();
  const isProduction = environment === "production";

  function switchEnvironment(next: RuntimeEnvironment) {
    if (next === environment) return;
    setRuntimeEnvironment(next);
    window.location.reload();
  }

  return (
    <div
      className="wl-environment-switch"
      title={`API: ${getApiBaseUrl(environment)}`}
      role="group"
      aria-label="运行环境"
    >
      <button
        type="button"
        className={!isProduction ? "is-active" : undefined}
        onClick={() => switchEnvironment("development")}
        aria-pressed={!isProduction}
      >
        DEV
      </button>
      <button
        type="button"
        className={isProduction ? "is-active" : undefined}
        onClick={() => switchEnvironment("production")}
        aria-pressed={isProduction}
      >
        PROD
      </button>
      <span className="wl-environment-switch__track" aria-hidden="true">
        <i />
      </span>
    </div>
  );
}
