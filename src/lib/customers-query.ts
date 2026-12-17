import { queryOptions } from "@tanstack/react-query";
import { getCustomers } from "./customers.functions";

export const customersQuery = queryOptions({
  queryKey: ["owner-customers"],
  queryFn: () => getCustomers(),
  staleTime: 20_000,
});
export type Customer = Awaited<ReturnType<typeof getCustomers>>[number];
