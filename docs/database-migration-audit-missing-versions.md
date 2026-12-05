# Auditoria das seis migrations ausentes do histórico

## Objetivo e escopo

Este documento registra o que foi possível confirmar sobre seis versões que constam no histórico de migrations do Supabase de produção, mas cujos arquivos SQL originais não foram encontrados no repositório GitHub.

A auditoria foi feita por comparação do histórico versionado, leitura dos arquivos SQL existentes no repositório e consultas somente de leitura aos metadados do banco remoto (catálogo, estrutura, permissões, índices, constraints, funções e triggers). Não foram consultados registros de clientes, agendamentos ou outros dados operacionais.

**Esta auditoria não recupera nem substitui os scripts originais.** A presença atual de um objeto no banco não prova, por si só, qual era o conteúdo exato da migration que o criou ou modificou.

## Versões sem arquivo SQL original

| Versão registrada no Supabase | Tema indicado pelo identificador | Situação da investigação |
| --- | --- | --- |
| `20261128022016_barbercircuit_availability_tenant_integrity_and_public_lookup` | Integridade por barbearia e consulta pública | Objetos e regras relacionados existem no schema atual; o SQL histórico original não foi recuperado. |
| `20261128022028_secure_public_shop_reads_and_owner_policy_function` | Leitura pública segura e função de política do proprietário | A função `is_shop_owner(uuid)` existe e verifica o proprietário autenticado e a loja ativa. O arquivo original continua ausente. |
| `20261128022043_barbercircuit_policy_and_index_optimization` | Políticas e otimização de índices | Políticas e índices relacionados foram encontrados no schema atual. Não é possível atribuir cada definição à migration ausente sem o SQL original. |
| `20261128022049_require_appointment_end_time` | Obrigatoriedade do horário final do agendamento | `appointments.ends_at` está definido como NOT NULL no schema atual. O script original não foi recuperado. |
| `20261128022113_limit_public_shop_lookup_to_anon` | Permissão de consulta pública por papel | O estado atual de permissões deve ser interpretado junto com migrations posteriores, descritas abaixo. |
| `20261128022201_enforce_availability_and_block_conflicts_transactionally` | Validação transacional de disponibilidade e conflitos | Triggers, funções, constraints e índices atuais implementam regras de disponibilidade e prevenção de conflitos. O script original não foi recuperado. |

## Evidências do estado atual

As consultas de metadados confirmaram, no momento da auditoria:

- A tabela `appointments` possui `barbershop_id`, `starts_at`, `ends_at` e `status` como campos obrigatórios.
- A função `is_shop_owner(_shop uuid)` existe, usa a identidade autenticada e verifica a propriedade de uma barbearia ativa.
- Existem funções de leitura pública da barbearia e de horários, com permissões específicas por papel.
- Existem funções e triggers de validação de disponibilidade e de prevenção de conflitos entre agendamentos e bloqueios de horário.
- A validação atual considera intervalos de cinco minutos e bloqueios de agenda; há também regras para evitar sobreposição e preservar intervalos entre agendamentos.
- Foram encontrados índices, constraints e políticas RLS relacionados às tabelas de agenda e agendamentos.

Esses achados descrevem o schema e o comportamento observados atualmente. Eles não devem ser tratados como cópia fiel dos seis scripts históricos ausentes.

## Esclarecimento sobre a consulta pública autenticada

O nome da versão `20261128022113_limit_public_shop_lookup_to_anon` pode sugerir que a consulta pública deveria ser exclusiva ao papel `anon`. Porém, o histórico versionado contém uma migration posterior, `20261130151901_authenticated_customer_booking.sql`, que volta a conceder acesso ao papel `authenticated` para a função `get_public_barbershop_by_slug` e para a consulta de horários públicos.

Essa migration posterior explica que a página de agendamento continua pública e que clientes autenticados também precisam consultar esses dados. Portanto, a permissão atual de `authenticated` não foi classificada isoladamente como vulnerabilidade nem como evidência de regressão.

A função de criação pública antiga `create_public_booking` teve suas permissões revogadas posteriormente; o fluxo versionado mais recente exige conta de cliente verificada para criar agendamentos.

## Limitações e riscos

1. As seis versões constam no histórico remoto, mas seus arquivos SQL não foram localizados no repositório nem recuperados do histórico de commits pesquisado.
2. O schema atual permite verificar objetos e regras presentes hoje, mas não reconstituir com segurança a sequência exata de alterações históricas.
3. Não se deve criar migrations fictícias com os nomes e timestamps antigos apenas para fazer o histórico parecer completo.
4. Não se deve executar `supabase db reset` para tentar reconstruir o banco.
5. Não se deve aplicar migrations pendentes ou reconstruídas no projeto remoto sem revisão específica e autorização explícita.
6. Esta auditoria não substitui testes funcionais, revisão de segurança ou validação em um banco isolado.

## Próximas ações seguras

- Preservar este relatório como registro da investigação.
- Manter o histórico de migrations transparente, distinguindo arquivos originais disponíveis de versões cujo SQL não foi recuperado.
- Se os scripts originais forem encontrados em backup confiável, comparar seu conteúdo com o schema atual antes de qualquer decisão.
- Continuar usando o workflow local de testes SQL do repositório para validar as migrations versionadas disponíveis.

## Operações realizadas

- Consultas remotas somente de leitura a metadados do banco.
- Consultas ao histórico e aos arquivos versionados no GitHub.
- Nenhuma migration foi aplicada ao Supabase remoto.
- Nenhuma tabela, policy, função, trigger, índice ou dado de produção foi alterado por esta auditoria.
- Nenhuma branch paga do Supabase foi criada.
