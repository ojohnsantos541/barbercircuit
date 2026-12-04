# Análise: cadastro automático de clientes por barbearia

## Escopo desta entrega

Somente análise e proposta. Nenhuma implementação, alteração de banco, migration, dados ou deploy foi realizada para este pedido. Este documento não autoriza executar mudanças. A validação da correção anterior da Central de Suporte fica fora desta análise.

## 1. Diagnóstico confirmado

Inspecionei o código atual e consultei, somente para leitura, as funções, índices, gatilhos, RLS e privilégios no Supabase conectado.

- `CustomerAccountAccess.tsx` cria a conta em `auth.users` com `signUp`, grava nome/WhatsApp em metadados e aguarda confirmação quando não recebe sessão. Não cria `customers`.
- `handle_new_user` e o gatilho `on_auth_user_created` criam apenas `profiles`. Esse perfil é global, não o cadastro de cliente de uma barbearia.
- `/b/$slug` chama `claim_my_customer_profile` ao sincronizar a sessão. A função reutiliza um cadastro já ligado ao mesmo usuário ou tenta vincular um cadastro sem conta por e-mail confirmado. Quando não encontra registro, retorna `not_found`, sem criar cliente.
- `create_customer_booking` atualmente cria `customers` somente depois de validar a reserva; exige e-mail confirmado e identifica o cliente pelo par **barbearia + UUID do usuário**. A definição consultada no banco não procura clientes por telefone.
- O índice parcial único `customers_shop_user_unique` já impede dois registros vinculados ao mesmo usuário na mesma barbearia. Não há índice único de telefone em `customers` no banco consultado.
- `customers` tem RLS: proprietário gerencia sua barbearia e cliente lê somente o registro ligado ao próprio UUID. `anon` não pode ler a tabela. O papel `authenticated` não pode inserir/alterar `user_id` diretamente, mas pode inserir nome pelas permissões atuais de proprietário.
- O retorno do Google valida o usuário, completa nome/WhatsApp e navega ao destino permitido; não realiza a inscrição na barbearia.
- A listagem do painel usa `getCustomers`, filtrado pela barbearia do proprietário. Ela não depende de existir agendamento para mostrar um cliente. A tela não possui assinatura Realtime própria de clientes.

**Conclusão:** falta uma operação de inscrição do cliente na barbearia independente da reserva. Apenas atualizar metadados ou invalidar o cache não cria esse registro. Não foi verificado qual versão histórica originou a regressão; o estado atual explica o comportamento informado.

## 2. Regra de identidade proposta

- A identidade é `auth.users.id`; a inscrição local é `(barbershop_id, user_id)`.
- Nome e telefone são informações de contato, nunca prova de identidade.
- E-mail e confirmação devem ser obtidos do registro autenticado no servidor, nunca aceitos como declaração do navegador ou dos metadados.
- Dois usuários podem compartilhar telefone e continuam separados, inclusive seus históricos.
- Uma conta pode ter um cadastro em cada barbearia, sem cruzar registros ou agendamentos.
- Criar conta não significa confirmar e-mail. Antes da confirmação, não criar um cliente ativo/visível no painel.
- Inscrever alguém exige uma ação de cadastro/acesso com contexto explícito da barbearia. Uma simples visita ao link por usuário conectado não deve gerar inscrições silenciosas.

## 3. Implementação mínima recomendada

### Nova operação autenticada

Propor uma RPC `ensure_my_customer_registration(_slug, _name, _phone)` com retorno estruturado, por exemplo `created`, `already_registered`, `profile_required` ou erro de acesso.

A operação deve:

1. Exigir `auth.uid()` válido e consultar `auth.users` para confirmar e-mail e identidade.
2. Resolver e validar a barbearia ativa pelo slug. O slug informa intenção de inscrição, não concede acesso administrativo.
3. Preservar a restrição atual de não tratar o proprietário da própria barbearia como cliente dessa página; verificar isso no servidor, não apenas na interface.
4. Validar nome e contato como dados, com limites de tamanho; nunca consultar registro por telefone.
5. Sob o mesmo bloqueio transacional por barbearia/usuário utilizado pela reserva, procurar apenas o par `(barbershop_id, auth.uid())`.
6. Se já existir, devolver o mesmo ID, sem sobrescrever notas do proprietário, histórico ou dados de outros registros. Atualização de contato deve ser uma ação explícita e limitada ao próprio cadastro.
7. Se não existir, inserir registro com UUID autenticado e e-mail confirmado obtido do servidor. Tratar concorrência pelo índice único existente, com conflito dirigido ao índice parcial, nunca por telefone/e-mail.
8. Retornar somente os campos do próprio cliente necessários à interface.

**Segurança:** `SECURITY DEFINER`, `search_path` vazio, referências qualificadas e validações internas obrigatórias. Revogar execução de `PUBLIC`/`anon` e conceder somente a `authenticated`. Nenhuma chave privilegiada no navegador; chamada pela sessão do usuário. Não ampliar INSERT/UPDATE direto de `customers.user_id` nem afrouxar RLS.

### Onde chamar

- Cadastro por e-mail em `/b/:slug`: conservar o contexto da barbearia no retorno de confirmação. Se não houver sessão confirmada, mostrar confirmação pendente; não tentar escrever `customers`.
- Após confirmar e retornar: validar a sessão e executar a RPC antes de informar cadastro local concluído, mesmo que o cliente não reserve horário.
- Login de conta já existente iniciado nessa barbearia: após autenticação confirmada e conclusão dos dados, executar a mesma RPC.
- Google: transportar somente destino local permitido, validar a sessão no retorno, solicitar nome/WhatsApp faltantes e executar a mesma RPC para o slug escolhido. Não pressupor confirmação pelo nome do provedor: verificar no servidor.
- Cadastro/login global com destino `/minha-conta`: não escolher barbearia artificialmente. A inscrição local ocorre quando o usuário escolhe explicitamente uma barbearia.
- Falha de inscrição após sucesso de autenticação: manter a conta conectada, mostrar que falta concluir o cadastro na barbearia e permitir tentar novamente. Não reenviar `signUp` nem criar outra conta.
- `create_customer_booking` permanece como proteção de fallback, usando a mesma identidade e serialização. Se a inscrição já existir, a reserva usa seu ID.

**Limitação importante:** esta versão cria o cliente quando a confirmação retorna ao aplicativo. Não garante inscrição se a confirmação ocorrer sem executar a página de retorno, se a rede falhar ou se o navegador fechar nesse instante. `localStorage`/`sessionStorage` não resolvem garantia entre dispositivos.

## 4. Se “no momento da confirmação” exigir garantia independente do navegador

Nesse caso a proposta precisa de **intenção persistente e processamento no servidor**, além da RPC acima; não basta inserir código no callback.

### Tabela proposta: `customer_registration_intents`

Campos mínimos: UUID, UUID do usuário, UUID da barbearia, estado (`pending`, `completed`, `expired`), data de criação, expiração e conclusão, origem do fluxo. Nome/contato, quando armazenados, são dados validados da inscrição, não credenciais. Unicidade por usuário/barbearia, sem unicidade por telefone.

- RLS habilitada; nenhuma leitura/escrita anônima.
- Usuário pode consultar somente suas intenções. Escritas passam pelas funções restritas; não permitir alterar livremente usuário, barbearia ou conclusão.
- Proprietário não precisa acessar intenções pendentes; consulta apenas clientes efetivados de sua barbearia.
- Expiração e limpeza limitada para evitar acúmulo de cadastros não confirmados.

### Captura e conclusão

- No cadastro por e-mail, enviar contexto validado de origem da barbearia. Um gatilho dedicado de criação de usuário pode capturar essa intenção em registro imutável, sem criar cliente visível ainda.
- Metadados são editáveis pelo usuário: capturar a intenção inicial não os torna confiáveis para identidade ou privilégios. Validar destino e dados; derivar UUID do registro do Auth. Nunca reprocessar mudanças arbitrárias posteriores dos metadados como autorização para vincular históricos.
- Um gatilho dedicado na transição de `email_confirmed_at` de nulo para preenchido conclui intenções válidas, revalida barbearia ativa e aplica a mesma lógica idempotente. Para conta já confirmada na criação, tratar esse caso também.
- Conta já existente não gera um novo evento de criação/confirmação: registrar/concluir a intenção por operação autenticada quando entrar pela barbearia.
- No Google, o contexto normalmente chega ao aplicativo no callback, não como metadado inicial controlado pelo app no Auth. Registrar/concluir a intenção após validar a sessão. Se for exigida garantia mesmo sem callback, será necessário um desenho adicional de intenção pré-OAuth correlacionada e assinada no servidor; não fingir que o gatilho conhece o slug automaticamente.
- Não alterar configurações de confirmação, não conceder acesso por metadados e não quebrar o gatilho existente de `profiles`.
- Falhas em gatilhos de Auth podem impedir criação/confirmação de conta: a proposta exige testes isolados, tratamento explícito de intenção inválida sem impedir login e reconciliação idempotente para falhas transitórias. Não ocultar erros inesperados sem possibilidade de recuperação.

Essa alternativa é mais complexa e exigiria migrations futuras revisadas; **nenhuma foi criada ou aplicada nesta análise**.

## 5. Cadastro antigo e vínculo de histórico

Há uma diferença importante entre **conta Auth já existente** e **cadastro manual antigo sem `user_id`**.

- Conta já existente: reutilizar o UUID autenticado e o cadastro local já ligado a ele; se não existir, criar uma inscrição separada.
- Registro ligado a outro UUID: jamais assumir ou reassociar, mesmo com telefone/e-mail iguais.
- Registro manual sem conta: não incorporar automaticamente histórico por telefone.
- A RPC atual `claim_my_customer_profile` também vincula por e-mail confirmado. Embora prove controle atual do e-mail, o campo `customers.email` pode ser preenchido/editado pelo proprietário; isso não prova que o histórico pertence à pessoa.
- Para a versão estrita recomendada, substituir essa chamada automática por inscrição baseada em UUID e restringir/reformular a RPC antiga para não manter um caminho direto de apropriação de histórico. Não basta deixar de chamar uma RPC insegura na interface enquanto ela permanece executável.
- Preservar o registro manual e seu histórico. Se houver necessidade futura de reuni-los, usar convite/vínculo explícito, com prova e autorização próprias; não implementar merge automático nesta correção.
- Duplicidade visual entre um registro manual e uma nova conta é preferível a entregar histórico a outra pessoa. O cadastro existente não deve bloquear inscrição apenas porque seu e-mail/telefone coincide.

## 6. Idempotência, atualização do painel e concorrência

- Callback repetido, recarga, duas abas e login repetido devem devolver o mesmo ID local.
- Inscrição e reserva concorrentes devem compartilhar o bloqueio `(barbearia, usuário)` e o índice único existente; uma inscrição e uma reserva, sem dois clientes.
- Evitar RPCs assíncronas executadas diretamente dentro do callback interno de `onAuthStateChange`: agendar a sincronização fora dele, com deduplicação por usuário/barbearia e cancelamento lógico de resultados antigos.
- Invalidar cache no navegador do cliente não atualiza o navegador do proprietário. Para exibir enquanto o painel já está aberto, prever refetch ao foco/atualização ou assinatura Realtime de INSERT filtrada pela barbearia, com RLS e limpeza da assinatura. Realtime exige verificar a publicação antes de qualquer alteração; não foi proposto como já disponível para clientes.
- A listagem atual tem limite de 1.000 clientes. Aparição imediata e escala devem ser testadas; eventual paginação é uma tarefa separada, não uma ampliação silenciosa desta correção.

## 7. Testes a executar numa implementação futura

**Banco/RPC, em ambiente isolado:**

1. Sem sessão: inscrição recusada; nenhum cliente criado.
2. E-mail não confirmado: nenhuma inscrição visível.
3. Usuário A confirmado: exatamente um cliente na barbearia X antes de qualquer reserva.
4. Duas contas com mesmo telefone: dois IDs locais, sem troca de histórico.
5. Cliente já vinculado: mesmo ID após múltiplas chamadas.
6. Cadastro manual com telefone/e-mail coincidente: não reassociar nem expor histórico.
7. Cliente ligado a outro UUID: permanece intacto.
8. Inscrições simultâneas e inscrição concorrente com reserva: um cadastro por par.
9. Usuário A em X e Y: cadastros separados, consultas/históricos isolados.
10. Barbearia inexistente/inativa e proprietário da própria barbearia: operação recusada sem escrita.
11. Nome/contato inválido, UUID/e-mail injetado pelo navegador e metadados adulterados: não elevar acesso.
12. RLS e grants: `anon` sem dados; cliente sem dados alheios; proprietário sem escrita de vínculo Auth; RPC antiga sem caminho de apropriação.

**Interface e retorno de confirmação:**

- `signUp` sem sessão mostra pendência e não informa inscrição concluída.
- Confirmação, login existente e Google executam inscrição sem reservar.
- Google sem telefone solicita contato; cancelamento/erro não cria cliente nem remove opção e-mail/senha.
- Destino sem barbearia não inscreve em tenant arbitrário; destinos externos são rejeitados.
- Falha de rede, repetição e navegação entre barbearias não criam duplicatas nem atribuem resultado ao slug errado.
- Proprietário lê o cliente pelo painel; cliente vê somente o próprio registro e não recebe histórico manual coincidente.

**Para a alternativa persistente:** confirmar em outro dispositivo e sem callback, usuário já confirmado ao criar, expiração, troca de metadados, suspensão antes de confirmar, falha/reexecução do processamento e preservação do signup/profile existente.

Por ser uma análise sem implementação, **não executei cadastros, reservas, testes com escrita, build, migrations nem deploy**. As garantias propostas ainda precisam de validação ponta a ponta após autorização de implementação.
