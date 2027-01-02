import { z } from "zod";

const cepResponseSchema = z.object({
  cep: z.string(),
  state: z.string().length(2),
  city: z.string().min(1),
  neighborhood: z.string().optional().default(""),
  street: z.string().optional().default(""),
  timezoneName: z.string().min(1),
});

export async function resolveBrazilianCep(value: string) {
  const cep = value.replace(/\D/g, "");
  if (!/^\d{8}$/.test(cep)) throw new Error("Informe um CEP válido com 8 números.");

  let response: Response;
  try {
    response = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    throw new Error("Não foi possível consultar o CEP agora. Tente novamente.");
  }
  if (!response.ok) {
    if (response.status === 404) throw new Error("CEP não encontrado. Confira os números digitados.");
    throw new Error("O serviço de consulta de CEP está temporariamente indisponível.");
  }

  const parsed = cepResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("Não foi possível identificar o fuso horário deste CEP. Confira o endereço ou tente outro CEP da região.");
  }

  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: parsed.data.timezoneName });
  } catch {
    throw new Error("O serviço retornou um fuso horário inválido para este CEP.");
  }

  return {
    cep,
    city: parsed.data.city,
    state: parsed.data.state,
    street: parsed.data.street,
    neighborhood: parsed.data.neighborhood,
    timezone: parsed.data.timezoneName,
  };
}
