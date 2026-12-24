'use client';
import { useFormStatus } from 'react-dom';

/** Botão de formulário que mostra que a coleta está em andamento. */
export function Enviar({ children, durante, pri }: { children: React.ReactNode; durante: string; pri?: boolean }) {
  const { pending } = useFormStatus();
  return <button className={pri ? 'pri' : 'sm'} disabled={pending} aria-live="polite">{pending ? durante : children}</button>;
}
