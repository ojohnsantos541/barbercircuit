# Central de suporte — proposta de banco de dados

## Escopo desta etapa

Esta proposta cria somente a base de dados para chamados e mensagens. Não cria ainda telas, notificações, anexos, integrações com WhatsApp ou automações.

## Tabelas

- `support_tickets`: solicitante, tipo de solicitante, barbearia relacionada, cliente/barbeiro relacionado, assunto, categoria, prioridade, status e datas.
- `support_messages`: histórico de mensagens vinculado a cada chamado.

Índices adicionais em `customer_id` e `barber_id`, combinados com a data de criação, ajudam a localizar chamados por cliente/barbeiro e reduzem o custo de verificações de chave estrangeira durante exclusões.

## Quem pode abrir chamados

- **Cliente:** usuário autenticado. Pode abrir chamado geral sem informar uma barbearia ou vincular um chamado à própria ficha de cliente já associada à conta.
- **Proprietário:** usuário autenticado que seja dono da barbearia indicada. Pode relacionar o chamado a um barbeiro da mesma barbearia.
- **Barbeiro:** o cadastro atual de barbeiros não possui identidade de autenticação própria. Nesta primeira versão, o proprietário deverá abrir o chamado em nome da equipe e indicar o barbeiro relacionado. Um acesso individual de barbeiro exigirá uma etapa futura de identidade/login e autorização.

## Segurança

- RLS habilitado nas duas tabelas.
- Usuário autenticado só lê os próprios chamados e mensagens.
- Cliente só pode vincular o chamado a uma ficha de cliente pertencente à sua conta.
- Proprietário só pode abrir chamados vinculados à própria barbearia.
- Se uma barbearia, ficha de cliente ou cadastro de barbeiro for excluído posteriormente, a referência correspondente no chamado fica nula (`ON DELETE SET NULL`), preservando o histórico e as mensagens. O solicitante continua podendo consultar o próprio chamado pelo vínculo com sua conta.
- As relações entre solicitante, barbearia, cliente e barbeiro são validadas pela política RLS no momento da criação; as referências podem ficar nulas depois para preservar o histórico.
- Respostas enviadas pelo usuário só podem ser inseridas como `requester`, no próprio chamado, enquanto não estiver resolvido/fechado.
- Usuários do navegador não recebem permissões de atualização/exclusão; privilégios de INSERT são concedidos somente para colunas que o solicitante pode controlar, deixando status, prioridade e datas sob controle do servidor.
- Atendimento administrativo será feito exclusivamente por funções de servidor protegidas por `requirePlatformAdmin` e chave secreta mantida no servidor. Nenhuma chave privilegiada vai para o navegador.
- Acesso anônimo é revogado explicitamente.
- Como o Supabase passou a exigir exposição explícita de novas tabelas no Data API em alguns projetos, antes da ativação deve-se confirmar que as duas tabelas estão expostas no schema permitido do projeto; os GRANTs e as políticas RLS não substituem essa configuração.

## Categorias e estados iniciais

Categorias: agendamentos, acesso à conta, perfil da barbearia, equipe e serviços, dúvidas de cobrança, problema técnico e outros.

Estados: aberto, em atendimento, aguardando usuário, resolvido e fechado.

Prioridades: baixa, normal, alta e urgente. A prioridade será definida pela equipe de suporte no servidor; o usuário não terá permissão para alterá-la após a criação.

## Limites e decisões futuras

- Esta etapa exige conta autenticada para abrir chamado. Um formulário para visitantes sem login fica para uma decisão futura.
- Anexos, upload e retenção de arquivos não fazem parte desta migration.
- Não existe acesso independente de barbeiro no modelo atual.
- A migration não concede acesso do proprietário aos chamados privados abertos por clientes.
- As mensagens internas da equipe não estão incluídas; serão desenhadas separadamente para não correr risco de exposição.
- O campo `billing_questions` é apenas categoria de suporte e não implementa cobrança ou pagamento.

## Riscos e rollback

- Nenhuma tabela ou dado existente é alterado ou apagado.
- A migration cria duas tabelas, índices e políticas. Para rollback, após interromper qualquer uso dessas tabelas, remover primeiro as políticas e depois as tabelas `support_messages` e `support_tickets`. Isso apagaria chamados e mensagens criados depois da aplicação.
- Não aplicar esta migration até revisão explícita do SQL e das políticas de RLS.
