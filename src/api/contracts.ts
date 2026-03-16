export interface RequestContext {
  actorId: string;
  tenantId: string;
}

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function toApi<T>(fn: () => Promise<T>): Promise<ApiResponse<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}
