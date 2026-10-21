import { useState } from "react";
import { objectContentUrl } from "@/lib/api/config";
import { initials } from "@/lib/utils";

export function DeveloperAvatar({
  name,
  avatarUri,
  preview = false,
  compact = false,
}: {
  name: string;
  avatarUri: string | null | undefined;
  preview?: boolean;
  compact?: boolean;
}) {
  const source = objectContentUrl(avatarUri);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const failed = source !== null && source === failedSource;

  return (
    <span
      className={`wl-avatar wl-avatar--dev ${preview ? "wl-avatar--preview" : ""} ${compact ? "wl-avatar--graph" : ""}`}
      title={`${name} · 任务负责人`}
    >
      {source && !failed ? (
        <img
          src={source}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSource(source)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
