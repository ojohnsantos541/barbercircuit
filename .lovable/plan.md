# BarberCircuit — solicitação de exclusão da conta e da barbearia

## Escopo e limites desta etapa

Somente plano técnico. Nenhum código, commit, SQL, migration, dado, arquivo do Storage ou publicação foi alterado. Este documento é o único arquivo de planejamento atualizado; sua aprovação não autoriza aplicar mudanças no Supabase conectado nem executar exclusões.

## 1. Estado inspecionado

- Configurações está em `src/routes/_authenticated/painel.configuracoes.tsx`: dados da barbearia, capa, logo e funcionamento; não possui solicitação de exclusão. A busca `myShopQuery` identifica a barbearia por `owner_user_id`.
- `/auth` oferece senha e Google; o retorno do proprietário está em `/auth/owner-google`. Não encontrei `deleteUser`, reautenticação ou encerramento de conta no código. A proteção de funções valida bearer com `getClaims`; administração acrescenta `getUser`, confirmação de e-mail e allowlist no servidor. A nova operação precisa verificar identidade atual, não apenas uma sessão previamente emitida.
- `src/start.ts` mantém envio de bearer e proteção CSRF. A lógica interna usa funções TanStack; não há diretório de Edge Functions no repositório. Não foi verificado se existem funções implantadas fora dele.
- Metadados conectados confirmam 17 tabelas públicas, RLS e 42 relacionamentos. Existe política de DELETE do proprietário em `barbershops`: esconder um botão não impede tentativa direta pela API. Privilégios efetivos e ações referenciais remotas completas precisam de validação posterior, pois não executei SQL.
- Migrations locais mostram `Auth → profiles → barbershops` com CASCADE, e dependentes da barbearia com CASCADE. Confirmam RESTRICT em `barbershop_status_history.barbershop_id` e `actor_user_id`, e também em `customers.user_id → auth.users`. Esses últimos vínculos podem impedir apagar Auth, inclusive quando o proprietário é cliente de outra barbearia.
- Suporte usa SET NULL nos vínculos de usuário/barbearia/cliente/barbeiro; mensagens e anexos dependem do chamado com CASCADE. SET NULL preserva registros, mas não remove dados pessoais de textos, nomes de arquivos ou imagens.
- `appointment_history` contém nome do ator e snapshots JSON com nomes/IDs; seu gatilho captura alterações/exclusões. As migrations mostram rotinas de conclusão automática de atendimentos e limpeza de notificações; execução/configuração atuais dessas rotinas não foram consultadas.
- `is_active=false` fecha caminhos públicos e gestão normal por RLS. O layout autenticado substitui todo o painel por aviso de inatividade: será necessário acesso restrito ao acompanhamento da solicitação, sem liberar a operação normal.

### Storage inspecionado, somente leitura

Inventário paginado via API Storage: `barbershop-logos` público, 2 arquivos; `barber-photos` público, 2; `service-photos` público, 2; `support-attachments` privado, 1. São totais do projeto, não de uma barbearia escolhida. Não baixei conteúdos nem estabeleci obrigação de retenção de cada arquivo.

Padrões do código: logos/capas em `<shopId>/logo` e `<shopId>/cover`; fotos em `<shopId>/<entityId>/<uuid>.jpg`; anexos em `<ticketId>/<arquivo>`, relacionados por `support_attachments.object_path`. Arquivos órfãos e variantes antigas devem entrar no inventário futuro. URL pública pode continuar acessível e em cache após desativação: RLS não revoga leitura de bucket público.

## 2. Experiência proposta

No final de Configurações, seção **Zona de perigo**, com botão **Solicitar exclusão da conta e da barbearia**, apenas para o proprietário verificado. Preservar componentes, identidade visual, acessibilidade e apresentação mobile.

Diálogo deve informar:
- é uma solicitação sujeita a análise, não exclusão imediata nem automática;
- confirmar suspende novos agendamentos e o uso operacional da barbearia;
- agendamentos existentes, dados financeiros, suporte e obrigações legais serão analisados;
- a conta é global: encerrá-la pode afetar o acesso como cliente em outras barbearias;
- alguns registros poderão ser retidos com acesso restrito e minimização de dados.

Exigir confirmação textual específica, checkbox de ciência e comprovação recente de identidade. Exibir protocolo e estado, nunca “tudo foi apagado” antes da verificação final. Motivo opcional; não exigir justificativa para exercer direitos. Prazo e possibilidade de desistência dependem de política aprovada, sem prazo inventado.

## 3. Fluxo seguro

### A. Comprovação de identidade

Revalidar usuário no Auth no servidor, e-mail confirmado e propriedade pelo UUID. Não aceitar `user_id`, e-mail ou privilégios enviados pelo navegador como prova.

Proposta uniforme para senha e Google: desafio de código enviado ao e-mail já confirmado, usando recursos nativos do Supabase Auth, sem criar nova conta. Validar o código e a identidade retornada, exigir o mesmo UUID do solicitante e emitir autorização curta, de uso único, vinculada à sessão, barbearia e finalidade. Validar comportamento real do SDK em ambiente isolado antes de escolher o mecanismo definitivo. Alternativa de senha: verificar credencial com cliente Auth separado e comparar UUID, sem registrar senha nem trocar silenciosamente a sessão existente.

Não considerar renovação do token, `iat`, checkbox ou retorno Google com sessão reutilizada como reautenticação. Limitar tentativas/envios; expirar desafios, não guardar códigos, senhas ou tokens em logs. Se OAuth não provar autenticação recente, usar o desafio de e-mail. Bloquear troca de usuário/e-mail entre desafio e confirmação. Conta administrativa exige análise separada, sem exclusão pelo botão de proprietário.

### B. Registrar e suspender de forma atômica

Após comprovação e confirmação, transação no banco deve consumir a autorização, revalidar propriedade, criar/reutilizar uma única solicitação aberta e colocar a barbearia em encerramento com `is_active=false`. Registrar auditoria mínima, sem copiar todo o cadastro.

RPC SECURITY DEFINER com `search_path` vazio, referências qualificadas e validações internas. Escrita restrita ao serviço verificador; autorização de uso único persistida e impossível de fabricar pela API do cliente. Proprietário somente lê seu protocolo via função autenticada/RLS; não pode aprovar, alterar estado ou executar limpeza. Não ampliar acesso direto a dados dependentes.

Usar estado de encerramento próprio, distinto de suspensão administrativa. Impedir reativação pelo administrador enquanto houver processamento destrutivo; não confiar só no booleano. Revisar DELETE direto de barbearia e impedir bypass da retenção; limitar essa alteração ao recurso de encerramento.

### C. Fechar todas as entradas de agendamento

Revalidar encerramento no banco em criação/reserva pública e autenticada, escrita do proprietário, Data API, remarcação e eventual reabertura de cancelados. Consultas de horários, inscrição de novos clientes e links privados de barbeiros devem respeitar o estado. Cancelamento/consulta de reservas existentes terá regra própria aprovada, sem bloqueio indiscriminado.

Compartilhar bloqueio transacional da barbearia entre solicitação e gravações para eliminar corrida entre reserva e suspensão; padronizar ordem de locks com os locks de barbeiro já existentes e testar deadlocks. Após confirmação da suspensão, nenhuma nova reserva pode ser gravada. Invalidação e eventos Realtime melhoram a interface, mas não são a barreira de segurança.

### D. Análise humana e política de retenção

Administrador autorizado analisa reservas futuras/em andamento, disputas, suporte aberto e vínculos globais. Não cancelar silenciosamente, nem transformar serviços não prestados em concluídos. Definir comunicação aos clientes e eventual exportação segura antes da limpeza; exportação não pode ampliar acesso do proprietário a dados alheios.

Aprovação humana registra versão da política, categorias a apagar/reter, fundamentos, prazo de retenção e eventuais impedimentos. Sem política validada, manter solicitação pendente e barbearia indisponível, sem apagar dados.

### E. Processamento retomável, seguido do Auth

Executor privilegiado, acionado pelo administrador, processa lotes idempotentes com checkpoints persistidos, lease contra execução dupla e erros sanitizados. Nenhum trabalho depende de uma aba aberta, de memória global ou de execução após terminar uma requisição.

1. Manifesto por barbearia, dependentes, vínculos Auth e objetos Storage; revalidar antes de cada fase.
2. Tratar reservas e preservar os registros autorizados para retenção.
3. Remover/minimizar identificadores em tabelas, JSON, textos, nomes de arquivos e anexos conforme política. Ajustar o gatilho de histórico para não recriar PII durante a limpeza, sem desligar auditoria globalmente.
4. Apagar objetos dispensáveis pela API Storage, em lotes; verificar prefixos e vínculos, nunca apagar buckets compartilhados ou executar DELETE em `storage.objects` para simular remoção física. Reter anexos legalmente necessários de modo privado e restrito. Não apagar automaticamente todos os arquivos enviados pelo UUID: podem pertencer a outros contextos.
5. Resolver FKs e comprovar ausência de bloqueadores; só então solicitar `auth.admin.deleteUser` no servidor. Não usar DELETE SQL em `auth.users` nem tratar soft delete como eliminação definitiva.
6. Confirmar resultado Auth, limpar cache/sessão do aplicativo e emitir confirmação final com categorias retidas. Em falha, manter encerramento bloqueado e permitir retomar, sem anunciar conclusão.

Sessões/JWT já emitidos podem durar até expirar: negar operações pela situação persistida e revalidar Auth nos caminhos sensíveis. Definir revogação de sessões e verificar seu alcance real. Cópias em backups, caches e Google não desaparecem automaticamente; definir expiração e reconciliação após restauração.

## 4. O que não apagar sem validação jurídica/negócio

| Categoria | Tratamento seguro até aprovação |
|---|---|
| Agendamentos concluídos, valores, despesas e histórico financeiro | Preservar evidências necessárias a obrigações fiscais/contábeis ou defesa de direitos; minimizar PII quando permitido. |
| Reservas futuras/em andamento | Resolver atendimento, cancelamento e comunicação; não apagar compromisso pendente. |
| `barbershop_status_history`, auditoria e protocolo de exclusão | Preservar evidência mínima; validar prazos e se a identidade do ator precisa continuar rastreável. |
| Chamados, mensagens e anexos | Classificar disputas/obrigações antes de excluir ou anonimizar; SET NULL sozinho não basta. |
| Cadastros/históricos de clientes e barbeiros | São dados de terceiros; a vontade do proprietário não autoriza eliminar contas Auth desses clientes. |
| Vínculos do próprio proprietário como cliente em outros tenants | Analisar no escopo da conta global, sem apagar histórico de outra empresa ou reassociar identidade. |
| Backups, logs e cópias externas | Política de expiração, acesso e restauração; não prometer remoção instantânea de todas as cópias. |

Nenhuma destas categorias foi declarada obrigatoriamente retida para sempre. Jurídico/negócio deve definir fundamento, finalidade, prazo e descarte. Pseudonimização/UUIDs rastreáveis continuam sendo dados pessoais; anonimização deve considerar reidentificação por datas, serviços e conteúdo livre.

## 5. Detalhes técnicos e arquivos previstos

**Proposta estrutural:** manter uma barbearia residual inativa quando houver registros a reter, com identidade minimizada, ao invés de apagar em cascata. Para permitir encerrar Auth, revisar `barbershops.owner_user_id` para vínculo nullable com SET NULL, preservando o tenant residual quando o perfil cair. Revisar `barbershop_status_history.actor_user_id` para identidade nullable/SET NULL e evidência mínima aprovada; manter proteção contra exclusão da barbearia enquanto o histórico precisar existir. Não substituir todos os RESTRICT por CASCADE. Se identidade durável for exigida, guardar evidência restrita independente do Auth antes de desvincular. Os vínculos `customers.user_id` do solicitante precisam de tratamento explícito aprovado; não tocar nas contas de terceiros.

**Novos módulos sugeridos:**
- `src/components/barber/AccountDeletionRequest.tsx`: seção, confirmação e acompanhamento.
- `src/lib/account-deletion-schema.ts`, `.functions.ts`, `.server.ts`: validação, funções autenticadas e executor exclusivamente servidor.
- `src/lib/account-deletion-query.ts` e `admin-account-deletion.functions.ts`: protocolo próprio e revisão administrativa.
- `src/routes/admin.exclusoes.tsx`: análise humana protegida pelo guard existente.
- `docs/account-deletion-retention.md`: matriz aprovada, procedimentos, recuperação e limites.

**Arquivos existentes a ajustar:** Configurações; layout `_authenticated/route.tsx` para acompanhamento restrito mesmo inativo; `AdminShell.tsx` para impedir recriação/onboarding indevido; funções de agendamentos/branding e ativação administrativa nos pontos de bloqueio; recuperação/login apenas onde necessário para impedir sessão encerrada, preservando os fluxos atuais. Revisar `support-attachment-access.ts` para acesso a arquivos retidos; documentar arquitetura em `AGENTS.md` numa futura implementação.

**Migrations propostas, não criadas:**
1. `<timestamp>_account_deletion_requests.sql`: solicitações, desafios/autorização, etapas e auditoria mínima; índices, grants explícitos, RLS, transições validadas e RPCs restritas.
2. `<timestamp>_barbershop_closure_write_guards.sql`: estado de encerramento, bloqueio de gravações/reativação/DELETE e revisão das RPCs/rotinas envolvidas.
3. `<timestamp>_account_deletion_retention_links.sql`: somente após parecer aprovado, vínculos residuais, nulabilidade, minimização e tratamento do histórico sem cascade destrutivo.

Tipos Supabase devem ser regenerados, não editados manualmente. Uma rota agendada `/api/public/...` só seria necessária se processamento automático em lotes fosse aprovado posteriormente; exige autenticação própria do executor. Não criar nova Edge Function por padrão.

## 6. Dependências, riscos e testes

**Dependências:** política LGPD/retenção e comunicação; responsável pela análise; desafio de identidade validado no Auth; credencial privilegiada somente no servidor; ambiente isolado; conferência autorizada de catálogo/FKs/grants/migration history, rotinas implantadas e backups antes de qualquer SQL definitivo. Ações referenciais foram lidas das migrations, não certificadas integralmente no banco remoto.

**Riscos centrais:** cascatas irreversíveis; arquivos órfãos/cache público; concorrência de reservas; gatilhos recriando dados pessoais; conclusão automática alterando reservas durante encerramento; conta global com vários contextos; retenção excessiva; desafio reutilizado; falha entre banco, Storage e Auth, que não formam uma única transação. Rollback pode reverter suspensão antes de limpeza aprovada, mas não recuperar arquivos/dados apagados; restauração deve respeitar solicitações já cumpridas.

**Testes futuros, sem execução nesta análise:**
- Vitest: autorização e transições, dono/cliente/admin, confirmação, senha/Google, OTP inválido/expirado/replay, troca de identidade, sessão antiga e falhas parciais.
- pgTAP em `supabase/tests/account_deletion_security.test.sql`: RLS/grants, UUID injetado, RPC direta sem autorização, RESTRICT/CASCADE/SET NULL, retenção, idempotência, minimização de snapshots e bloqueio de reativação.
- Concorrência: reserva vs solicitação, dois executores, retomada, deadlocks e conclusão automática.
- Storage/Auth em Supabase descartável: inventário paginado, prefixos/órfãos, não tocar outro tenant, arquivo retido, erro de remoção, retry e Auth apagado por último.
- Playwright autenticado desktop/mobile: dono solicita e lê protocolo sem agendar; conta não proprietária não consegue solicitar; barbearia inativa acompanha sem recuperar acesso normal; login/recuperação/Google/clientes/admin preservados.
- CI existente: build, TypeScript, ESLint e unit tests; workflow SQL local já executa `supabase test db`. Nenhum teste destrutivo contra produção.

**Liberação futura:** primeiro política e desenho aprovados; depois branch dedicada e testes isolados; revisão do SQL exato; autorização separada para aplicação no Supabase. Sem merge, aplicação ou publicação nesta etapa.
