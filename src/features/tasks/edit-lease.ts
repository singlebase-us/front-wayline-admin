import { deliveryWorkflowApi } from "@/lib/api/services";
import type { DeliveryRequestEditLease } from "@/lib/api/types";

interface EditLeaseApi {
  acquireLease: (taskId: string) => Promise<DeliveryRequestEditLease>;
  renewLease: (taskId: string, token: string) => Promise<DeliveryRequestEditLease>;
}

const inFlight = new Map<string, Promise<DeliveryRequestEditLease>>();

export function acquireTaskEditLease(
  taskId: string,
  storedToken: string | null,
  api: EditLeaseApi = deliveryWorkflowApi,
): Promise<DeliveryRequestEditLease> {
  const pending = inFlight.get(taskId);
  if (pending) return pending;
  const request = attemptAcquire(taskId, storedToken, api);
  inFlight.set(taskId, request);
  const cleanup = () => {
    if (inFlight.get(taskId) === request) inFlight.delete(taskId);
  };
  void request.then(cleanup, cleanup);
  return request;
}

async function attemptAcquire(
  taskId: string,
  storedToken: string | null,
  api: EditLeaseApi,
): Promise<DeliveryRequestEditLease> {
  if (!storedToken) return api.acquireLease(taskId);
  try {
    return await api.renewLease(taskId, storedToken);
  } catch {
    return api.acquireLease(taskId);
  }
}
