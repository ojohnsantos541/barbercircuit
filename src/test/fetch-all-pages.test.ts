import { describe, expect, it, vi } from "vitest";
import { fetchAllPages } from "@/lib/fetch-all-pages";

describe("fetchAllPages", () => {
  it("busca todas as páginas até encontrar uma página incompleta", async () => {
    const fetchPage = vi.fn(async (from: number, to: number) => {
      const all = [1, 2, 3, 4, 5];
      return { data: all.slice(from, to + 1), error: null };
    });

    await expect(fetchAllPages(fetchPage, 2)).resolves.toEqual([1, 2, 3, 4, 5]);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 1);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2, 3);
    expect(fetchPage).toHaveBeenNthCalledWith(3, 4, 5);
  });

  it("faz uma última consulta vazia quando a quantidade é múltipla do tamanho da página", async () => {
    const fetchPage = vi.fn(async (from: number, to: number) => {
      const all = [1, 2, 3, 4];
      return { data: all.slice(from, to + 1), error: null };
    });

    await expect(fetchAllPages(fetchPage, 2)).resolves.toEqual([1, 2, 3, 4]);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage).toHaveBeenLastCalledWith(4, 5);
  });

  it("interrompe quando o banco retorna erro", async () => {
    const fetchPage = vi.fn(async () => ({ data: null, error: new Error("database error") }));
    await expect(fetchAllPages(fetchPage, 2)).rejects.toThrow("database error");
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("rejeita tamanho de página inválido", async () => {
    await expect(fetchAllPages(async () => ({ data: [], error: null }), 0))
      .rejects.toThrow("inteiro positivo");
  });
});
