# BarberCircuit — Roadmap de produção

## Assinaturas Asaas Sandbox

- [ ] Preparar tabelas de assinatura e pagamentos com revisão e autorização de aplicação.
- [ ] Implementar criação de assinatura Pix, conferência de pagamento e webhook seguro.
- [ ] Adicionar planos mensal/anual, histórico e cortesia administrativa.
- [ ] Validar testes e fluxo real; registrar webhook somente após publicação autorizada.

## Apresentação comercial

- [x] Landing page pública na rota `/`, responsiva e conectada ao cadastro de proprietários.

## Acesso com Google

- [x] Adicionar Google opcional ao acesso dos clientes, mantendo e-mail/senha, retorno à barbearia e conclusão do WhatsApp.
- [ ] Ativar provedor Google e autorizar URLs de retorno no Supabase externo (depende das credenciais e configuração pelo usuário).
- [ ] Validar entrada real com Google após a configuração do provedor (depende de autorização e conta Google do usuário).

## Correções de segurança selecionadas

- [ ] Exigir autenticação e autorização atuais a cada abertura de anexos do suporte, sem links temporários compartilháveis.
- [x] Bloquear leitura de logotipos quando a barbearia estiver desativada.
- [x] Preservar ativação imediata de novas barbearias conforme regra do proprietário.
- [x] Bloquear envio, alteração e exclusão de capas e logotipos por proprietários suspensos.
- [x] Impedir atribuição direta de contas a clientes pelo proprietário, preservando os vínculos verificados.
- [ ] Ativar proteção contra senhas vazadas no painel do Supabase externo (exige acesso do usuário às configurações de autenticação).

## Base já conectada ao Supabase

- [x] Autenticação de proprietários e recuperação de senha.
- [x] Cadastro e leitura da barbearia do proprietário.
- [x] Serviços: criar, editar, ativar/desativar e excluir.
- [x] Barbeiros: criar, editar, ativar/desativar e excluir.
- [x] Clientes: criar, editar, pesquisar, excluir e consultar histórico.
- [x] Agendamentos internos: listar, criar, alterar status e excluir.
- [x] Validar no servidor que serviço, barbeiro e cliente pertencem à mesma barbearia.
- [x] Dashboard com consultas reais, faturamento por snapshot de preço e fuso de São Paulo.
- [x] Financeiro com receitas de atendimentos concluídos e despesas persistidas.
- [x] Relatórios calculados a partir dos agendamentos reais.
- [x] Configurações persistentes para nome, endereço, telefone e slug público.
- [x] Página pública consulta dados reais da barbearia, serviços e profissionais ativos.
- [x] Página pública com fluxo de escolha de serviço, barbeiro, data, horários livres e confirmação da reserva.
- [x] Navegação sem fallback para a barbearia fictícia.

## Notificações e experiência mobile

- [x] Central visual de notificações no painel com eventos de agendamento em tempo real (novos, cancelados, alterados e mudanças de status).
- [x] Solicitação de permissão para notificações do navegador e registro do service worker.
- [x] Service worker preparado para exibir notificações push recebidas e abrir a agenda ao tocar.
- [x] Habilitar `appointments` na publicação `supabase_realtime` (entrega no navegador ainda precisa de teste ponta a ponta).\n- [x] Disponibilizar atalhos de WhatsApp para o proprietário enviar confirmação e lembrete com texto preenchido a partir do agendamento.\n- [ ] Integrar envio automático via WhatsApp Business Platform, com templates aprovados, credenciais em Supabase Secrets, fila idempotente e rotina agendada.
- [ ] Criar tabela `push_subscriptions` com RLS por usuário/barbearia e persistência das inscrições de dispositivos.
- [ ] Configurar VAPID (chave pública no frontend e chave privada em Supabase Secrets) e Edge Function autenticada para envio Web Push.
- [ ] Criar tabela de notificações persistentes e gatilhos para histórico durável, incluindo lembretes agendados antes do atendimento.

## Banco de dados — correções aplicadas diretamente ao Supabase

- [x] Garantir unicidade de `barbershops.owner_user_id` (pré-verificação sem duplicidades).
- [x] Restringir leitura pública de `barbershops` via RPC de campos mínimos e retirar SELECT direto de `anon`.
- [x] Alterar `is_shop_owner` para SECURITY INVOKER.
- [x] Criar tabelas `barber_weekly_hours` e `barber_time_blocks` com RLS owner-only.
- [x] Criar vínculos compostos para impedir referências entre barbearias diferentes.
- [x] Exigir `appointments.ends_at` e impedir sobreposição concorrente no banco.
- [x] Habilitar Realtime em `appointments`.
- [x] Criar RPC segura para consultar disponibilidade pública por barbearia, profissional, serviço, expediente e agendamentos existentes.
- [x] Criar RPC segura para gravar agendamento público, validar serviço/profissional ativos, criar ou localizar cliente por telefone, registrar snapshot de preço e impedir sobreposição concorrente.
- [ ] Definir rate limit e proteção anti-bot (CAPTCHA) no agendamento público.
- [x] Restringir a exposição pública de `barbershops` por RPC com campos mínimos e adaptar a página pública.
- [ ] Adicionar campos persistentes para slogan, logotipo, expediente semanal e preferências de agendamento.
- [x] Adicionar restrição no banco para impedir conflitos de horário mesmo em duas requisições simultâneas.
- [ ] Criar estrutura de assinaturas, planos, status de cobrança, trial, limites e histórico de pagamentos.

## Pendências de produto e operação

- [ ] Integrar provedor de cobrança recorrente após definição de provedor e credenciais em Secrets.
- [ ] Implementar gestão de plano, assinatura, cancelamento, inadimplência e limites por plano.
- [x] Criar as tabelas `barber_weekly_hours` e `barber_time_blocks` com RLS para o proprietário (ver docs/disponibilidade-barbercircuit.md).
- [x] Interface administrativa para configurar expediente semanal e bloqueios individuais por barbeiro (depende da criação das tabelas no Supabase).
- [x] Conectar a disponibilidade às RPCs públicas e testar uma reserva ponta a ponta em transação revertida (sem criar dados de teste permanentes).
- [ ] Implementar upload de logotipo com Supabase Storage e políticas de acesso.
- [ ] Ativar confirmação/lembretes automáticos por WhatsApp Business Platform após configurar conta Meta, número remetente, token de acesso e templates aprovados.
- [ ] Executar testes de integração com uma conta Supabase real, build de produção e lint.
- [ ] Configurar domínio, monitoramento, política de privacidade e termos de uso.

## Observações de integridade

- [x] Reforçar concorrência com exclusão incluindo intervalo de 5 minutos, mensagens no painel e testes PostgreSQL isolados (8 testes PostgreSQL e 43 testes Vitest aprovados; restrição confirmada no Supabase).
- Não usar dados fictícios como se fossem dados de clientes.
- Dashboard e relatórios usam `appointments.price`, não o preço atual do catálogo.
- O agendamento público já tem interface e RPC transacional no código e no Supabase. Para oferecer horários, o proprietário precisa configurar expediente em Disponibilidade; ainda é necessário publicar o commit no Lovable e testar no navegador.
- O status de build/deploy precisa ser confirmado no ambiente Lovable; não foi executado neste ambiente.

## Central de suporte administrativa

- [x] Corrigir a estrutura de navegação sem remover a autorização administrativa.
- [ ] Validar listagem e histórico com sessão administrativa real (Supabase externo não disponibiliza sessão para os testes automatizados).

## Correção do acesso à exclusão de conta

- [x] Corrigir verificação de autenticação recente com os campos reais do Supabase, mantendo a janela de 10 minutos.
- [x] Remover a prévia da tela, preservar confirmações explícitas e mensagens seguras.
- [x] Validar localmente e revisar o diff, sem executar exclusão, alterar registros ou publicar.

## Alertas selecionados em dezembro de 2026

- [x] Preservar mensagens, chamados e anexos de outros usuários na exclusão da conta do proprietário (testes locais aprovados e função atualizada sem execução).
- [x] Confirmar no Supabase que a leitura de logotipos exige proprietário ativo.
- [x] Restringir fotos de serviços e barbeiros a barbearias ativas: repositórios privados, verificação a cada acesso e testes de revogação; validar fotos reais e bloqueio dos links antigos sem alterar registros.
- [x] Restringir apenas logotipos e capas: armazenamento privado e endereço que verifica barbearia ativa em cada acesso, mantendo fotos de serviços e barbeiros fora desta alteração.
