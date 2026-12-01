/** Keep concurrent-write failures actionable on create, edit and reactivation. */
export function appointmentWriteError(error: { code?: string; message?: string }, fallback: string) {
  if (error.code === "23P01") {
    return new Error("Este horário não está mais disponível para o barbeiro, incluindo os 5 minutos de intervalo. Escolha outro horário.");
  }
  if (error.code === "23514") return new Error(error.message || "Dados inválidos para este agendamento.");
  return new Error(fallback);
}