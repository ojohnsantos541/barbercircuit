# Modelo de recuperação de senha — BarberCircuit

Este diretório guarda a versão oficial, revisável pelo Git, do HTML usado no e-mail de recuperação de senha do Supabase.

## Arquivo

- `password-recovery.html`: template em português brasileiro, com layout responsivo e identidade visual preta e dourada.

## Aplicar no projeto Supabase hospedado

O HTML no GitHub **não atualiza sozinho** o template do projeto hospedado. Depois da revisão e aprovação deste PR:

1. Abra o projeto BarberCircuit no Supabase.
2. Acesse **Authentication → Email Templates → Reset Password**.
3. No campo **Subject**, informe: `Redefina sua senha | BarberCircuit`.
4. Abra `supabase/templates/password-recovery.html` neste repositório e copie todo o conteúdo HTML para o campo de conteúdo do template.
5. Salve e faça um novo teste solicitando um link de recuperação.

O remetente é configurado separadamente em **Authentication → Settings → SMTP Settings**. Este template não altera remetente, SMTP, DNS, URL de site ou Redirect URLs.

## Compatibilidade e segurança

- Preserve exatamente `{{ .ConfirmationURL }}` nos dois links. O Supabase gera esse endereço com o token e o redirecionamento definidos pelo fluxo atual.
- Não substitua o link por uma URL fixa e não exponha tokens manualmente.
- O template é apenas a apresentação do e-mail. Ele não altera o fluxo de autenticação, a validação da sessão de recuperação ou a página `/reset-password`.
- O HTML usa tabelas e estilos inline para compatibilidade com clientes de e-mail.
- O aviso de segurança informa que, se a pessoa não solicitou a redefinição, pode ignorar a mensagem.

## Desenvolvimento local

A configuração do template hospedado é feita no Dashboard do Supabase. Este arquivo é mantido no repositório como fonte versionada para revisão e cópia; não foi adicionado ao `supabase/config.toml` para evitar confundir a configuração local com a atualização do projeto remoto.
