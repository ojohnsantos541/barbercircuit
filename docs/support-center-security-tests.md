# Testes de segurança da Central de Suporte

## Objetivo

O arquivo `supabase/tests/support_center_security.test.sql` contém testes pgTAP da migration `20261202030000_support_center_foundation.sql`. Os testes rodam somente no Supabase local descartável do GitHub Actions.

## Cobertura

- RLS habilitado nas duas tabelas e privilégios mínimos para `anon` e `authenticated`.
- INSERT limitado às colunas que o solicitante pode preencher.
- Cliente A não consegue ler chamados ou mensagens do cliente B.
- Cliente não consegue anexar ao chamado o perfil de outro cliente.
- Proprietário não consegue ler chamados privados de clientes.
- Proprietário só consegue relacionar barbeiros da própria barbearia.
- Cliente consegue criar chamado válido e responder ao próprio chamado aberto.
- Cliente não consegue responder a chamado de outra pessoa ou a chamado encerrado.
- Proprietário só visualiza os próprios chamados.

## Dados e isolamento

Os testes criam quatro usuários fictícios, duas barbearias, dois barbeiros, dois clientes, chamados e mensagens de exemplo. Os usuários são simulados pelo papel PostgreSQL `authenticated` e pela claim JWT `request.jwt.claim.sub`, usando os mesmos mecanismos que as políticas RLS consultam.

Tudo é executado dentro de uma única transação e termina com `ROLLBACK`. Nenhum dado de produção é acessado ou alterado. O workflow inicia um Supabase local no runner do GitHub Actions, sem secrets, token de acesso, `supabase link` ou conexão ao projeto remoto.

## Execução

O workflow `.github/workflows/support-center-sql.yml` inicia o Supabase local, aplica as migrations do repositório nesse banco descartável e executa `supabase test db`. A aprovação do workflow é necessária antes de considerar os testes validados.

## Limitações

- Os testes verificam RLS e privilégios no banco; não substituem testes de interface nem de funções administrativas server-side.
- O painel administrativo deverá continuar protegido por `requirePlatformAdmin` no servidor e por chave secreta mantida somente no ambiente server-side.
- A migration da Central de Suporte permanece apenas no GitHub até autorização separada e explícita para aplicação remota.
