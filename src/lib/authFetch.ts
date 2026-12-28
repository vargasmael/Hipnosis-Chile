import { auth } from '@/lib/firebase';

/**
 * POST a la API propia con el ID token de Firebase del usuario en sesión.
 */
export async function authPost(path: string, body: Record<string, unknown> = {}): Promise<Response> {
  const token = await auth.currentUser?.getIdToken();
  return fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

/**
 * Crea (o completa) en el servidor el perfil del usuario en sesión.
 */
export async function ensureProfile(nombre?: string): Promise<void> {
  const res = await authPost('/api/usuarios/perfil', nombre ? { nombre } : {});
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'No se pudo crear el perfil.');
  }
}
