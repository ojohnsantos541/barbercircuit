import { createFileRoute, Outlet } from "@tanstack/react-router";
import { verifyPlatformAdminAccess } from "@/lib/admin-middleware";

// The administrative guard is shared by the dashboard and the support inbox.
// Only the index route renders the dashboard; children render through Outlet.
export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    await verifyPlatformAdminAccess();
  },
  component: Outlet,
});
