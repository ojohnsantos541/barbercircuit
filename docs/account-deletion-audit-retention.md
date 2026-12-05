# Retenção da auditoria de exclusão

## Regra

A auditoria detalhada de solicitações encerradas é mantida por seis meses, contados da data de conclusão (ou da data de decisão para solicitações recusadas/canceladas). Uma rotina diária do Supabase Cron elimina os detalhes vencidos.

## O que permanece como comprovante mínimo

- Identificador aleatório da solicitação;
- status final;
- data da solicitação;
- data da revisão, quando existente;
- data da conclusão, quando existente;
- datas de expiração e de sanitização.

## O que é removido após seis meses

- UUIDs que ligam a solicitação à conta e à barbearia;
- nome e slug da barbearia;
- observação/nota de resolução;
- horário de início operacional;
- relatório detalhado de etapas e falhas;
- dados de eventual retenção excepcional já vencida.

A rotina não apaga a linha do comprovante. Ela substitui os detalhes por um marcador técnico de sanitização e é idempotente.

## Proteções

- Solicitações pendentes ou em revisão manual não são apagadas automaticamente.
- Uma retenção excepcional exige motivo e data final; quando a data expira, a rotina volta a poder sanitizar o registro.
- A rotina diária é executada pelo Supabase Cron e chama uma função no schema privado, sem expor endpoint público.
- Nenhuma exclusão de conta ou de dados de clientes ativos é executada por essa rotina.

## Operação e validação

- Job: `barbercircuit-deletion-audit-retention`
- Frequência: diariamente às 03:25 (fuso horário do scheduler do Postgres).
- Função: `private.purge_expired_account_deletion_audit_details()`
- Testes: `supabase/tests/account_deletion_audit_retention.test.sql`

O prazo de seis meses é uma política operacional escolhida para os detalhes da auditoria, não um prazo mínimo imposto pela LGPD. A base legal e a necessidade de manter o comprovante mínimo devem ser revisadas pelo responsável jurídico/encarregado.
