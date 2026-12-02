# Recuperação e alinhamento das migrations do banco

## Problema observado

O workflow de Supabase local não conseguia construir um banco limpo. A primeira falha registrada foi uma referência a `public.barber_weekly_hours`, tabela existente no projeto remoto, mas sem migration correspondente no repositório.

A consulta de metadados somente leitura confirmou que produção também contém `barber_time_blocks`, além de índices, chaves estrangeiras compostas, regras de não sobreposição e políticas RLS para as duas tabelas.

## O que esta alteração faz

- Recria `barber_weekly_hours` e `barber_time_blocks` a partir da estrutura observada em produção.
- Inclui as chaves estrangeiras que impedem associar horários a barbeiros de outra barbearia.
- Inclui as regras de intervalo válido e de não sobreposição.
- Habilita RLS e reproduz as políticas de gerenciamento pelo proprietário.
- Alinha os prefixos de 28 migrations com as versões registradas em `supabase_migrations.schema_migrations`, preservando o conteúdo SQL. Isso corrige a ordem local que estava divergindo da sequência realmente aplicada no projeto.

## Limitações e próximos passos

O histórico remoto contém seis versões antigas sem arquivo SQL correspondente no GitHub. Esta alteração não inventa o conteúdo dessas migrations. O workflow local deve ser executado para revelar se alguma outra dependência do schema precisa ser recuperada a partir de metadados de produção.

O teste pgTAP adicionado valida a existência das tabelas, RLS, políticas de proprietário e restrições de não sobreposição.

## Segurança

- As consultas usadas para obter a estrutura de produção foram somente leitura e limitaram-se a metadados.
- Nenhuma migration foi aplicada ao projeto Supabase remoto.
- Nenhum registro de cliente, agendamento ou barbearia foi consultado ou alterado.
- Nenhuma branch paga do Supabase foi criada.
- O workflow usa somente um Supabase local descartável no runner do GitHub Actions.
