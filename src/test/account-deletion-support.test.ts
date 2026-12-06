import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { deleteOwnerSupport } from "../../supabase/functions/execute-account-deletion/support-deletion";

const ownerId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";
type Row = Record<string, unknown>;

function fixture(extraAttachments: Row[] = [], failReads = false) {
  const rows: Record<string, Row[]> = {
    support_tickets: [
      { id: "owner-ticket", requester_user_id: ownerId, barbershop_id: "shop", subject: "Owner" },
      { id: "customer-ticket", requester_user_id: customerId, barbershop_id: "shop", subject: "Customer evidence" },
    ],
    support_messages: [
      { id: "owner-message", ticket_id: "owner-ticket", sender_user_id: ownerId, body: "Owner content" },
      { id: "customer-message", ticket_id: "customer-ticket", sender_user_id: customerId, body: "Customer evidence" },
      { id: "admin-message", ticket_id: "owner-ticket", sender_user_id: null, body: "Admin reply" },
    ],
    support_attachments: [
      { id: "owner-file", ticket_id: "owner-ticket", uploaded_by: ownerId, object_path: "owner/image.png" },
      { id: "customer-file", ticket_id: "customer-ticket", uploaded_by: customerId, object_path: "customer/image.png" },
      ...extraAttachments,
    ],
  };
  const removed: string[] = [];
  const calls: URL[] = [];
  // Every request is handled in memory; no server, account or real file is touched.
  const fakeFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    calls.push(url);
    if (url.pathname.startsWith("/storage/")) {
      const body = await request.json() as { prefixes: string[] };
      removed.push(...body.prefixes);
      return Response.json([]);
    }
    const table = url.pathname.split("/").at(-1) ?? "";
    if (failReads && request.method === "GET") return Response.json({ message: "Unavailable" }, { status: 500 });
    const matches = (row: Row) => [...url.searchParams].every(([column, filter]) => {
      if (["select", "order", "offset", "limit"].includes(column)) return true;
      if (column === "or") return row['uploaded_by'] === null || row['uploaded_by'] !== ownerId;
      if (filter.startsWith("eq.")) return row[column] === filter.slice(3);
      if (filter.startsWith("in.(")) return filter.slice(4, -1).split(",").includes(String(row[column]));
      throw new Error(`Unexpected filter ${column}`);
    });
    const selected = (rows[table] ?? []).filter(matches);
    if (request.method === "PATCH") {
      const values = await request.json() as Row;
      selected.forEach((row) => Object.assign(row, values));
      return new Response(null, { status: 204 });
    }
    if (request.method === "DELETE") {
      rows[table] = (rows[table] ?? []).filter((row) => !matches(row));
      return new Response(null, { status: 204 });
    }
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 1000);
    return Response.json(selected.slice(offset, offset + limit));
  };
  const admin = createClient("https://supabase.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: crypto.randomUUID() },
    global: { fetch: fakeFetch },
  });
  // Narrow the SDK's recursive generic types at the protocol boundary.
  const run = () => deleteOwnerSupport(
    admin as unknown as Parameters<typeof deleteOwnerSupport>[0],
    ownerId,
    async (_step, action) => action(),
  );
  return { rows, removed, calls, run };
}

describe("owner account deletion preserves customer support (offline only)", () => {
  it("preserves customer tickets, customer messages and administrator replies", async () => {
    const f = fixture();
    await f.run();
    expect(f.rows['support_tickets']?.find((r) => r['id'] === "customer-ticket"))
      .toMatchObject({ requester_user_id: customerId, subject: "Customer evidence" });
    expect(f.rows['support_messages']?.find((r) => r['id'] === "customer-message"))
      .toMatchObject({ sender_user_id: customerId, body: "Customer evidence" });
    expect(f.rows['support_messages']?.find((r) => r['id'] === "admin-message"))
      .toMatchObject({ body: "Admin reply" });
    expect(f.rows['support_tickets']?.find((r) => r['id'] === "owner-ticket"))
      .toMatchObject({ requester_user_id: null });
  });

  it("removes only owner attachments, retaining customer files and records", async () => {
    const f = fixture();
    await f.run();
    expect(f.removed).toEqual(["owner/image.png"]);
    expect(f.rows['support_attachments']).toEqual([
      { id: "customer-file", ticket_id: "customer-ticket", uploaded_by: customerId, object_path: "customer/image.png" },
    ]);
  });

  it("preserves objects shared with another user or a removed contributor", async () => {
    const f = fixture([
      { id: "shared-customer", uploaded_by: customerId, object_path: "owner/image.png" },
      { id: "second-owner", uploaded_by: ownerId, object_path: "shared/old.png" },
      { id: "shared-old", uploaded_by: null, object_path: "shared/old.png" },
    ]);
    await f.run();
    expect(f.removed).toEqual([]);
    expect(f.rows['support_attachments']?.some((r) => r['id'] === "shared-customer")).toBe(true);
    expect(f.rows['support_attachments']?.some((r) => r['id'] === "shared-old")).toBe(true);
  });

  it("stops before deletion if ownership cannot be read", async () => {
    const f = fixture([], true);
    await expect(f.run()).rejects.toThrow("Could not safely read");
    expect(f.removed).toEqual([]);
    expect(f.rows['support_tickets']?.find((r) => r['id'] === "owner-ticket")?.['requester_user_id']).toBe(ownerId);
  });

  it("processes owner attachments beyond the 1000-row page limit", async () => {
    const f = fixture(Array.from({ length: 1000 }, (_, i) => ({
      id: `extra-${i}`, uploaded_by: ownerId, object_path: `owner/${i}.png`,
    })));
    await f.run();
    expect(f.removed).toHaveLength(1001);
    expect(f.removed).toContain("owner/999.png");
    expect(f.calls.some((url) => url.searchParams.get("offset") === "1000")).toBe(true);
  });
});