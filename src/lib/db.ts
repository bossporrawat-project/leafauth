export type FilterOp = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "is" | "in" | "ilike";

export interface Filter {
  op: FilterOp;
  column: string;
  value: unknown;
}

export interface DbRequest {
  table:
    | "developers"
    | "developer_sessions"
    | "projects"
    | "end_users"
    | "user_identities"
    | "user_sessions"
    | "verification_tokens"
    | "audit_logs"
    | "rate_limits";
  action: "select" | "insert" | "update" | "upsert" | "delete" | "count";
  columns?: string;
  data?: Record<string, unknown> | Record<string, unknown>[];
  onConflict?: string;
  filters?: Filter[];
  order?: { column: string; ascending?: boolean }[];
  limit?: number;
  offset?: number;
  single?: boolean;
  maybeSingle?: boolean;
}

export interface DbResponse<T> {
  data: T | null;
  count?: number | null;
  error: { message: string; code?: string; details?: string } | null;
}

function getBridgeConfig() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const internalSecret = process.env.LEAFAUTH_INTERNAL_SECRET;
  if (!supabaseUrl || !internalSecret) {
    throw new Error("Missing SUPABASE_URL or LEAFAUTH_INTERNAL_SECRET environment variable");
  }
  return {
    endpoint: `${supabaseUrl.replace(/\/$/, "")}/functions/v1/leafauth-db`,
    internalSecret,
  };
}

export async function dbQuery<T = unknown>(req: DbRequest): Promise<DbResponse<T>> {
  const { endpoint, internalSecret } = getBridgeConfig();
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-leafauth-secret": internalSecret,
    },
    body: JSON.stringify(req),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "Unknown bridge error");
    return {
      data: null,
      error: { message: `Database bridge HTTP ${res.status}: ${text}` },
    };
  }

  return (await res.json()) as DbResponse<T>;
}

export function eq(column: string, value: unknown): Filter {
  return { op: "eq", column, value };
}

export function isNull(column: string): Filter {
  return { op: "is", column, value: null };
}

export function gt(column: string, value: unknown): Filter {
  return { op: "gt", column, value };
}

export function lt(column: string, value: unknown): Filter {
  return { op: "lt", column, value };
}

export function ilike(column: string, value: string): Filter {
  return { op: "ilike", column, value };
}
