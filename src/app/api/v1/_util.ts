import { NextResponse } from 'next/server';
import { requireApiKey } from '@/lib/auth';

export async function withKey<T>(fn: (orgId: string) => Promise<T>) {
  const k = await requireApiKey();
  if (!k) return NextResponse.json({ error: 'Envie Authorization: Bearer nexo_...' }, { status: 401 });
  try {
    return NextResponse.json(await fn(k.orgId));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
