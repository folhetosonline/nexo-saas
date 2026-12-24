'use client';
import { useEffect, useState } from 'react';
import './cookiebar.css';

/** Cookie com a escolha do usuário (essencial). "aceito" libera cookies não essenciais; "rejeitado" bloqueia. */
export const CONSENT_COOKIE = 'nexo_cookies';

export function cookiesNaoEssenciaisPermitidos() {
  return typeof document !== 'undefined' && document.cookie.split('; ').includes(`${CONSENT_COOKIE}=aceito`);
}

function lerEscolha() {
  const c = document.cookie.split('; ').find((x) => x.startsWith(`${CONSENT_COOKIE}=`));
  return c ? c.split('=')[1] : null;
}

export function CookieBar() {
  const [aberta, setAberta] = useState(false);

  useEffect(() => {
    const rever = new URLSearchParams(window.location.search).get('cookies') === 'rever';
    setAberta(rever || (!lerEscolha() && !window.location.pathname.startsWith('/e/'))); // o encarte público não grava cookies
  }, []);

  function escolher(v: 'aceito' | 'rejeitado') {
    const seguro = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CONSENT_COOKIE}=${v}; Max-Age=${365 * 24 * 3600}; Path=/; SameSite=Lax${seguro}`;
    if (v === 'rejeitado') {
      // Apaga qualquer cookie não essencial que já exista (mantém sessão, aviso e a própria escolha).
      const essenciais = ['nexo_session', 'nexo_flash', CONSENT_COOKIE];
      for (const c of document.cookie.split('; ')) {
        const nome = c.split('=')[0];
        if (nome && !essenciais.includes(nome)) document.cookie = `${nome}=; Max-Age=0; Path=/`;
      }
    }
    window.dispatchEvent(new CustomEvent('nexo:cookies', { detail: v }));
    setAberta(false);
  }

  if (!aberta) return null;
  return (
    <div className="cookiebar" role="dialog" aria-live="polite" aria-label="Aviso de cookies">
      <p>
        Usamos cookies essenciais para manter você conectado. Com o seu aceite, também usamos cookies para medir o uso e melhorar o NEXO.
        Veja a <a href="/login/termos#cookies">Política de Privacidade</a>.
      </p>
      <div className="cb-btns">
        <button type="button" onClick={() => escolher('rejeitado')}>Rejeitar</button>
        <button type="button" className="cb-ok" onClick={() => escolher('aceito')}>Aceitar</button>
      </div>
    </div>
  );
}
