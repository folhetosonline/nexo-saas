import re, subprocess, json, os, html
OUT='/tmp/snap/out'; os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT,f))
def get(path):
    return subprocess.run(['curl','-s','-b','/tmp/cj','http://localhost:3000'+path],capture_output=True).stdout.decode()
def psql(q):
    return subprocess.run(['su','postgres','-c',f'psql -d nexo -Atc "{q}"'],capture_output=True).stdout.decode().split()
accs=psql('select id from accounts'); munis=psql('select ibge from municipal_index group by ibge')
pages={'index.html':'/visao','contatos.html':'/contatos','pipeline.html':'/pipeline','listening.html':'/listening','reunioes.html':'/reunioes','consorcio.html':'/consorcio','agro-sense.html':'/agro-sense','integracoes.html':'/integracoes','configuracoes.html':'/configuracoes'}
for a in accs: pages[f'conta-{a}.html']=f'/contatos/{a}'
for m in munis: pages[f'agro-sense-{m}.html']=f'/agro-sense?m={m}'
for d in (7,90): pages[f'visao-{d}.html']=f'/visao?d={d}'
css=None
def link(u):
    u=html.unescape(u)
    m=re.match(r'^/visao\?d=(7|90)$',u)
    if m: return f'visao-{m.group(1)}.html'
    if u.startswith('/visao'): return 'index.html'
    m=re.match(r'^/contatos/([0-9a-f-]{36})',u)
    if m: return f'conta-{m.group(1)}.html'
    m=re.match(r'^/agro-sense\?m=(\d+)',u)
    if m: return f'agro-sense-{m.group(1)}.html'
    if u.startswith('/api/v1/openapi.json'): return 'openapi.json'
    m=re.match(r'^/([a-z-]+)',u)
    if m and m.group(1) in ('contatos','pipeline','listening','reunioes','consorcio','agro-sense','integracoes','configuracoes'): return m.group(1)+'.html'
    return None
BANNER='<div id="pv" style="background:#E0B04E;color:#14231A;padding:8px 16px;font:600 13px Inter,sans-serif;text-align:center">Prévia navegável com dados de exemplo. Botões que gravam dados, coletas e integrações funcionam no app implantado.</div>'
TOAST='<script>{document.addEventListener("submit",e=>{e.preventDefault();let t=document.getElementById("toast");if(!t){t=document.createElement("div");t.id="toast";t.style.cssText="position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#ECE8DC;color:#14231A;padding:10px 16px;border-radius:10px;font:600 14px Inter,sans-serif;z-index:99;max-width:90vw";document.body.appendChild(t)}t.textContent="Na prévia nada é gravado. No app implantado esta ação salva no banco e dispara os webhooks.";clearTimeout(t._h);t._h=setTimeout(()=>t.remove(),3500)},true)}</script>'
SIM=open('/tmp/snap/sim.js').read()
for name,path in pages.items():
    h=get(path)
    if css is None:
        m=re.search(r'href="(/_next/static/css/[^"]+\.css)"',h); css=get(m.group(1)); open(f'{OUT}/style.css','w').write(css)
    h=re.sub(r'<script\b[^>]*>.*?</script>','',h,flags=re.S)
    h=re.sub(r'<link[^>]+(rel="(preload|modulepreload)"|as="script")[^>]*/?>','',h)
    h=re.sub(r'<link[^>]+href="/_next/static/css/[^"]+"[^>]*/?>','<link rel="stylesheet" href="style.css">',h)
    h=re.sub(r'href="(/[^"]*)"',lambda m:f'href="{link(m.group(1)) or "#"}"',h)
    h=re.sub(r'<title>[^<]*</title>','<title>NEXO · prévia</title>',h)
    h=h.replace('<body>','<body>'+BANNER,1)
    extra=TOAST+(('<script>'+SIM+'</script>') if name=='consorcio.html' else '')
    h=h.replace('</body>',extra+'</body>')
    open(f'{OUT}/{name}','w').write(h)
open(f'{OUT}/openapi.json','w').write(get('/api/v1/openapi.json'))
print(len(pages),'páginas')
