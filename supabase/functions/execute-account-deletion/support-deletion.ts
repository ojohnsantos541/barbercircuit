type RunStep = (name: string, action: () => Promise<void>) => Promise<void>;
type AttachmentPath = { object_path: string };
type QueryResult = { data: AttachmentPath[] | null; error: unknown };
interface SupportQuery extends PromiseLike<QueryResult> {
  eq(column: string, value: string): SupportQuery;
  in(column: string, values: string[]): SupportQuery;
  or(filters: string): SupportQuery;
  order(column: string): SupportQuery;
  range(from: number, to: number): SupportQuery;
}
interface SupportClient {
  from(table: string): {
    select(columns: string): SupportQuery;
    update(values: Record<string, unknown>): SupportQuery;
    delete(): SupportQuery;
  };
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ error: unknown }>;
    };
  };
}

async function readAll(
  page: (from: number, to: number) => PromiseLike<QueryResult>,
): Promise<AttachmentPath[]> {
  const rows: AttachmentPath[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await page(offset, offset + 999);
    if (error) throw new Error("Could not safely read support attachment ownership.");
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return rows;
  }
}

// The shop owner may remove only their own contributions, not other requesters'
// evidence. Shop/customer/barber references are detached by existing SET NULL FKs.
export async function deleteOwnerSupport(
  admin: SupportClient,
  userId: string,
  runStep: RunStep,
): Promise<void> {
  let paths: string[] = [];
  await runStep("read_support_records", async () => {
    const owned = await readAll((from, to) =>
      admin.from("support_attachments").select("object_path")
        .eq("uploaded_by", userId).order("id").range(from, to));
    const candidates = [...new Set(owned.map((row) => row.object_path).filter(Boolean))];
    // A shared object must survive if any other contributor still references it.
    const protectedPaths = new Set<string>();
    for (let offset = 0; offset < candidates.length; offset += 100) {
      const references = await readAll((from, to) =>
        admin.from("support_attachments").select("object_path")
          .in("object_path", candidates.slice(offset, offset + 100))
          .or(`uploaded_by.is.null,uploaded_by.neq.${userId}`)
          .order("id").range(from, to));
      references.forEach((row) => protectedPaths.add(row.object_path));
    }
    paths = candidates.filter((path) => !protectedPaths.has(path));
  });

  await runStep("remove_support_files", async () => {
    for (let offset = 0; offset < paths.length; offset += 100) {
      const { error } = await admin.storage.from("support-attachments")
        .remove(paths.slice(offset, offset + 100));
      if (error) throw new Error("Could not remove owned support attachments.");
    }
  });

  await runStep("anonymize_user_support_messages", async () => {
    const { error } = await admin.from("support_messages").update({
      sender_user_id: null, body: "Conteúdo removido conforme solicitação de exclusão.",
    }).eq("sender_user_id", userId);
    if (error) throw new Error("Could not anonymize owned support messages.");
  });

  await runStep("anonymize_support_tickets", async () => {
    const { error } = await admin.from("support_tickets").update({
      requester_user_id: null,
      subject: "Solicitação de suporte encerrada",
      description: "Dados pessoais removidos conforme solicitação de exclusão.",
    }).eq("requester_user_id", userId);
    if (error) throw new Error("Could not anonymize owned support tickets.");
  });

  await runStep("delete_user_attachment_rows", async () => {
    const { error } = await admin.from("support_attachments").delete()
      .eq("uploaded_by", userId);
    if (error) throw new Error("Could not remove owned support attachment records.");
  });
}