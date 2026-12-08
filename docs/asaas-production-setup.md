# Preparação do Asaas de Produção

Este documento descreve a configuração necessária para cobrar assinaturas reais do BarberCircuit. **A existência deste código não significa que a integração esteja ativa.** Não configure a chave de Produção nem habilite cobranças até que a revisão, a migration, a publicação autorizada e os testes operacionais tenham sido concluídos.

## Variáveis privadas do servidor

- `ASAAS_BILLING_ENABLED=false`: trava de segurança para manter toda comunicação com o Asaas bloqueada durante testes de navegação. Ausente ou qualquer valor diferente de `true` mantém o bloqueio. Só alterar para `true` com autorização explícita para iniciar operações financeiras reais.

Configure no ambiente que executa o servidor TanStack Start. Nunca use variáveis `VITE_*` para credenciais.

- `ASAAS_ENVIRONMENT=production`: seleciona explicitamente a API oficial.
- `ASAAS_API_KEY`: chave emitida pela conta Asaas de Produção.
- `ASAAS_WEBHOOK_TOKEN`: segredo aleatório forte, igual ao token cadastrado no webhook do Asaas.
- `ASAAS_CRON_SECRET`: segredo aleatório forte para autorizar a reconciliação agendada.

O servidor falha sem fazer chamadas externas se `ASAAS_ENVIRONMENT` não estiver definido como `sandbox` ou `production`. A URL é selecionada no servidor; o navegador nunca recebe a chave.

Endpoints:
- Produção: `https://api.asaas.com/v3`
- Sandbox: `https://api-sandbox.asaas.com/v3`

Não misture a chave de um ambiente com a URL do outro. Não compartilhe credenciais em chats, commits, issues ou código frontend.

## Pré-requisitos antes de ativar

1. Ter uma conta Asaas de Produção aprovada e com cadastro completo.
2. Gerar a chave de API diretamente no painel oficial de Produção.
3. Confirmar que a conta está habilitada para receber Pix e que possui uma chave Pix ativa.
4. Ter o domínio definitivo do BarberCircuit publicado com HTTPS. O webhook não deve ser configurado para endereço de preview ou domínio temporário.
5. Durante testes de navegação, manter `ASAAS_BILLING_ENABLED=false` e não cadastrar a chave de Produção. Para cobrança real, configurar os secrets no ambiente de servidor, sem expô-los ao navegador, e só então habilitar a flag mediante autorização explícita.
6. Aplicar a migration de ambiente somente após revisar o SQL e confirmar o estado dos registros de cobrança.
7. Cadastrar no Asaas o webhook `https://SEU-DOMINIO/api/public/asaas-webhook`, com o mesmo `ASAAS_WEBHOOK_TOKEN`, para eventos de pagamentos e assinaturas.
8. Configurar a rotina de reconciliação para chamar `POST https://SEU-DOMINIO/api/public/asaas-reconcile` com `Authorization: Bearer SEU_ASAAS_CRON_SECRET`.

## Teste controlado de Produção

O primeiro teste deve ser autorizado e acompanhado pelo responsável da conta. Crie no máximo uma cobrança de baixo valor para uma barbearia de teste controlada, confira QR Code e Copia e Cola, pague conscientemente com uma conta pagadora autorizada, confirme o webhook e a reconciliação e verifique o histórico e a liberação de acesso. Registre o resultado e depois trate a cobrança de acordo com as regras financeiras da conta.

Não faça testes repetidos de criação: a operação é idempotente e timeouts podem exigir reconciliação manual antes de nova tentativa.

## Estado desta implementação

- O código suporta seleção explícita do endpoint por `ASAAS_ENVIRONMENT`.
- Toda chamada HTTP ao Asaas é bloqueada no servidor, inclusive leituras, quando `ASAAS_BILLING_ENABLED` não é exatamente `true`; o padrão seguro é desativado.
- A migration proposta altera somente o metadado de ambiente das assinaturas existentes e a restrição/default da coluna; não chama o Asaas nem cria cobranças.
- A migration ainda precisa ser revisada e aplicada no momento autorizado.
- Não há publicação, webhook cadastrado ou teste de pagamento real confirmado por este documento.


## Isolamento dos registros Sandbox

A migração de Produção preserva o valor `environment='sandbox'` dos registros já existentes e altera apenas o padrão para novas assinaturas. O sistema bloqueia operações em uma assinatura cujo ambiente não corresponda ao `ASAAS_ENVIRONMENT` configurado no servidor.

A configuração atual mantém um único ambiente ativo por implantação. Ao mudar para Produção, registros antigos de Sandbox permanecem no banco como histórico e não são reconciliados, consultados, cancelados ou cobrados pela conta de Produção. Para operar Sandbox e Produção simultaneamente será necessária uma evolução separada com credenciais e roteamento por registro.
