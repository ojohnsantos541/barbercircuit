# Auditoria inicial de dados e política de retenção — BarberCircuit

**Data da inspeção:** 04/12/2026 (horário de Brasília)  
**Escopo:** banco Supabase, Storage, políticas RLS e fluxo de exclusão de conta.  
**Ambiente:** projeto de produção conectado ao repositório.  
**Status:** diagnóstico inicial; nenhuma linha, arquivo ou configuração foi alterada nesta auditoria.

## 1. Inventário encontrado

Foram identificadas 18 tabelas no schema `public`:

| Grupo | Tabelas | Dados tratados |
|---|---|---|
| Conta e estabelecimento | `profiles`, `barbershops`, `account_deletion_requests` | Nome, telefone/endereço comercial, identificadores de conta, datas e comprovantes de exclusão |
| Operação | `barbers`, `services`, `customers`, `appointments`, `expenses` | Dados de profissionais e clientes, contato, serviços, agenda, valores, observações e despesas |
| Disponibilidade e comunicação | `barber_daily_availability`, `barber_time_blocks`, `barber_weekly_hours`, `barbershop_weekly_hours`, `notifications` | Rotinas, bloqueios, mensagens e notificações |
| Auditoria e suporte | `appointment_history`, `barbershop_status_history`, `support_tickets`, `support_messages`, `support_attachments` | Histórico de alterações, justificativas, solicitações, conversas e metadados de anexos |

O Storage contém quatro buckets:
- `barber-photos` — público;
- `barbershop-logos` — público;
- `service-photos` — público;
- `support-attachments` — privado.

Na consulta pontual foram encontrados 7 objetos no Storage. A quantidade é apenas uma fotografia do momento da auditoria e deve ser reconsultada antes de qualquer limpeza.

## 2. Classificação preliminar e tratamento recomendado

| Categoria | Exemplos | Tratamento recomendado |
|---|---|---|
| Cadastro e perfil | Nome, telefone, e-mail, endereço, perfil do proprietário | Manter enquanto a conta estiver ativa e a finalidade existir; excluir ou anonimizar no encerramento, salvo obrigação legal documentada |
| Dados operacionais | Barbeiros, serviços, horários e disponibilidade | Manter enquanto necessários à operação; remover junto com a barbearia no encerramento, respeitando dependências |
| Clientes e agendamentos | Nome, telefone, e-mail, observações, horário, preço e status | Não manter dados identificáveis sem finalidade; avaliar retenção mínima de comprovantes e obrigações legais; anonimizar quando possível |
| Financeiro | Despesas e valores | Separar registros necessários à contabilidade/defesa de direitos dos dados pessoais que não precisam permanecer |
| Notificações | Título, mensagem e data de leitura | Expirar e excluir após a finalidade operacional; não tratar como histórico permanente |
| Histórico de auditoria | Ator, alterações antigas/novas, justificativas | Preservar somente eventos necessários, removendo identificadores e conteúdo livre que possa conter dados pessoais |
| Suporte | Assunto, descrição, mensagens e anexos | Manter enquanto o chamado estiver ativo; após encerramento, definir prazo curto e justificado; remover anexos e conteúdo pessoal desnecessário |
| Exclusão de conta | Status, datas e resultado da execução | Manter comprovante mínimo, sem conservar identificadores pessoais além do necessário |
| Arquivos | Fotos, logos e anexos | Remover quando a finalidade acabar; na exclusão da barbearia, remover os arquivos vinculados e verificar também objetos órfãos |

**Importante:** a LGPD não estabelece um prazo único para todas essas categorias. Os prazos definitivos devem ser definidos por finalidade, necessidade, obrigações legais e exercício regular de direitos. Esta classificação não é parecer jurídico.

## 3. Problemas técnicos identificados

### 3.1 Comprovante de exclusão pode ficar inacessível ao antigo proprietário

A política RLS de leitura de `account_deletion_requests` exige que a barbearia ainda exista e esteja vinculada ao proprietário. Depois da exclusão da barbearia, essa condição deixa de ser verdadeira. O registro continua no banco, mas o antigo proprietário não consegue consultá-lo pelo acesso normal.

**Direção de correção:** disponibilizar os comprovantes em uma área administrativa protegida, usando o mecanismo de autorização de administrador que já existe no projeto. Não abrir a tabela para usuários comuns.

### 3.2 Histórico administrativo sem política RLS

`barbershop_status_history` está com RLS habilitado, mas sem políticas próprias. O painel administrativo atual usa acesso privilegiado no servidor; não se deve liberar leitura direta pelo navegador para contornar isso.

### 3.3 Dependências podem impedir exclusões futuras

As relações de `appointment_history` e `barbershop_status_history` com `barbershops` usam restrição de exclusão sem cascata. A função atual anonimiza alguns campos, mas não remove o vínculo `barbershop_id` desses históricos.

Também existem vínculos de `support_tickets` com barbearia, cliente e barbeiro. O fluxo atual anonimiza parte do conteúdo, mas mantém esses identificadores relacionais. Se existirem registros vinculados, a exclusão pode ser bloqueada pela integridade referencial.

**Direção de correção:** ajustar o fluxo para tratar explicitamente cada vínculo antes de apagar a barbearia. Não trocar as chaves estrangeiras para cascade sem decisão de retenção, pois isso pode apagar evidências que deveriam ser preservadas.

### 3.4 Conteúdo livre pode conter dados pessoais

Campos como `appointment_history.old_values/new_values`, `support_messages.body`, `support_tickets.description` e `barber_time_blocks.reason` podem receber informações pessoais digitadas pelos usuários. Anonimizar apenas o ID do usuário não garante que o texto esteja anonimizado.

**Direção de correção:** reduzir o conteúdo retido, remover texto livre quando não for necessário e evitar copiar dados pessoais para logs ou notas administrativas.

### 3.5 Storage exige verificação de órfãos

Três buckets são públicos. A exclusão por pasta da barbearia é uma boa base, mas a auditoria de rotina também deve detectar objetos sem registro correspondente no banco, especialmente depois de exclusões interrompidas.

## 4. Política de retenção proposta para validação

| Dados | Regra operacional proposta | Prazo |
|---|---|---|
| Fotos, logos e anexos de conta encerrada | Remoção assim que a exclusão for concluída | Imediato, após confirmação da exclusão |
| Notificações lidas ou antigas | Limpeza periódica após a finalidade operacional | Definir janela curta após validar a experiência do produto |
| Chamados de suporte encerrados | Remover anexos e dados pessoais; manter somente o mínimo necessário | Definir após validação jurídica e operacional |
| Histórico de agendamentos | Anonimizar identificadores e conteúdo livre quando não houver finalidade para mantê-los | Definir conforme obrigações e defesa de direitos |
| Comprovante de exclusão | Manter ID técnico, status, datas e resultado, sem nome, e-mail, telefone ou IDs pessoais desnecessários | Definir prazo documentado; não presumir retenção indefinida |
| Logs de acesso | Seguir a obrigação legal aplicável ao tipo de registro e ao papel do serviço | Validar escopo do Marco Civil e do provedor antes de configurar expurgo |

Nenhuma rotina automática de exclusão deve ser ativada antes da aprovação dos prazos e da validação de backups, dependências e exceções legais.

## 5. Plano de execução

1. Criar uma tela administrativa de **Auditoria e Exclusões**, protegida pelo mesmo middleware de administrador já utilizado em `/admin`.
2. Exibir comprovantes com data, status, resultado e identificador técnico; ocultar IDs pessoais e conteúdo sensível por padrão.
3. Corrigir o fluxo de exclusão para tratar todos os vínculos históricos e de suporte antes de remover a barbearia.
4. Implementar uma verificação de arquivos órfãos no Storage.
5. Validar e documentar os prazos de retenção por categoria.
6. Só então implementar rotinas de expurgo, com registro do que foi eliminado e testes em ambiente controlado.

## 6. Critérios de segurança

- Nunca colocar a chave `service_role` no navegador.
- Toda leitura administrativa deve passar por `requirePlatformAdmin` no servidor.
- Não expor a tabela de exclusões a `anon` ou a todos os usuários autenticados.
- Registrar ações administrativas sem gravar tokens, senhas ou conteúdo pessoal desnecessário.
- Fazer exclusões em lotes controlados e verificar o resultado antes de marcar uma execução como concluída.

## 7. Evidências desta inspeção

- 18 tabelas identificadas no schema `public`.
- 4 buckets identificados no Storage; 7 objetos encontrados na consulta pontual.
- 1 registro de exclusão concluída encontrado na tabela de comprovantes no momento da consulta.
- O Supabase Security Advisor sinalizou RLS habilitado sem política em `public.barbershop_status_history` e em uma tabela do schema privado; também sinalizou funções SECURITY DEFINER acessíveis por papéis autenticados/anon e proteção contra senhas vazadas desativada. Esses avisos precisam de uma revisão de segurança separada; não foram alterados nesta etapa.

**Conclusão:** a prioridade é tornar o comprovante acessível com segurança e corrigir as dependências do fluxo de exclusão. A limpeza automática fica para depois da validação dos prazos, para evitar perda irreversível de registros necessários.
