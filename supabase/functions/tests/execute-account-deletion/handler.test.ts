import { handleRequest } from "../../execute-account-deletion/handler.ts";

const userId = "91000000-0000-4000-8000-000000000001";
const shopId = "92000000-0000-4000-8000-000000000001";
const requestId = "93000000-0000-4000-8000-000000000001";
const originalFetch = globalThis.fetch;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function makeToken() {
  const payload = btoa(JSON.stringify({
    sub: userId,
    auth_time: Math.floor(Date.now() / 1000),
  }));
  return `test.${payload}.signature`;
}

function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...Object.fromEntries(new Headers(headers).entries()) },
  });
}

function configureMock(options: {
  failOnBarberPhotos?: boolean;
  failOnShopDelete?: boolean;
  claimResult?: boolean;
  attachmentCount?: number;
} = {}) {
  const calls: Array<{ path: string; method: string; body?: Record<string, unknown>; range?: string; search?: string }> = [];
  const originalEnv = {
    url: Deno.env.get("SUPABASE_URL"),
    anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  };
  Deno.env.set("SUPABASE_URL", "http://mock-supabase.local");
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : undefined;
    const url = new URL(request ? request.url : String(input));
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    let body: Record<string, unknown> | undefined;
    const rawBody = init?.body ?? request?.body;
    if (typeof rawBody === "string") {
      try { body = JSON.parse(rawBody) as Record<string, unknown>; } catch { body = undefined; }
    }
    const requestHeaders = new Headers(request?.headers);
    new Headers(init?.headers).forEach((value, key) => requestHeaders.set(key, value));
    const range = requestHeaders.get("Range") ?? "";
    calls.push({ path: url.pathname, method, body, range, search: url.search });

    if (url.pathname === "/auth/v1/user" && method === "GET") {
      return jsonResponse({ id: userId, aud: "authenticated", role: "authenticated", email: "synthetic@example.test" });
    }
    if (url.pathname.includes("/admin/users")) {
      console.log("Synthetic auth-admin request:", method, url.pathname);
      return jsonResponse({ user: null });
    }
    if (url.pathname === "/rest/v1/account_deletion_requests" && method === "GET") {
      return jsonResponse({
        id: requestId,
        barbershop_id: shopId,
        status: "pending",
        deletion_report: null,
      });
    }
    if (url.pathname === "/rest/v1/account_deletion_requests" && method === "PATCH") {
      return jsonResponse([]);
    }
    if (url.pathname === "/rest/v1/rpc/claim_account_deletion_execution" && method === "POST") {
      return jsonResponse(options.claimResult ?? true);
    }
    if (url.pathname === "/rest/v1/barbershops" && method === "GET") {
      return jsonResponse({ id: shopId, owner_user_id: userId });
    }
    if (method === "GET" && url.pathname === "/rest/v1/support_attachments") {
      // Only the initial ownership query returns rows. Shared-reference lookups
      // use object_path IN (...) and intentionally return no protected files.
      if (!url.searchParams.has("uploaded_by") || options.attachmentCount === undefined) {
        return jsonResponse([]);
      }
      const match = range.match(/(\d+)-(\d+)$/);
      const ownedPage = calls.filter((call) =>
        call.path === "/rest/v1/support_attachments" && call.search?.includes("uploaded_by=eq.")
      ).length - 1;
      const from = match ? Number(match[1]) : Number(url.searchParams.get("offset") ?? Math.max(0, ownedPage) * 1000);
      const to = match ? Number(match[2]) : from + Number(url.searchParams.get("limit") ?? 1000) - 1;
      const count = Math.max(0, Math.min(options.attachmentCount - from, to - from + 1));
      const rows = Array.from({ length: count }, (_, index) => ({ object_path: `attachment-${from + index}.png` }));
      return jsonResponse(rows, 200, { "Content-Range": count ? `${from}-${from + count - 1}/${options.attachmentCount}` : `*/${options.attachmentCount}` });
    }
    if (url.pathname === "/rest/v1/support_tickets" || url.pathname === "/rest/v1/support_attachments") {
      return jsonResponse([]);
    }
    if (url.pathname.startsWith("/storage/v1/object/list/")) {
      const bucket = url.pathname.split("/").at(-1);
      if (options.failOnBarberPhotos && bucket === "barber-photos") {
        return jsonResponse({ message: "Synthetic storage failure" }, 400);
      }
      return jsonResponse([]);
    }
    if (url.pathname.startsWith("/storage/v1/object/") && method === "DELETE") {
      return jsonResponse([]);
    }
    if (url.pathname === "/rest/v1/barbershops" && method === "DELETE") {
      return options.failOnShopDelete
        ? jsonResponse([], 200, { "Content-Range": "*/0" })
        : jsonResponse([], 200, { "Content-Range": "0-0/1" });
    }
    if (url.pathname.startsWith("/rest/v1/") && ["PATCH", "DELETE"].includes(method)) {
      return jsonResponse([], 200, { "Content-Range": "*/0" });
    }
    console.log("Unexpected synthetic request:", method, url.pathname);
    return jsonResponse({ message: `Unexpected mock request: ${method} ${url.pathname}` }, 404);
  };

  return {
    calls,
    restore() {
      globalThis.fetch = originalFetch;
      for (const [key, value] of Object.entries({
        SUPABASE_URL: originalEnv.url,
        SUPABASE_ANON_KEY: originalEnv.anon,
        SUPABASE_SERVICE_ROLE_KEY: originalEnv.service,
      })) {
        if (value === undefined) Deno.env.delete(key);
        else Deno.env.set(key, value);
      }
    },
  };
}

function deletionRequest() {
  return new Request("http://localhost/functions/v1/execute-account-deletion", {
    method: "POST",
    headers: { Authorization: `Bearer ${makeToken()}` },
  });
}

Deno.test("Edge Function completes and saves only the simple execution report", async () => {
  const mock = configureMock();
  try {
    const response = await handleRequest(deletionRequest());
    const result = await response.json() as { success?: boolean };
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    assert(result.success === true, "Expected successful deletion response");
    assert(
      mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "Expected the synthetic auth user to be deleted",
    );
    const completedReport = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as {
        execution_status?: string;
        completed_steps?: string[];
        heartbeat_at?: string;
        step_details?: unknown;
        files?: unknown;
        records?: unknown;
      } | undefined)
      .find((report) => report?.execution_status === "completed");
    assert(completedReport?.completed_steps?.includes("delete_auth_user"), "Expected completed auth deletion step");
    assert(completedReport?.completed_steps?.includes("complete_audit"), "Expected completed audit step");
    assert(completedReport?.heartbeat_at === undefined, "Heartbeat checkpoints should not be stored");
    assert(completedReport?.step_details === undefined, "Detailed per-step checkpoints should not be stored");
    assert(completedReport?.files === undefined && completedReport?.records === undefined,
      "File and row-level inventories should not be stored");
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function records the failed step and never retries after a Storage error", async () => {
  const mock = configureMock({ failOnBarberPhotos: true });
  try {
    const response = await handleRequest(deletionRequest());
    const result = await response.json() as { status?: string; failure_step?: string };
    assert(response.status === 500, `Expected 500, received ${response.status}`);
    assert(result.status === "under_review", "Expected manual review");
    assert(result.failure_step === "remove_barbershop_files", "Expected the failing step to be identified");
    const failedReport = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as {
        execution_status?: string;
        failure_step?: string;
        completed_steps?: string[];
      } | undefined)
      .find((report) => report?.execution_status === "failed");
    assert(failedReport?.failure_step === "remove_barbershop_files", "Expected failure step in the report");
    assert(failedReport.completed_steps?.includes("remove_support_files"), "Expected completed steps in the report");
    assert(
      !mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "The auth user must not be deleted after a partial failure",
    );
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function rejects unsupported methods before accessing Supabase", async () => {
  const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", { method: "GET" }));
  assert(response.status === 405, `Expected 405, received ${response.status}`);
});

Deno.test("Edge Function rejects requests without a bearer token", async () => {
  const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", { method: "POST" }));
  assert(response.status === 401, `Expected 401, received ${response.status}`);
});

Deno.test("Edge Function paginates support records beyond 1000 rows", async () => {
  const mock = configureMock({ attachmentCount: 1001 });
  try {
    const response = await handleRequest(deletionRequest());
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    assert(
      mock.calls.some((call) => call.path === "/rest/v1/support_attachments" && (call.range?.endsWith("1000-1999") || call.search?.includes("offset=1000"))),
      "Expected owned support attachments to fetch a second page",
    );
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function removes Storage files in bounded batches without per-batch checkpoints", async () => {
  const mock = configureMock({ attachmentCount: 250 });
  try {
    const response = await handleRequest(deletionRequest());
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    const removals = mock.calls.filter((call) =>
      call.path === "/storage/v1/object/support-attachments" && call.method === "DELETE"
    );
    assert(removals.length === 3, `Expected 3 bounded Storage removals, received ${removals.length}`);
    const reports = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as Record<string, unknown> | undefined);
    assert(!reports.some((report) => report && "step_details" in report),
      "Storage batches must not create detailed checkpoints");
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function refuses a second execution when the atomic claim is unavailable", async () => {
  const mock = configureMock({ claimResult: false });
  try {
    const response = await handleRequest(deletionRequest());
    assert(response.status === 409, `Expected 409, received ${response.status}`);
    assert(
      !mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "A rejected claim must not delete the auth user",
    );
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function does not delete the auth user if the barbershop deletion affects no row", async () => {
  const mock = configureMock({ failOnShopDelete: true });
  try {
    const response = await handleRequest(deletionRequest());
    const result = await response.json() as { status?: string; failure_step?: string };
    assert(response.status === 500, `Expected 500, received ${response.status}`);
    assert(result.status === "under_review", "Expected administrative review");
    assert(result.failure_step === "delete_barbershop", "Expected the shop deletion step to be recorded");
    assert(
      !mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "The auth user must not be deleted when the shop remains",
    );
  } finally {
    mock.restore();
  }
});
