import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/asaas-reconcile')({
  server: { handlers: { POST: async ({ request }) => {
    const { secureTokenEqual, reconcileAsaasBilling } = await import('@/lib/billing.server');
    if (!secureTokenEqual(request.headers.get('authorization'), process.env['LOVABLE_CRON_SECRET'] ? `Bearer ${process.env['LOVABLE_CRON_SECRET']}` : undefined)) return new Response('Unauthorized', { status: 401 });
    try { return Response.json(await reconcileAsaasBilling()); } catch { return new Response('Retry later', { status: 500 }); }
  } } },
});
