# NEXO · Sales Intelligence Agro

SaaS multi-empresa que junta o **Módulo 1 (Consórcio em Ondas)**, o **Módulo 2 (score Agro-Sense)** e a operação comercial do NEXO Revenue: contatos e contas, pipeline, social listening, cadências, integrações, webhooks e API REST.

## Hub de módulos
Depois do login, `/hub` pergunta qual módulo abrir: **NEXO Agro**, **NEXO Retail e Indústria** ou **NEXO HCP**. O seletor no canto superior esquerdo troca de módulo em qualquer tela (cookie `nexo_modulo`). Cada módulo é uma entrada em `src/lib/modulos.ts` (nome, cor, categorias de conta e menu).

A base é **uma só** para todos os módulos: `/contatos` lista pessoas e empresas com filtros por categoria, setor, empresa, cargo, nível, UF e dados de contato, e exporta em CSV. `/contatos/importar` recebe planilhas em CSV (Google Planilhas, HubSpot, exportação de conexões do LinkedIn): o setor define a categoria, reimportar atualiza sem duplicar e ninguém entra com opt-in marcado.

### Seletor de cliente
Acima do seletor de módulo, troca a marca do menu para a do cliente atendido (cookie `nexo_cliente`). A base e as conexões não mudam. Cliente novo: uma entrada em `src/lib/clientes.ts` e o logotipo em `public/clientes/`.

### NEXO CDP e Audiências e NEXO Encarte Vivo (B2C)

O hub separa B2B (Agro, Varejo e Indústria, Saúde) de B2C (CDP e Audiências, Encarte Vivo). O consumidor é um contato da base única, sob uma conta `consumidor` por organização, com o perfil em `contact_profiles` (idade, classe, gosta, quer, para quando, engajamento e consentimento).

- `/audiencias`: celular (ou e-mail) identifica a pessoa, então ela não duplica. Segmentos salvos guardam o filtro, não a lista, e abrem no Broadcast com `?seg=`. Canal só liga com a origem da autorização.
- `/encartes`: lista de ofertas colada vira encarte; a página pública é `/e/<slug>` (vídeo interativo, realidade aumentada no navegador, cupom e rota). A RA prende as ofertas em volta da pessoa pelo giro do celular; ela não reconhece o papel impresso. A posição do cliente é usada só no aparelho e não chega ao servidor.
- Cupom: perto da loja vale hoje, longe vale até amanhã, sem localização vale até o fim do encarte. A baixa é feita no caixa, em `/encartes`.
- `/radar` (todos os módulos): Web (RSS), Redes (YouTube, Reddit, LinkedIn, Instagram) e Academia (Crossref), com variação contra o período anterior, revisão mensal dos pesos do score e teste de ganchos.

### NEXO HCP (Health Care Professionals)
Contas da categoria `saude` (setor "Saúde e farmacêutica") e a tela `/profissionais`, com a base por profissão, especialidade, estado e tipo de estabelecimento. A nomenclatura e as funções que padronizam o texto das planilhas estão em `src/lib/contatos/saude.ts`. Em `contacts`: `profissao`, `especialidades`, `conselho`, `registro` (número-UF), `uf` e `cidade`; em `accounts`: `cnes`, `tipo_estabelecimento` e `cidade`. Profissional sem local de atendimento informado fica na conta "Profissionais de saúde sem vínculo informado".

## Stack
Next.js 15 (App Router, server actions) · Postgres (Supabase ou qualquer Postgres) com Drizzle ORM · sessão JWT em cookie httpOnly · cron do Vercel (ou qualquer agendador chamando `/api/cron/*`).

## Subir em 10 minutos
1. Crie um projeto no Supabase e copie a connection string (modo *Transaction pooler*).
2. `cp .env.example .env.local` e preencha `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `ENCRYPTION_KEY` (`openssl rand -base64 32`), `APP_URL`.
3. `npm install && npm run db:migrate && npm run db:seed` (municípios-foco; `npx tsx scripts/seed.mts --demo` cria uma carteira de exemplo marcada como exemplo).
4. `npm run dev` e abra `/login`: o primeiro acesso cria o workspace e o administrador.
5. Deploy: importe o repositório no Vercel, cole as mesmas variáveis. O `vercel.json` agenda os jobs (listening a cada 3 h, dados públicos às 05:30 UTC, fila de webhooks a cada 10 min). O job de dados públicos leva ~4 s por município: no plano Hobby (60 s) reduza o lote em `refreshActiveMunicipalities`.

## Integrações
| Tipo | Fonte | Chave |
|---|---|---|
| Enriquecimento | Receita Federal via BrasilAPI (CNPJ, CNAE, município, sócios) | não |
| Agro-Sense | IBGE PAM/SIDRA, BCB SGS 21148/21136 e SICOR (Olinda), ComexStat, Open-Meteo ERA5 | não |
| Agro-Sense | DataJud/CNJ (RJ e execuções por comarca) | `DATAJUD_API_KEY` (chave pública do CNJ) |
| Agro-Sense | Sentinel-2 NDVI (Copernicus Statistical API) | `SENTINEL_CLIENT_ID/SECRET` |
| Mapa ao vivo | Sentinel-2 L2A pelo Copernicus: NDVI, NDRE e umidade a cada passagem, tiles e série por talhão via `/api/sat/*` | `SENTINEL_CLIENT_ID/SECRET` |
| Mapa | Satélite do Google como fundo (Map Tiles API) | `GOOGLE_MAPS_API_KEY` |
| Agrotech | NASA POWER, Open-Meteo, MODIS, IBGE PAM (sem chave) + Claude para o parecer ([docs/agrotech.md](docs/agrotech.md)) | `ANTHROPIC_API_KEY` |
| Listening | Portais agro por RSS | não |
| Listening | YouTube Data API v3 | `YOUTUBE_API_KEY` |
| Listening | Reddit Data API | `REDDIT_CLIENT_ID/SECRET` |
| Listening | LinkedIn Community Management (só a página da empresa) | token OAuth + URN na tela Integrações |
| Listening | Instagram Graph (conta profissional própria) | token na tela Integrações |
| Entrada | Meta Lead Ads, LinkedIn Lead Gen, qualquer formulário/CRM/n8n/Zapier | URL + segredo HMAC gerados na tela |
| Saída | Webhooks assinados (`X-Nexo-Signature`) com fila e retry exponencial | segredo por endpoint |
| API | `/api/v1` com chave Bearer; spec em `/api/v1/openapi.json` | gerada na tela |

**LinkedIn:** sem raspagem de perfis (proibida pelos termos). Entram comentários da página própria, leads dos Lead Gen Forms e contas cadastradas à mão pelo SDR com a origem registrada.

**LGPD:** toda conta guarda a origem do dado; opt-out bloqueia a cadência; WhatsApp só com opt-in; SCR do produtor só com autorização dele; tokens e chaves de conectores ficam cifrados (AES-256-GCM).

## Prospecção
`/prospeccao` tem agentes que procuram pessoas **na base do NEXO** (não há raspagem de LinkedIn). Cada agente guarda oferta, perfil (regra obrigatória elimina, preferência soma pontos), sinais de compra e uma sequência de toques. A nota é calculada por regras em `src/lib/prospeccao/motor.ts` e a tela mostra o motivo. Os sinais vêm do listening, pipeline, simulações, formulários e Broadcast.

O NEXO prepara a mensagem, alguém aprova e envia pelo próprio e-mail, LinkedIn, telefone ou WhatsApp (só com opt-in), e marca como enviada. Uma resposta registrada encerra a sequência; quem quer avançar vai para o pipeline e quem pede para sair perde os opt-ins. O cron `/api/cron/prospeccao` roda uma vez por dia. Com `ANTHROPIC_API_KEY`, o Claude sugere o perfil a partir do site, reescreve rascunhos e lê respostas (o Claude Opus 5.6 exige retenção de dados de 30 dias); sem ela valem as regras.

**Servidor MCP:** `POST /api/mcp` com `Authorization: Bearer nexo_...` (chave criada em Integrações). Ferramentas para consultar agentes e leads, criar agente pausado, editar rascunho e registrar resposta. Nenhuma aprova ou envia.

## Leitura comercial no Social Listening
Cada sinal mostra dor e intenção com o trecho citado, um rascunho de abordagem e, quando há oferta cadastrada no módulo, uma prioridade de 0 a 100: aderência à oferta (35), momento (25), decisão (20) e discussão (20). São regras de texto em `src/lib/engines/listening.ts`, calculadas na leitura: mudar uma oferta recalcula tudo. A prioridade ordena a fila de revisão e não é probabilidade de compra. Notícia e vídeo não recebem dor nem intenção, porque o texto é de quem publicou. As ofertas ficam em `connections.config` (conector `listening-ofertas`), sem migração.

## Eventos de webhook
`account.created`, `opportunity.created`, `opportunity.stage_changed`, `signal.created`, `signal.converted`, `score.updated`, `simulation.created`, `lead.replied`, `lead.hot`.
Assinatura: `sha256=HMAC_SHA256(segredo, "{X-Nexo-Timestamp}.{corpo}")`.

## Testes
`npm test` (motores de consórcio, score, ICP e sentimento) · `npm run lint` (TypeScript).

## Pendências conhecidas
- Índices regionais de inadimplência usam a série nacional do BCB até importarmos o SCR.data por UF.
- O endpoint `/cities` do ComexStat e o filtro do SICOR seguem a documentação pública; validar no primeiro deploy (meu ambiente de build não alcança esses hosts).
- Layout segue a estrutura do NEXO Revenue (módulos SYS/01–07, tema escuro); cores e fontes estão em `src/app/globals.css` para trocar pela identidade final.

## Deploy na Vercel
1. Importe o repositório em vercel.com/new (framework Next.js detectado).
2. Em Storage, adicione **Neon Postgres** (ou Supabase) ao projeto: a variável `DATABASE_URL` é criada sozinha.
3. Em Settings > Environment Variables, crie `SESSION_SECRET`, `CRON_SECRET` e `ENCRYPTION_KEY` (cada uma com `openssl rand -base64 32`) e `APP_URL` com a URL do projeto.
4. Faça o deploy. O script `vercel-build` (só em produção: a prévia de um branch não mexe no banco) aplica as migrações, cadastra os municípios-foco e gera o build.
5. Abra `/login`, crie o workspace e, se quiser dados de exemplo, rode `DATABASE_URL=... npm run db:seed -- --demo` localmente.
