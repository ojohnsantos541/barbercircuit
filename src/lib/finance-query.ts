import { queryOptions } from "@tanstack/react-query";
import { getFinancialData } from "./finance.functions";
export const financialQuery = (from:string,to:string,timezone="America/Sao_Paulo")=>queryOptions({queryKey:["owner-financial",from,to,timezone],queryFn:()=>getFinancialData({data:{from,to}})});
