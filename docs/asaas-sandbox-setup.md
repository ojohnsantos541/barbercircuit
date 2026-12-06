# Histórico: configuração do Asaas Sandbox

> Documento histórico da etapa de testes. Para preparar a conta oficial, siga [asaas-production-setup.md](./asaas-production-setup.md). Não use as credenciais descritas aqui em Produção.


## Variáveis do servidor

Configure estas variáveis no ambiente que executa o servidor TanStack Start (não apenas no painel do Supabase):

- `ASAAS_API_KEY`: chave de API da conta **Sandbox** do Asaas. O cliente usa exclusivamente `https://api-sandbox.asaas.com/v3`.
- `ASAAS_WEBHOOK_TOKEN`: segredo aleatório compartilhado com o webhook do Asaas. Configure o mesmo valor no campo de token do webhook; o servidor valida o cabeçalho `asaas-access-token`.
- `ASAAS_CRON_SECRET`: segredo opcional para proteger chamadas automatizadas ao endpoint de reconciliação `/api/public/asaas-reconcile`.

O código mantém compatibilidade temporária com `ASAAS_CONNECTION_WEBHOOK_TOKEN` e `LOVABLE_CRON_SECRET`, mas as variáveis dedicadas acima são as recomendadas.

## Configuração da conta Sandbox

1. Use uma conta criada em https://sandbox.asaas.com/ e uma chave de API emitida nesse mesmo ambiente.
2. Cadastre e confirme uma chave Pix com status `ACTIVE`. O BarberCircuit verifica essa condição antes de criar uma assinatura Pix.
3. Configure o webhook para apontar para `https://SEU-DOMINIO/api/public/asaas-webhook` e envie os eventos de cobrança e assinatura.
4. Mantenha `pixAutomaticAuthorizationMode: DISABLED`: o fluxo do BarberCircuit usa Pix manual (QR Code e Copia e Cola), sem ativar a oferta opcional de débito recorrente automático.
5. Para testar a liquidação, use outra conta Sandbox com saldo de teste e confira os eventos, o status da cobrança e a liberação de acesso.

## Observações de segurança

- A chave de API é lida somente no servidor e nunca deve ser enviada ao navegador.
- Não use uma chave de Produção com a URL Sandbox nem uma chave Sandbox com a URL de Produção.
- O Sandbox não movimenta dinheiro real. Os registros criados nele não são transferidos para Produção.
- Antes do go-live, será necessário trocar endpoint e chave, configurar os webhooks de Produção e repetir os testes ponta a ponta.
