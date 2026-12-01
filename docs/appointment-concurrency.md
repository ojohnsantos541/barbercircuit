# Concorrência de agendamentos

## Diagnóstico confirmado em 01/12/2026

O banco remoto já tinha `appointments_no_overlapping_active` e o gatilho
`trg_enforce_appointment_availability` com advisory lock. Portanto, a afirmação
anterior de que o painel não tinha proteção contra sobreposição estava incompleta.
A consulta de pré-verificação encontrou zero pares de reservas não canceladas
com intervalo inferior a cinco minutos.

## Reforço aplicado

A restrição adicional `appointments_no_overlapping_with_gap` compara intervalos
semiabertos de início até término + cinco minutos, por barbeiro. O cálculo usa
timestamps UTC para que a expressão indexada seja imutável. A proteção anterior,
os gatilhos, as permissões e todos os registros foram preservados.

A restrição protege qualquer escrita, inclusive reservas concorrentes do painel
e da página pública, edição, remarcação e reativação de cancelados. Não depende
da visibilidade de outras reservas pelas políticas RLS nem do snapshot de leitura
de uma consulta prévia. Cancelados não ocupam horário; profissionais diferentes
podem atender simultaneamente. Exatamente cinco minutos de intervalo é permitido.

Conflitos produzem SQLSTATE `23P01`. Criação, edição e alteração de status no
painel traduzem esse erro em orientação para escolher outro horário. As funções
públicas existentes já propagam seus erros de disponibilidade à interface.

## Validação reproduzível

`python3 src/test/appointment-concurrency.py` cria um PostgreSQL temporário,
aplica a **migração real** em uma tabela mínima e testa duas conexões simultâneas,
intervalos, cancelamentos, profissionais diferentes, edição e reativação.
Requer PostgreSQL com btree_gist e execução como usuário não-root (quando root,
usa o usuário local lovable). Não usa credenciais nem dados do Supabase.

`bunx vitest run src/test/appointment-errors.test.ts src/test/appointment-rules.test.ts src/test/working-shifts.test.ts --maxWorkers=2`
verifica tratamento de erros e regras existentes.

O teste isolado comprova a exclusão concorrente no PostgreSQL, não substitui um
teste autenticado do fluxo inteiro painel + página pública no Supabase.

Resultado nesta revisão: oito testes PostgreSQL aprovados, incluindo duas
conexões concorrentes com apenas uma reserva confirmada; 43 testes Vitest
aprovados; restrição confirmada por consulta ao catálogo remoto; aplicação sem
erros de compilação. O teste autenticado não foi possível porque este Supabase
externo não permite gerar uma sessão do proprietário pelo ambiente de revisão.

A migração não introduziu avisos de segurança. O Supabase reportou 13 avisos
anteriores: uma tabela com RLS sem política, três avisos de execução pública
de funções SECURITY DEFINER, oito de execução por autenticados e proteção
contra senhas vazadas desabilitada. Esses itens precisam de revisão separada;
o alerta sobre função SECURITY DEFINER não prova, sozinho, acesso indevido.

## Risco e reversão

A instalação precisa de um bloqueio breve na tabela; os limites são cinco
segundos para obter o bloqueio e sessenta segundos para a operação. Se encontrar
reservas incompatíveis, a instalação falha sem alterá-las. Para reverter, aplicar
uma migração que remova **somente** `appointments_no_overlapping_with_gap`;
`appointments_no_overlapping_active` continua impedindo sobreposição simples.