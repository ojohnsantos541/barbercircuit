# Histórico de migrations do BarberCircuit

## Situação conhecida do projeto Supabase

O histórico consultado no projeto remoto registra as seguintes versões aplicadas:

- `20261125000352`
- `20261125000506`
- `20261128022016`
- `20261128022028`
- `20261128022043`
- `20261128022049`
- `20261128022113`
- `20261128022201`
- `20261128022401`
- `20261128120840` — `prevent_future_appointment_completion`
- `20261128121421` — `protect_booked_weekly_hours_from_deletion`

## Recuperação registrada no GitHub

A PR #119 restaurou no repositório a estrutura de `barber_weekly_hours` e `barber_time_blocks` por meio da migration:

- `20261128022300_restore_barber_schedule_tables.sql`

Essa é uma migration de recuperação baseada nos metadados observados no banco remoto. Ela não pretende reproduzir o conteúdo original de nenhuma das seis versões ausentes listadas abaixo.

A mesma PR alinhou os prefixos de 29 arquivos de migration com as versões correspondentes do histórico remoto, preservando o conteúdo SQL existente. Também adicionou testes pgTAP para verificar as tabelas, RLS, políticas de proprietário e restrições de não sobreposição.

Após a integração da PR #119, o workflow de banco local foi executado com sucesso no GitHub Actions: inicialização do Supabase local, aplicação das migrations do repositório e execução dos testes SQL. Esse resultado valida a construção do banco local a partir do estado versionado atual; não comprova que os seis scripts históricos ausentes foram recuperados nem autoriza aplicar migrations no projeto remoto.

## Seis arquivos históricos ainda ausentes

Os seguintes identificadores continuam registrados no histórico remoto, mas seus arquivos SQL originais não foram encontrados no histórico Git consultado:

1. `20261128022016_barbercircuit_availability_tenant_integrity_and_public_lookup`
2. `20261128022028_secure_public_shop_reads_and_owner_policy_function`
3. `20261128022043_barbercircuit_policy_and_index_optimization`
4. `20261128022049_require_appointment_end_time`
5. `20261128022113_limit_public_shop_lookup_to_anon`
6. `20261128022201_enforce_availability_and_block_conflicts_transactionally`

O registro de migrations do Supabase informa versões e nomes, mas não armazena o SQL original. Não devemos inventar esses scripts nem declarar que foram recuperados. A estrutura e o comportamento atuais de algumas dessas funcionalidades foram verificados separadamente por metadados, mas isso não substitui os arquivos originais.

## Cuidados obrigatórios

- **Não executar `supabase db reset`.**
- Não tentar reaplicar migrations antigas no projeto remoto.
- Não aplicar migrations no Supabase de produção sem revisão e autorização explícita separada.
- Não criar branches pagas do Supabase para testes sem autorização.
- Manter os testes SQL em ambiente local/isolado do GitHub Actions.

## Próximas etapas

1. Continuar a investigação dos seis arquivos ausentes, comparando o SQL versionado, as funções, triggers, permissões e metadados atuais.
2. Documentar claramente o que pode ser reconstruído com segurança e o que permanece desconhecido.
3. Só então propor eventuais migrations corretivas, em PRs separadas e com testes locais.
