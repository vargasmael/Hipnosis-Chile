import { getApps, initializeApp, cert, App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function getAdminApp(): App {
  const existingApps = getApps();
  if (existingApps.length > 0) {
    return existingApps[0];
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (serviceAccountJson) {
    try {
      const parsed = JSON.parse(serviceAccountJson);
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || projectId,
      });
    } catch (err) {
      console.error('[Firebase Admin] Error parseando FIREBASE_SERVICE_ACCOUNT_KEY:', err);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (projectId && clientEmail && privateKey) {
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    });
  }

  throw new Error(
    'Faltan credenciales de Firebase Admin (FIREBASE_SERVICE_ACCOUNT_KEY o FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY).'
  );
}

export function getAdminDb() {
  const app = getAdminApp();
  return getFirestore(app);
}

export async function updateUserSubscriptionInFirestore(
  userId: string,
  params: {
    subscriptionStatus: 'active' | 'inactive';
    subscriptionId?: string | null;
  }
) {
  const db = getAdminDb();
  const isActive = params.subscriptionStatus === 'active';

  const payload: Record<string, unknown> = {
    subscriptionStatus: params.subscriptionStatus,
    estado_suscripcion: isActive ? 'activa' : 'inactiva',
    updated_at: new Date().toISOString(),
  };

  if (params.subscriptionId !== undefined) {
    payload.subscriptionId = params.subscriptionId;
    payload.id_suscripcion_mercadopago = params.subscriptionId;
  }

  // Colección principal de la plataforma ('usuarios') con merge: true para no fallar si el doc no existe
  await db.collection('usuarios').doc(userId).set(payload, { merge: true });
}

export async function findUserIdByEmail(email: string): Promise<string | null> {
  if (!email) return null;
  const db = getAdminDb();
  const snap = await db
    .collection('usuarios')
    .where('email', '==', email.trim())
    .limit(1)
    .get();

  if (!snap.empty) {
    return snap.docs[0].id;
  }
  return null;
}
