'use client';
import { useEffect, useRef, useState } from 'react';
import { direcaoDaCamera, voltaCurta, type Produto } from '@/lib/encarte/regras';
import { Arte, type Publico } from './vivo';

const PASSO = 30, CAMPO = 62; // graus entre ofertas e campo de visão horizontal aproximado da câmera do celular
type ComPermissao = { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * Realidade aumentada no navegador: as ofertas ficam presas em volta da pessoa e acompanham o giro do celular.
 * Não reconhece o papel impresso. Sem câmera ou sensor, arrastar com o dedo (ou as setas) gira do mesmo jeito.
 */
export function Camera({ c, fechar, tocar }: { c: Publico; fechar: () => void; tocar: (p: Produto) => void }) {
  const caixa = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), palco = useRef<HTMLDivElement>(null), vista = useRef({ yaw: 0, pitch: 0 }), alvo = useRef({ yaw: 0, pitch: 0 }), zero = useRef<{ yaw: number; pitch: number } | null>(null), arrasto = useRef({ yaw: 0, pitch: 0 }), dedo = useRef<{ x: number; y: number; id: number; andou: boolean } | null>(null);
  const [camera, setCamera] = useState<'pedindo' | 'ok' | 'sem'>('pedindo'), [sensor, setSensor] = useState(false), [pedir, setPedir] = useState(false), [foco, setFoco] = useState<Produto | null>(null);
  const itens = c.produtos.slice(0, 12);

  useEffect(() => {
    const d = caixa.current!; d.showModal();
    let fluxo: MediaStream | null = null, vivo = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!vivo) { s.getTracks().forEach((t) => t.stop()); return; }
        fluxo = s; if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => { /* o navegador toca no próximo toque */ }); } setCamera('ok');
      } catch { if (vivo) setCamera('sem'); }
    })();
    const D = window.DeviceOrientationEvent as unknown as ComPermissao | undefined;
    if (D?.requestPermission) setPedir(true); // iPhone só libera o sensor depois de um toque
    return () => { vivo = false; fluxo?.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => {
    const girou = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      const d = direcaoDaCamera(e.alpha, e.beta, e.gamma); zero.current ??= d; setSensor(true);
      alvo.current = { yaw: voltaCurta(d.yaw - zero.current.yaw), pitch: d.pitch - zero.current.pitch };
    };
    window.addEventListener('deviceorientation', girou);
    let q = 0;
    const quadro = () => {
      const p = palco.current;
      if (p) {
        const v = vista.current, ty = alvo.current.yaw + arrasto.current.yaw, tp = alvo.current.pitch + arrasto.current.pitch;
        v.yaw += voltaCurta(ty - v.yaw) * 0.2; v.pitch += (tp - v.pitch) * 0.2;
        const porGrau = p.clientWidth / CAMPO;
        for (const el of p.children as HTMLCollectionOf<HTMLElement>) {
          const dx = voltaCurta(Number(el.dataset.yaw) - v.yaw), visivel = Math.abs(dx) < CAMPO;
          el.style.visibility = visivel ? 'visible' : 'hidden';
          if (visivel) el.style.transform = `translate(-50%, -50%) translate(${dx * porGrau}px, ${(v.pitch + Number(el.dataset.alto)) * porGrau * 0.8}px) perspective(700px) rotateY(${-dx * 0.7}deg) scale(${1 - Math.min(0.25, Math.abs(dx) / 200)})`;
        }
      }
      q = requestAnimationFrame(quadro);
    };
    q = requestAnimationFrame(quadro);
    return () => { window.removeEventListener('deviceorientation', girou); cancelAnimationFrame(q); };
  }, []);

  const girar = (g: number) => { arrasto.current.yaw += g; };
  const liberar = async () => { setPedir(false); try { await (window.DeviceOrientationEvent as unknown as ComPermissao).requestPermission?.(); } catch { /* segue com o dedo */ } };
  const meio = Math.floor(itens.length / 2);
  return (
    <dialog ref={caixa} className="ev-camera" aria-label="Ofertas em realidade aumentada" onClose={fechar} data-fundo={camera === 'sem'} onKeyDown={(e) => { if (e.key === 'ArrowLeft') girar(-PASSO); if (e.key === 'ArrowRight') girar(PASSO); }}>
      <video ref={video} playsInline muted aria-hidden />
      <div ref={palco} className="ev-palco"
        onPointerDown={(e) => { dedo.current = { x: e.clientX, y: e.clientY, id: e.pointerId, andou: false }; }}
        onPointerMove={(e) => { const d = dedo.current, p = palco.current; if (!d || !p || d.id !== e.pointerId) return; const g = CAMPO / p.clientWidth; if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 6) d.andou = true; if (!d.andou) return; arrasto.current.yaw -= (e.clientX - d.x) * g; arrasto.current.pitch = Math.max(-40, Math.min(40, arrasto.current.pitch + (e.clientY - d.y) * g)); d.x = e.clientX; d.y = e.clientY; }}
        onPointerUp={() => { setTimeout(() => { dedo.current = null; }, 0); }} onPointerCancel={() => { dedo.current = null; }}>
        {itens.map((p, i) => <button key={p.id} data-yaw={(i - meio) * PASSO} data-alto={i % 2 ? 7 : -7} className="ev-placa" onClick={() => { if (dedo.current?.andou) return; setFoco(p); tocar(p); }}><Arte p={p} /><b>{p.nome}</b>{p.de && <s>{p.de}</s>}<strong>{p.preco}</strong></button>)}
      </div>
      <div className="ev-topo"><span>{camera === 'pedindo' ? 'Permita a câmera para ver as ofertas no ambiente' : camera === 'sem' ? 'Sem câmera: arraste para o lado para ver as ofertas' : sensor ? 'Gire o celular para ver as ofertas ao seu redor' : 'Arraste para o lado para ver as ofertas'}</span><button onClick={() => caixa.current?.close()}>Fechar</button></div>
      <div className="ev-baixo">{foco && <p role="status"><b>{foco.nome}</b> {foco.de && <s>{foco.de}</s>} <strong>{foco.preco}</strong></p>}
        <div>{pedir && <button className="ev-pri" onClick={liberar}>Seguir o giro do celular</button>}<button onClick={() => girar(-PASSO)} aria-label="Oferta à esquerda">Esquerda</button><button onClick={() => girar(PASSO)} aria-label="Oferta à direita">Direita</button></div></div>
    </dialog>
  );
}
