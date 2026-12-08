{
const ids=['carta','ondas','prazoMeses','taxaAdm','fundoReserva','precoSaca','margemScHa','jurosComparado','anosComparado'];
const fmt={carta:v=>brl(v),ondas:v=>String(v),prazoMeses:v=>v+' meses',taxaAdm:v=>v+'%',fundoReserva:v=>v+'%',precoSaca:v=>'R$ '+v,margemScHa:v=>v+' sc/ha',jurosComparado:v=>v+'% a.a.',anosComparado:v=>v+' anos'};
function brl(v){return v>=1e6?'R$ '+(v/1e6).toLocaleString('pt-BR',{maximumFractionDigits:2})+' Mi':'R$ '+Math.round(v/1e3).toLocaleString('pt-BR')+' mil'}
function sim(p){const parc=p.carta*(1+p.taxaAdm/100+p.fundoReserva/100)/p.prazoMeses,anual=parc*12,oa=p.prazoMeses/12,i=p.jurosComparado/100,pmt=p.carta*i/(1-(1+i)**-p.anosComparado);
 const n=Math.ceil(oa)+p.ondas,c=[],f=[];for(let y=0;y<n;y++){let a=0,b=0;for(let w=0;w<p.ondas;w++){if(y>=w&&y<w+oa)a+=anual*Math.min(1,w+oa-y);if(y>=w&&y<w+p.anosComparado)b+=pmt}c.push(a);f.push(b)}
 const m6=a=>a.slice(0,6).reduce((s,x)=>s+x,0)/Math.min(6,a.length),vh=p.precoSaca*p.margemScHa;
 return{parc,anual,pico:Math.max(...c)/12,tc:p.carta*p.ondas*(1+p.taxaAdm/100),tf:pmt*p.anosComparado*p.ondas,c,f,hc:m6(c)/vh,hf:m6(f)/vh}}
const el=ids.map(i=>document.getElementById(i));
function run(){const p={};el.forEach(e=>p[e.id]=+e.value);const r=sim(p);
 el.forEach(e=>{const b=e.parentElement.querySelector('label b');if(b)b.textContent=fmt[e.id](+e.value)});
 const k=document.querySelectorAll('.kpi');const set=(i,b,s)=>{if(!k[i])return;k[i].querySelector('b').textContent=b;if(s!=null)k[i].querySelector('small').textContent=s};
 set(0,brl(r.parc),brl(r.anual)+'/ano');set(1,brl(r.pico));k[1]&&(k[1].querySelector('span').textContent='Pico com '+p.ondas+' ondas');set(2,brl(r.tc));set(3,brl(r.tf),'Price a '+p.jurosComparado+'% a.a.');
 const bars=document.querySelectorAll('.bar');const mx=Math.max(r.hc,r.hf);
 [[r.hc],[r.hf]].forEach(([v],j)=>{const b=bars[j];if(!b)return;b.querySelector('i').style.width=(v/mx*100)+'%';b.querySelector('b').textContent=(Math.round(v*10)/10).toLocaleString('pt-BR')+' ha'});
 if(bars[1])bars[1].querySelector('span').textContent='Financiamento '+p.jurosComparado+'%';
 const t=document.querySelector('.scroll table');if(t)t.innerHTML='<thead><tr><th>Ano</th>'+r.c.map((_,i)=>'<th class="n">'+(i+1)+'</th>').join('')+'</tr></thead><tbody><tr><td>Consórcio</td>'+r.c.map(v=>'<td class="n">'+brl(v)+'</td>').join('')+'</tr><tr><td>Financiamento</td>'+r.f.map(v=>'<td class="n">'+brl(v)+'</td>').join('')+'</tr></tbody>';
 const mu=document.querySelector('.bar')?.parentElement.querySelector('p.muted');if(mu)mu.textContent=Math.round((1-r.hc/r.hf)*100)+'% menos esforço. Receita NEXO: originação '+brl(p.carta*p.ondas*.03)+' + SaaS R$ 450/mês.'}
el.forEach(e=>e&&e.addEventListener('input',run));
document.querySelectorAll('button[type=button]').forEach(b=>b.addEventListener('click',()=>{const d={carta:1e6,ondas:3,prazoMeses:100,taxaAdm:16,fundoReserva:2,precoSaca:140,margemScHa:18,jurosComparado:12.5,anosComparado:8};el.forEach(e=>e.value=d[e.id]);run()}));
}
