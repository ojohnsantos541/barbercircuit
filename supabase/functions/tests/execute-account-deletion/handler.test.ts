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

function configureMock(options: { failOnBarberPhotos?: boolean; failOnShopDelete?: boolean; manySupportRecords?: boolean } = {}) {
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
    if (url.pathname.startsWith("/auth/v1/admin/users/")) {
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
      return jsonResponse(true);
    }
    if (url.pathname === "/rest/v1/barbershops" && method === "GET") {
      return jsonResponse({ id: shopId, owner_user_id: userId });
    }
    if (
      options.manySupportRecords &&
      method === "GET" &&
      (url.pathname === "/rest/v1/support_tickets" || url.pathname === "/rest/v1/support_attachments")
    ) {
      const from = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 1000);
      const count = Math.max(0, Math.min(1001 - from, limit));
      const rows = Array.from({ length: count }, (_, index) =>
        url.pathname.endsWith("support_tickets")
          ? { id: `ticket-${from + index}` }
          : { object_path: `ticket-${from + index}/attachment.png` }
      );
      return jsonResponse(rows, 200, { "Content-Range": `${from}-${from + count - 1}/1001` });
    }
    if (
      url.pathname === "/rest/v1/support_tickets" ||
      url.pathname === "/rest/v1/support_attachments"
    ) {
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

Deno.test("Edge Function completes the synthetic deletion and persists the audit report", async () => {
  const mock = configureMock();
  try {
    const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
      method: "POST",
      headers: { Authorization: `Bearer ${makeToken()}` },
    }));
    const result = await response.json() as { success?: boolean };
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    assert(result.success === true, "Expected successful deletion response");
    assert(
      mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "Expected the synthetic auth user to be deleted",
    );
    const completedReport = mock.calls.some((call) =>
      call.path === "/rest/v1/account_deletion_requests" &&
      call.method === "PATCH" &&
      (call.body?.deletion_report as { execution_status?: string } | undefined)?.execution_status === "completed"
    );
    assert(completedReport, "Expected a completed audit report to be persisted");
    const checkpointReport = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as {
        heartbeat_at?: string;
        step_details?: Record<string, { status?: string }>;
      } | undefined)
      .find((report) => report?.step_details?.["verify_barbershop"]?.status === "completed");
    assert(typeof checkpointReport?.heartbeat_at === "string", "Expected heartbeat timestamp in checkpoint report");
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function pauses and records the failure when Storage returns an error", async () => {
  const mock = configureMock({ failOnBarberPhotos: true });
  try {
    const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
      method: "POST",
      headers: { Authorization: `Bearer ${makeToken()}` },
    }));
    const result = await response.json() as { status?: string; failure_step?: string };
    assert(response.status === 500, `Expected 500, received ${response.status}`);
    assert(result.status === "under_review", "Expected the deletion to require administrative review");
    assert(result.failure_step === "remove_barbershop_files", "Expected the Storage step to be identified");
    const pausedReport = mock.calls.some((call) =>
      call.path === "/rest/v1/account_deletion_requests" &&
      call.method === "PATCH" &&
      (call.body?.deletion_report as { execution_status?: string } | undefined)?.execution_status === "paused"
    );
    assert(pausedReport, "Expected a paused audit report to be persisted");
    const failureReport = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as {
        execution_status?: string;
        heartbeat_at?: string;
        step_details?: Record<string, { status?: string }>;
      } | undefined)
      .find((report) => report?.execution_status === "paused");
    assert(failureReport?.step_details?.["remove_barbershop_files"]?.status === "started",
      "Expected the interrupted step to remain marked as started");
    assert(typeof failureReport?.heartbeat_at === "string", "Expected heartbeat timestamp after failure");
    assert(
      !mock.calls.some((call) => call.path.startsWith("/auth/v1/admin/users/") && call.method === "DELETE"),
      "The auth user must not be deleted after a partial failure",
    );
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function rejects unsupported methods before accessing Supabase", async () => {
  const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
    method: "GET",
  }));
  assert(response.status === 405, `Expected 405, received ${response.status}`);
});

Deno.test("Edge Function rejects requests without a bearer token", async () => {
  const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
    method: "POST",
  }));
  assert(response.status === 401, `Expected 401, received ${response.status}`);
});

Deno.test("Edge Function paginates support tickets and attachments beyond 1000 rows", async () => {
  const mock = configureMock({ manySupportRecords: true });
  try {
    const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
      method: "POST",
      headers: { Authorization: `Bearer ${makeToken()}` },
    }));
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    for (const table of ["support_tickets", "support_attachments"]) {
      assert(
        mock.calls.some((call) => call.path === `/rest/v1/${table}` && call.search?.includes("offset=1000")),
        `Expected ${table} to fetch the second page; observed: ${JSON.stringify(mock.calls.filter((call) => call.path === `/rest/v1/${table}`))}`,
      );
    }
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function checkpoints Storage batches before and after each removal", async () => {
  const mock = configureMock({ manySupportRecords: true });
  try {
    const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
      method: "POST",
      headers: { Authorization: `Bearer ${makeToken()}` },
    }));
    assert(response.status === 200, `Expected 200, received ${response.status}`);
    const reports = mock.calls
      .filter((call) => call.path === "/rest/v1/account_deletion_requests" && call.method === "PATCH")
      .map((call) => call.body?.deletion_report as {
        step_details?: Record<string, { status?: string; planned_count?: number }>;
      } | undefined);
    assert(
      reports.some((report) => report?.step_details?.["storage:support-attachments:batch:1"]?.status === "started"),
      "Expected a persisted checkpoint before the first Storage batch",
    );
    assert(
      reports.some((report) => report?.step_details?.["storage:support-attachments:batch:1"]?.status === "completed"),
      "Expected a persisted checkpoint after the first Storage batch",
    );
  } finally {
    mock.restore();
  }
});

Deno.test("Edge Function does not delete the auth user if the barbershop deletion affects no row", async () => {
  const mock = configureMock({ failOnShopDelete: true });
  try {
    const response = await handleRequest(new Request("http://localhost/functions/v1/execute-account-deletion", {
      method: "POST",
      headers: { Authorization: `Bearer ${makeToken()}` },
    }));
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
