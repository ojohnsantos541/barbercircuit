import { describe, expect, it } from "vitest";
import { createAppQueryClient } from "@/lib/query-client";

describe("cliente de cache da aplicação", () => {
  it("mantém dados recentes em cache por 10 segundos e retém consultas inativas por 10 minutos", () => {
    const queryClient = createAppQueryClient();

    expect(queryClient.getDefaultOptions().queries).toMatchObject({
      staleTime: 10_000,
      gcTime: 10 * 60_000,
    });

    queryClient.clear();
  });
});
