# Pedidos da loja TramaNova

Este serviço recebe os pedidos do formulário "Peça um app" do site, guarda tudo num banco de dados do Cloudflare (D1), avisa no seu WhatsApp e mostra os pedidos num painel privado em `https://tramanova-pedidos.<sua-conta>.workers.dev/painel` (o endereço exato aparece no fim do `npx wrangler deploy`).

O seu número de WhatsApp e a chave do CallMeBot ficam guardados como segredos no Cloudflare. Eles nunca aparecem no site nem neste repositório.

## Arquivos

- `worker.js`: o serviço (recebe pedidos, painel e API do painel)
- `painel.html`: a tela do painel
- `schema.sql`: a tabela de pedidos
- `wrangler.toml`: a configuração do Cloudflare

## Como colocar no ar (uma vez só)

No Terminal do Mac, dentro da pasta `pedidos` do repositório:

1. Entre na sua conta do Cloudflare:
   `npx wrangler login`
2. Crie o banco de dados:
   `npx wrangler d1 create tramanova-pedidos`
   Copie o `database_id` que aparecer e cole no lugar de `COLE_AQUI_O_ID_DO_BANCO` em `wrangler.toml`.
3. Crie a tabela:
   `npx wrangler d1 execute tramanova-pedidos --remote --file schema.sql`
4. Ative o CallMeBot no seu WhatsApp seguindo https://www.callmebot.com/blog/free-api-whatsapp-messages/ e guarde a apikey que ele enviar.
5. Salve os segredos (o Terminal pede o valor de cada um):
   `npx wrangler secret put WHATSAPP_PHONE` (número completo com 55 e DDD, só números)
   `npx wrangler secret put CALLMEBOT_KEY`
6. Publique o serviço:
   `npx wrangler deploy`
   No fim ele mostra o endereço do serviço (termina em `workers.dev`). Esse endereço precisa estar em `ENDPOINT` no `index.html` do site.

## Proteger o painel com login

O painel só abre depois que o Cloudflare Access confirma que é você. Sem os passos abaixo, ele responde "Acesso restrito." para todo mundo, inclusive para você.

1. No painel do Cloudflare, abra **Zero Trust** (o plano gratuito basta). Na primeira vez ele pede um nome de equipe, por exemplo `tramanova`.
2. Vá em **Access > Applications > Add an application > Self-hosted**.
3. Domínio: o endereço `workers.dev` do serviço, caminho: `painel`.
4. Crie uma política **Allow** com **Emails** igual ao seu e-mail. O login é por um código enviado ao seu e-mail.
5. Depois de salvar, copie o **Application Audience (AUD) Tag** do aplicativo.
6. Em `wrangler.toml`, preencha:
   - `ACCESS_TEAM = "tramanova.cloudflareaccess.com"` (com o nome da sua equipe)
   - `ACCESS_AUD = "a tag que você copiou"`
7. Rode `npx wrangler deploy` de novo.

Pronto: abra o endereço do serviço com `/painel` no fim, entre com o código do e-mail e os pedidos aparecem lá.
