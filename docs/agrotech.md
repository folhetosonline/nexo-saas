# Agrotech · IA analítica do agricultor

Tela `/agrotech` (menu Crédito agro), cena 09 da apresentação e API `GET /api/v1/agrotech/{conta}`.

## Fontes (5 anos ou mais)

| Dado | Fonte | Histórico | Chave |
|---|---|---|---|
| Chuva, temperatura e radiação diárias | NASA POWER (`power.larc.nasa.gov`) | desde 1981 | não precisa |
| Reserva do clima, com ET0 FAO-56 | Open-Meteo ERA5 (`archive-api.open-meteo.com`) | desde 1940 | não precisa (uso comercial pede plano pago) |
| NDVI 250 m, a cada 16 dias | MODIS MOD13Q1 via ORNL DAAC (`modis.ornl.gov`) | desde 2000 | não precisa |
| NDVI 10 m sobre a fazenda, a cada 10 dias | Sentinel-2 L2A, Copernicus Statistical API | desde 2017 | gratuita: `SENTINEL_CLIENT_ID` e `SENTINEL_CLIENT_SECRET` |
| Produtividade oficial de soja e milho | IBGE PAM, SIDRA tabela 1612 | desde 1974 | não precisa |
| Parecer escrito | Claude (`claude-opus-5-5`) | — | `ANTHROPIC_API_KEY` |

INMET ficou de fora: a API de estações exige token pedido por e-mail e cobre só os municípios com estação. NASA POWER e ERA5 cobrem qualquer ponto.

## Como funciona

1. `service.ts` localiza a fazenda (geometria da conta, fazenda do mapa ou sede do município) e busca 6 anos em paralelo. Com chave do Copernicus usa Sentinel-2; sem ela, MODIS.
2. `engine.ts` (puro, testado em `tests/agrotech.test.ts`) monta por safra, de setembro a abril: chuva de out a mar, início das chuvas, maior veranico entre dez e fev, dias com 35 °C ou mais, ET0 e balanço hídrico, NDVI de pico e produtividade do IBGE. Ajusta sc/ha = a + b × NDVI de pico quando há 4 safras ou mais e r ≥ 0,4, e calcula o score Agrotech (0 a 100).
3. O dossiê fica salvo em `agrotech_dossiers` por 3 dias.
4. `analyst.ts` manda o dossiê ao Claude, que escreve o parecer em streaming usando só esses números. Sem a chave do Claude, usa o freellmapi se configurado (sem nome, município nem coordenadas). Sem nenhum dos dois, a rota devolve o parecer das regras do motor.

O botão "Ver com séries de exemplo" usa `sample.ts`: séries determinísticas com a forma do clima de MT, sempre marcadas como exemplo.
