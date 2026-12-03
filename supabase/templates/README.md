# Modelos de e-mail — BarberCircuit

Este diretório guarda as versões oficiais, revisáveis pelo Git, dos HTMLs usados nos e-mails de autenticação do Supabase.

## Arquivos

- `password-recovery.html`: recuperação de senha, em português brasileiro, com layout responsivo e identidade visual preta e dourada.
- `confirm-signup.html`: confirmação de cadastro, com a mesma identidade visual e botão para validar o endereço de e-mail.

## Aplicar no projeto Supabase hospedado

Os HTMLs no GitHub **não atualizam sozinhos** os templates do projeto hospedado. Depois da revisão e aprovação deste PR, aplique cada modelo separadamente:

### Confirmação de cadastro

1. Abra o projeto BarberCircuit no Supabase.
2. Acesse **Authentication → Email Templates → Confirm signup** (em português, **Autenticação → Modelos de e-mail → Confirmar cadastro**).
3. No campo **Subject**, informe: `Confirme seu e-mail | BarberCircuit`.
4. Abra `supabase/templates/confirm-signup.html` neste repositório e copie todo o conteúdo HTML para o campo de conteúdo do template.
5. Salve e faça um novo teste criando uma conta com um endereço de e-mail de teste ainda não cadastrado.

### Recuperação de senha

1. Acesse **Authentication → Email Templates → Reset Password**.
2. No campo **Subject**, informe: `Redefina sua senha | BarberCircuit`.
3. Copie todo o conteúdo de `supabase/templates/password-recovery.html` para o campo de conteúdo.
4. Salve e faça um novo teste solicitando um link de recuperação.

O remetente é configurado separadamente em **Authentication → Settings → SMTP Settings**. Estes templates não alteram remetente, SMTP, DNS, URL de site ou Redirect URLs.

## Compatibilidade e segurança

- Preserve exatamente `{{ .ConfirmationURL }}` nos dois links de cada template. O Supabase gera esse endereço com o token e o redirecionamento definidos pelo fluxo atual.
- Não substitua o link por uma URL fixa e não exponha tokens manualmente.
- O template de confirmação apenas apresenta o e-mail; ele não altera a lógica de criação de conta nem a validação de e-mail do Supabase.
- O template de recuperação não altera o fluxo de autenticação, a validação da sessão de recuperação ou a página `/reset-password`.
- Os HTMLs usam tabelas e estilos inline para compatibilidade com clientes de e-mail.
- O e-mail de confirmação informa que a pessoa pode ignorar a mensagem se não iniciou o cadastro.

## Desenvolvimento local

A configuração dos templates hospedados é feita no Dashboard do Supabase. Estes arquivos são mantidos no repositório como fonte versionada para revisão e cópia; não foram adicionados ao `supabase/config.toml` para evitar confundir a configuração local com a atualização do projeto remoto.
