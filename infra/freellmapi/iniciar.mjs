/**
 * Partida do freellmapi para o NEXO.
 * Numa instalação nova, o freellmapi liga sozinho os provedores que não pedem chave (Kilo, OVH, AI Horde...).
 * Alguns guardam o que recebem para treinar modelos. Aqui essa etapa é desligada antes do servidor subir:
 * só respondem os provedores cuja chave você cadastrar. Quem já escolheu no painel não é afetado.
 */
const raiz = process.env.FREELLMAPI_RAIZ ?? '/app';
for (const v of ['ENCRYPTION_KEY', 'FREEAPI_CONFIG_JSON']) if (!process.env[v]) { console.error(`[nexo] defina ${v} antes de subir`); process.exit(1); }

const { initDb, getDb } = await import(`${raiz}/server/dist/db/index.js`);
initDb(process.env.FREEAPI_DB_PATH || undefined);
const r = getDb().prepare("UPDATE settings SET value = 'skip' WHERE key = 'keyless_defaults' AND value = 'pending'").run();
if (r.changes) console.log('[nexo] provedores sem chave não serão ligados automaticamente');
getDb().close();

const { spawn } = await import('node:child_process');
const srv = spawn(process.execPath, [`${raiz}/server/dist/index.js`], { stdio: 'inherit' });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => srv.kill(s));
srv.on('exit', (code) => process.exit(code ?? 1));
