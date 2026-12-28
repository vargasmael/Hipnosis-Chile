import { NextRequest } from 'next/server';
import { getAdminAuth } from '@/lib/firebase-admin';

export class AuthError extends Error {
  readonly status = 401;
}

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

/**
 * Verifica el ID token de Firebase enviado en `Authorization: Bearer <token>`.
 * La identidad sale siempre del token, nunca del cuerpo de la petición.
 */
export async function requireUser(req: NextRequest): Promise<VerifiedUser> {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  if (!match) {
    throw new AuthError('Debes iniciar sesión para continuar.');
  }

  // Fuera del try: si faltan credenciales del servidor es un error 500, no un 401.
  const adminAuth = getAdminAuth();

  try {
    const token = await adminAuth.verifyIdToken(match[1]);
    return {
      uid: token.uid,
      email: token.email || '',
      emailVerified: token.email_verified === true,
      name: typeof token.name === 'string' ? token.name : null,
    };
  } catch (err) {
    console.warn('[Auth] ID token rechazado:', (err as { code?: string })?.code);
    throw new AuthError('Tu sesión no es válida o expiró. Vuelve a iniciar sesión.');
  }
}
