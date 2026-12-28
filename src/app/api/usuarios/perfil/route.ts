import { NextRequest, NextResponse } from 'next/server';
import { ensureUserProfile } from '@/lib/firebase-admin';
import { AuthError, requireUser } from '@/lib/server-auth';

/**
 * Crea o completa el perfil del usuario autenticado.
 * Rol y suscripción los decide el servidor; del cuerpo solo se acepta `nombre`.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const nombre =
      typeof body?.nombre === 'string' ? body.nombre.trim().slice(0, 120) : '';

    await ensureUserProfile(user, nombre || undefined);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[Perfil] Error interno:', error);
    return NextResponse.json({ error: 'No se pudo guardar el perfil.' }, { status: 500 });
  }
}
