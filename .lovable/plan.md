# BarberCircuit — solicitação de exclusão da conta e da barbearia

## Escopo

Somente plano. Nenhum código, commit, SQL, migration, dado, objeto do Storage ou publicação foi alterado. Este documento é o único arquivo de planejamento atualizado. Aprovar o plano não autoriza aplicar mudanças no Supabase conectado nem executar exclusões.

## 1. Inspeção realizada e limites

- Configurações: `src/routes/_authenticated/painel.configuracoes.tsx` tem identidade, contato, capa, logo e funcionamento; não possui solicitação de exclusão. `myShopQuery` identifica o proprietário por `owner_user_id`.
- Auth: `/auth` oferece senha e Google; retorno do proprietário em `/auth/owner-google`. Não encontrei encerramento Auth ou reautenticação no código. `requireSupabaseAuth` valida bearer com `getClaims`; administração acrescenta `getUser`, e-mail confirmado e allowlist no servidor. `src/start.ts` mantém bearer e CSRF.
- Metadados conectados: 17 tabelas públicas com RLS, 42 relacionamentos e política DELETE do proprietário em `barbershops`. A interface sozinha não impede exclusão direta pela API; grants efetivos precisam de conferência posterior.
- Migrations locais: `Auth → profiles → barbershops` usa CASCADE, assim como vários dependentes da barbearia. `barbershop_status_history.barbershop_id` e `actor_user_id` usam RESTRICT. Também encontrei RESTRICT em `customers.user_id → auth.users`: o proprietário pode ter vínculos como cliente fora da própria barbearia.
- Suporte: vínculos de usuário/barbearia/cliente/barbeiro usam SET NULL; mensagens/anexos dependem do chamado com CASCADE. SET NULL não anonimiza textos, imagens ou nomes de arquivos.
- `appointment_history` guarda nome do ator e snapshots JSON com nomes/IDs; seu gatilho captura alterações/exclusões. Migrations mostram conclusão automática de atendimentos e limpeza de notificações; execução atual dos jobs não foi consultada.
- `is_active=false` fecha caminhos públicos e gestão normal por RLS. O layout autenticado substitui todo o painel por aviso de inatividade: acompanhamento da solicitação precisará de exceção restrita, sem liberar a operação normal.
- Não há diretório de Edge Functions no repositório; funções internas usam TanStack. Não foi verificado se existem funções implantadas fora do repositório.

**Storage, inventário paginado somente leitura via API:** `barbershop-logos` público: 2 arquivos; `barber-photos` público: 2; `service-photos` público: 2; `support-attachments` privado: 1. São totais do projeto, não de uma barbearia escolhida. Não baixei conteúdos nem determinei retenção individual.

Caminhos do código: `<shopId>/logo`, `<shopId>/cover`, fotos `<shopId>/<entityId>/<uuid>.jpg`, anexos `<ticketId>/<arquivo>` ligados por `support_attachments.object_path`. Inventário futuro deve incluir órfãos e variantes antigas. Desativação/RLS não revoga URLs de buckets públicos nem cópias em cache.

**Limitação:** não executei SQL; ações referenciais foram lidas das migrations, não certificadas integralmente no catálogo remoto. Histórico remoto de migrations, backups e rotinas externas permanecem pendentes de inspeção autorizada.

## 2. Opção em Configurações

Adicionar ao final a seção **Zona de perigo** e o botão **Solicitar exclusão da conta e da barbearia**, apenas para proprietário verificado. Preservar componentes, aparência e acessibilidade desktop/mobile.

Diálogo com confirmação textual específica, checkbox de ciência e comprovação recente de identidade. Informar que:
- é uma solicitação sujeita a análise, não exclusão imediata nem automática;
- confirmar suspende novos agendamentos e o uso operacional;
- reservas existentes, histórico financeiro, suporte e obrigações legais serão analisados;
- a conta é global: seu encerramento pode afetar o acesso como cliente em outras barbearias;
- registros poderão ser retidos com acesso restrito e minimização.

Exibir protocolo/estado, nunca “tudo foi apagado” antes da verificação final. Motivo opcional. Prazo e desistência dependem de política aprovada, sem prazos inventados.

## 3. Fluxo técnico seguro

### A. Reautenticação

No servidor, revalidar usuário no Auth, e-mail confirmado e propriedade pelo UUID. Não confiar em `user_id`, e-mail, metadados ou privilégios enviados pelo navegador.

Proposta uniforme para senha/Google: código enviado ao e-mail já confirmado com recursos nativos do Supabase Auth, sem criar nova conta. Verificar o código e exigir que a identidade retornada seja o mesmo UUID; emitir autorização curta, de uso único, vinculada à sessão, barbearia e finalidade. Validar o mecanismo exato do SDK em ambiente isolado antes de implementá-lo. Alternativa por senha: verificar credencial com cliente Auth separado e comparar UUID, sem substituir silenciosamente a sessão.

Refresh, `iat`, checkbox e retorno Google com sessão reutilizada não provam reautenticação. Se OAuth não provar autenticação recente, usar desafio de e-mail. Limitar tentativas/envios; expirar autorizações; não registrar códigos, senhas ou tokens. Bloquear troca de usuário/e-mail entre desafio e confirmação. Conta administrativa exige análise separada, sem exclusão pelo botão de proprietário.

### B. Solicitar e suspender atomicamente

Transação consome autorização, revalida propriedade, cria/reutiliza uma única solicitação aberta e coloca a barbearia em encerramento com `is_active=false`. Registrar auditoria mínima, não cópia completa dos dados.

RPC SECURITY DEFINER, `search_path` vazio, referências qualificadas e validações internas. Escrita restrita ao serviço verificador; autorização persistida e impossível de fabricar pela API do cliente. Proprietário somente consulta seu protocolo por função autenticada/RLS; não aprova, altera estado ou executa limpeza.

Estado de encerramento separado de suspensão administrativa; impedir reativação durante processamento destrutivo. Revisar DELETE direto de barbearia para impedir bypass de retenção, sem abrir acesso a dependentes. Permitir acompanhamento restrito mesmo quando a loja estiver inativa, sem liberar o painel operacional.

### C. Bloquear todas as entradas de agendamento

Revalidar encerramento no banco: reservas públicas/autenticadas, escrita do dono/Data API, remarcação e reabertura de cancelados. Consulta de horários, inscrição de novos clientes e links privados devem respeitar o estado. Consulta/cancelamento de reservas existentes terá regra própria aprovada.

Compartilhar bloqueio transacional da barbearia entre solicitação e gravações, eliminando corrida entre reserva e suspensão. Padronizar ordem com locks de barbeiro e testar deadlocks. Após confirmação da suspensão, nenhuma nova reserva deve ser gravada. Realtime/cache são atualização visual, não segurança.

### D. Análise humana e retenção

Administrador autorizado analisa reservas futuras/em andamento, disputas, suporte e vínculos globais. Não cancelar silenciosamente nem concluir serviços não prestados. Definir comunicação aos clientes e eventual exportação segura, sem ampliar acesso a dados alheios.

Aprovação humana registra versão da política, categorias a apagar/reter, fundamentos, prazo e impedimentos. Sem política validada, manter pendente e indisponível, sem apagar dados.

### E. Processar dados e Storage; Auth por último

Executor privilegiado acionado pelo administrador: lotes idempotentes, checkpoints persistidos, lease contra execução dupla e erros sanitizados. Não depender de aba aberta, memória global ou trabalho após a requisição terminar.

1. Manifesto por barbearia, dependentes, vínculos Auth e arquivos; revalidar em cada fase.
2. Resolver reservas e preservar evidências autorizadas para retenção.
3. Minimizar identificadores em tabelas, JSON, textos, nomes de arquivos/imagens. Ajustar captura de histórico para não recriar PII na limpeza, sem desligar auditoria globalmente.
4. Remover objetos dispensáveis pela API Storage em lotes; verificar prefixos e vínculos. Não apagar buckets compartilhados nem simular remoção física com DELETE em `storage.objects`. Anexos retidos permanecem privados/restritos. Não apagar todos os uploads do UUID indiscriminadamente.
5. Resolver FKs e comprovar ausência de bloqueadores; só então executar `auth.admin.deleteUser` exclusivamente no servidor. Não usar DELETE SQL em `auth.users` ou chamar soft delete de eliminação definitiva.
6. Confirmar Auth, limpar sessão/cache e comunicar conclusão com categorias retidas. Falha mantém encerramento bloqueado e retomável, sem anúncio de sucesso.

JWTs emitidos podem durar até expirar: negar operações pelo estado persistido e revalidar Auth nos caminhos sensíveis. Definir revogação de sessões e verificar alcance real. Backups, caches e conta Google não desaparecem automaticamente; planejar expiração e reconciliação após restauração.

## 4. O que não apagar sem validação jurídica/negócio

| Categoria | Tratamento até aprovação |
|---|---|
| Agendamentos concluídos, valores, despesas e histórico financeiro | Preservar evidências necessárias a obrigações fiscais/contábeis ou defesa de direitos; minimizar PII quando permitido. |
| Reservas futuras/em andamento | Resolver atendimento, cancelamento e comunicação; não apagar compromisso pendente. |
| Histórico de status, auditoria e protocolo | Preservar evidência mínima; definir prazo e rastreabilidade necessária do ator. |
| Chamados, mensagens e anexos | Classificar disputas/obrigações antes de excluir/anonimizar; SET NULL não basta. |
| Clientes e barbeiros | Dados de terceiros: o pedido do dono não autoriza eliminar contas Auth desses clientes. |
| Dono como cliente em outros tenants | Tratar no escopo da conta global, sem apagar histórico de outra empresa ou reassociar identidade. |
| Backups, logs e cópias externas | Expiração, acesso e restauração; não prometer remoção instantânea de todas as cópias. |

Nenhuma categoria foi declarada obrigatoriamente retida para sempre. Definir fundamento, finalidade, prazo e descarte. Pseudonimização/UUIDs rastreáveis continuam sendo dados pessoais; anonimização deve considerar reidentificação por datas, serviços e conteúdo livre.

## 5. Arquivos e migrations previstos

**Estratégia recomendada:** manter tenant residual inativo e minimizado enquanto houver retenção, não apagar em cascata. Após parecer aprovado, revisar `barbershops.owner_user_id` para nullable/SET NULL quando o perfil cair; revisar `barbershop_status_history.actor_user_id` para nullable/SET NULL com evidência mínima aprovada. Manter RESTRICT da barbearia enquanto o histórico precisar existir; não converter todos os RESTRICT em CASCADE. Identidade durável exigida deve ser preservada em evidência restrita independente do Auth. Tratar explicitamente `customers.user_id` do solicitante, sem tocar nas contas de terceiros.

**Novos arquivos sugeridos:**
- `src/components/barber/AccountDeletionRequest.tsx`: seção, confirmação e protocolo.
- `src/lib/account-deletion-schema.ts`, `account-deletion.functions.ts`, `account-deletion.server.ts`, `account-deletion-query.ts`: validações, ações, executor e leitura própria.
- `src/lib/admin-account-deletion.functions.ts` e `src/routes/admin.exclusoes.tsx`: revisão humana protegida pelo guard existente.
- `docs/account-deletion-retention.md`: política, recuperação e limites.

**Existentes a ajustar:** Configurações; `_authenticated/route.tsx` e `AdminShell.tsx` para acompanhamento restrito/evitar onboarding indevido; funções de agendamentos, branding e ativação nos pontos de bloqueio; `support-attachment-access.ts` para arquivos retidos. Login/recuperação somente onde necessário para negar sessão encerrada, preservando fluxos. Documentar arquitetura em `AGENTS.md` na implementação.

**Migrations propostas, não criadas:**
1. `<timestamp>_account_deletion_requests.sql`: solicitações, desafios/autorização, etapas/auditoria; índices, grants explícitos, RLS e RPCs restritas.
2. `<timestamp>_barbershop_closure_write_guards.sql`: encerramento, bloqueio de gravação/reativação/DELETE e revisão de RPCs/jobs envolvidos.
3. `<timestamp>_account_deletion_retention_links.sql`: somente com parecer, vínculos residuais, nulabilidade, minimização e histórico sem cascade destrutivo.

Regenerar tipos Supabase, sem edição manual. Rota agendada `/api/public/...` só se processamento automático em lotes for aprovado depois; exige autenticação própria do executor. Não criar nova Edge Function por padrão.

## 6. Dependências, riscos e testes

**Dependências:** política LGPD/retenção/comunicação; responsável pela análise; desafio validado no Auth; credencial privilegiada somente servidor; ambiente isolado; conferência autorizada de catálogo/FKs/grants/migration history, rotinas externas e backups antes do SQL definitivo.

**Riscos:** cascatas irreversíveis; órfãos/cache público; reservas concorrentes; gatilhos recriando PII; conclusão automática durante encerramento; conta global; retenção excessiva; replay; falha entre banco/Storage/Auth, que não formam transação única. Rollback pode reverter suspensão antes da limpeza aprovada, mas não recuperar arquivos/dados apagados. Restauração deve respeitar pedidos cumpridos.

**Testes futuros, não executados nesta análise:**
- Vitest: proprietário/cliente/admin, transições, confirmação, senha/Google, OTP inválido/expirado/replay, troca de identidade, sessão antiga e falhas parciais.
- `supabase/tests/account_deletion_security.test.sql`/pgTAP: RLS/grants, UUID injetado, RPC direta sem autorização, RESTRICT/CASCADE/SET NULL, retenção, idempotência, snapshots e reativação.
- Concorrência: reserva vs solicitação, dois executores, retomada, deadlocks e conclusão automática.
- Storage/Auth descartável: paginação, prefixos/órfãos, outro tenant intacto, arquivo retido, erro/retry e Auth apagado por último.
- Playwright autenticado desktop/mobile: dono solicita/lê protocolo; não proprietário recusado; inativo acompanha sem acesso operacional; login/recuperação/Google/clientes/admin preservados.
- CI existente: build, TypeScript, ESLint e unit tests; workflow SQL local já executa `supabase test db`. Nenhum teste destrutivo em produção.

**Liberação futura:** política/desenho aprovados; branch dedicada e testes isolados; revisão do SQL exato; autorização separada para aplicação. Sem merge, aplicação ou publicação nesta etapa.
