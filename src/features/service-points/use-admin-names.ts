import { useQueries } from "@tanstack/react-query";
import { adminUsersApi } from "@/lib/api/services";
import { shortId } from "@/lib/utils";

/** 将流水中的操作管理员 UUID 解析为用户名；读取失败（例如管理员已删除）时回退为短 ID。 */
export function useAdminNames(ids: string[]): (id: string) => string {
  const unique = [...new Set(ids)];
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: ["admin-user", id],
      queryFn: () => adminUsersApi.get(id),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const names = new Map<string, string>();
  unique.forEach((id, index) => {
    const username = results[index]?.data?.username;
    if (username) names.set(id, username);
  });
  return (id) => names.get(id) ?? shortId(id);
}
