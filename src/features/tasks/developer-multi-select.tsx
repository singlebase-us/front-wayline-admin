import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DeveloperAvatar } from "@/features/developers/developer-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { developersApi } from "@/lib/api/services";
import type { DeveloperProfile } from "@/lib/api/types";
import { maximumTaskAssignees, toggleDeveloperSelection } from "./developer-selection";

export function DeveloperMultiSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: string[];
  onChange: (developerIds: string[]) => void;
  disabled?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const selected = useQuery({
    queryKey: ["developer-profiles", "batch", value],
    queryFn: () => developersApi.batchGet(value),
    enabled: value.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const results = useInfiniteQuery({
    queryKey: ["developer-profiles", "selector", query],
    queryFn: ({ pageParam }) =>
      developersApi.list({
        limit: 20,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(query ? { q: query } : {}),
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const profiles = useMemo(() => {
    const byId = new Map<string, DeveloperProfile>();
    for (const profile of selected.data ?? []) byId.set(profile.id, profile);
    for (const page of results.data?.pages ?? []) {
      for (const profile of page.items) byId.set(profile.id, profile);
    }
    return byId;
  }, [results.data?.pages, selected.data]);
  const options = results.data?.pages.flatMap((page) => page.items) ?? [];

  const toggle = (developerId: string) => {
    onChange(toggleDeveloperSelection(value, developerId));
  };

  return (
    <div ref={root} className="wl-developer-multiselect">
      <button
        type="button"
        className="wl-developer-multiselect__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{value.length === 0 ? "选择关联开发者" : `已选择 ${value.length} 位开发者`}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>

      {value.length > 0 ? (
        <div className="wl-developer-multiselect__selected" aria-label="已选择的开发者">
          {value.map((developerId) => {
            const profile = profiles.get(developerId);
            return (
              <span key={developerId} className="wl-developer-multiselect__chip">
                {profile ? (
                  <DeveloperAvatar name={profile.name} avatarUri={profile.avatar_uri} compact />
                ) : null}
                <span>{profile?.name ?? "不可用的开发者"}</span>
                <button
                  type="button"
                  aria-label={`移除${profile ? `开发者 ${profile.name}` : "不可用的开发者"}`}
                  disabled={disabled}
                  onClick={() => toggle(developerId)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}

      {open ? (
        <div className="wl-developer-multiselect__dropdown">
          <div className="wl-developer-multiselect__search">
            <Search size={15} aria-hidden="true" />
            <Input
              autoFocus
              value={search}
              maxLength={128}
              placeholder="搜索姓名、技术栈或优势"
              aria-label="搜索开发者"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="wl-developer-multiselect__options" role="listbox" aria-multiselectable="true">
            {results.isPending ? (
              <div className="wl-developer-multiselect__state">
                <LoaderCircle className="wl-spin" size={16} /> 正在加载开发者…
              </div>
            ) : results.error ? (
              <div className="wl-developer-multiselect__state is-error">加载开发者失败</div>
            ) : options.length === 0 ? (
              <div className="wl-developer-multiselect__state">没有匹配的开发者</div>
            ) : (
              options.map((profile) => {
                const checked = value.includes(profile.id);
                return (
                  <button
                    key={profile.id}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    className="wl-developer-multiselect__option"
                    disabled={!checked && value.length >= maximumTaskAssignees}
                    onClick={() => toggle(profile.id)}
                  >
                    <span className="wl-developer-multiselect__check">
                      {checked ? <Check size={13} aria-hidden="true" /> : null}
                    </span>
                    <DeveloperAvatar name={profile.name} avatarUri={profile.avatar_uri} compact />
                    <span>
                      <strong>{profile.name}</strong>
                      <small>{profile.technology_stack || "未填写技术栈"}</small>
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="wl-developer-multiselect__footer">
            <span>{value.length} / {maximumTaskAssignees} 已选择</span>
            {results.hasNextPage ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={results.isFetchingNextPage}
                onClick={() => void results.fetchNextPage()}
              >
                {results.isFetchingNextPage ? "加载中…" : "加载更多"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
