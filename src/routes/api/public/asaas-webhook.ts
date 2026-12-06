import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/asaas-webhook')({
  server: { handlers: { POST: async ({ request }) => {
    const { handleAsaasWebhook } = await import('@/lib/billing.server');
    return handleAsaasWebhook(request);
  } } },
});
