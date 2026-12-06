import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/asaas-reconcile')({
  server: { handlers: { POST: async ({ request }) => {
    const { secureTokenEqual, reconcileAsaasBilling } = await import('@/lib/billing.server');
    const cronSecret = process.env['ASAAS_CRON_SECRET'] ?? process.env['LOVABLE_CRON_SECRET'];
    if (!secureTokenEqual(request.headers.get('authorization'), cronSecret ? `Bearer ${cronSecret}` : undefined)) return new Response('Unauthorized', { status: 401 });
    try { return Response.json(await reconcileAsaasBilling()); } catch { return new Response('Retry later', { status: 500 }); }
  } } },
});
