# freellmapi no NEXO

O [freellmapi](https://github.com/tashfeenahmed/freellmapi) junta planos gratuitos de vários provedores de IA atrás de um endereço só. No NEXO ele atende o agente do Broadcast e o parecer do Agrotech quando não há `ANTHROPIC_API_KEY`. Com a chave do Claude, o Claude responde.

## Antes de usar com clientes
- O autor avisa que o projeto é para experimentação, não para produção, e pede para trocar por uma API paga antes de lançar. Planos gratuitos mudam ou somem sem aviso.
- Os termos dos provedores continuam valendo. Na revisão do próprio projeto (maio de 2026), Groq, Cerebras, Mistral e OpenRouter aparecem como prováveis de aceitar esse uso; NVIDIA é só para avaliação; Cohere deve ser evitado. Confira os termos antes de cadastrar cada chave.
- Provedor gratuito pode guardar o que recebe. O NEXO troca nome, empresa, consultor, município e conta por marcadores, tira as coordenadas da fazenda e apaga e-mail, telefone, CPF e CNPJ antes de enviar (`src/lib/ia/mascara.ts`). Cargo, cultura e os números da safra seguem. Nomes de terceiros digitados na conversa não são reconhecidos.

## Subir
Não roda na Vercel: precisa de um servidor sempre ligado e de disco. Qualquer hospedagem de Docker com volume serve.

1. Crie um serviço a partir deste repositório, com a pasta raiz `infra/freellmapi`.
2. Monte um volume em `/app/server/data`.
3. Defina as variáveis:
   - `ENCRYPTION_KEY`: `openssl rand -hex 32`. Guarde: sem ela as chaves salvas se perdem.
   - `FREEAPI_CONFIG_JSON`: `{"admin":{"email":"voce@exemplo.com","password":"senha-longa"}}`. Cria a conta do painel antes de o endereço ficar público.
   - `PORT=3001`, `TRUST_PROXY=1` e `ALLOWED_HOSTS` com o domínio do serviço.
4. Ative HTTPS e abra o domínio. Em **Keys**, cadastre as chaves dos provedores e copie a chave unificada (`freellmapi-…`).
5. Na Vercel, crie `FREELLMAPI_URL` (`https://seu-dominio`) e `FREELLMAPI_API_KEY`, e faça um novo deploy. `FREELLMAPI_MODELO` é opcional; o padrão `auto` deixa o roteador escolher.

O autor recomenda não expor o serviço à internet. Como a Vercel precisa alcançá-lo, use senha longa e troque a chave unificada se ela vazar.

## O que muda em relação à instalação padrão
`iniciar.mjs` impede que os provedores sem chave liguem sozinhos na primeira partida (Kilo, OVH, AI Horde e outros; o Kilo guarda as conversas para treino). A imagem fica travada por digest, em vez de `latest`. A lista de modelos continua se atualizando sozinha, por um arquivo assinado do autor.
