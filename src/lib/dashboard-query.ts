import { queryOptions } from "@tanstack/react-query";
import { getDashboardData } from "./dashboard.functions";

export const dashboardQuery = (from: string, to: string, timezone = "America/Sao_Paulo") => queryOptions({
  queryKey: ["owner-dashboard", from, to, timezone],
  queryFn: () => getDashboardData({ data: { from, to } }),
});
