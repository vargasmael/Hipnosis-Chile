import { getApps, initializeApp, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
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

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

// Mismos correos que isMasterAdmin() en firestore.rules
const MASTER_ADMIN_EMAILS = ['vargasmael@gmail.com', 'admin@re-programa.cl'];

/**
 * Crea el perfil si no existe y completa los campos que falten.
 * Nunca cambia el rol ni la suscripción que ya tenga un usuario, salvo los
 * administradores maestros con correo verificado, que quedan como admin activo.
 */
export async function ensureUserProfile(
  user: { uid: string; email: string; emailVerified: boolean; name: string | null },
  nombre?: string
) {
  const db = getAdminDb();
  const ref = db.collection('usuarios').doc(user.uid);
  const isMaster =
    user.emailVerified && MASTER_ADMIN_EMAILS.includes(user.email.toLowerCase().trim());

  await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data() || {};
    const now = new Date().toISOString();
    const defaults: Record<string, unknown> = {
      uid: user.uid,
      id: user.uid,
      email: user.email,
      nombre_completo: user.name || user.email.split('@')[0],
      rol: 'user',
      created_at: now,
    };
    // Si ya hay algún dato de suscripción (p. ej. del webhook), se respeta tal cual
    if (!data.subscriptionStatus && !data.estado_suscripcion && !data.estado) {
      defaults.estado_suscripcion = 'inactiva';
      defaults.subscriptionStatus = 'inactive';
    }

    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(defaults)) {
      if (data[key] === undefined) changes[key] = value;
    }
    if (nombre && data.nombre_completo !== nombre) changes.nombre_completo = nombre;
    if (isMaster) {
      const master = { rol: 'admin', estado_suscripcion: 'activa', subscriptionStatus: 'active' };
      for (const [key, value] of Object.entries(master)) {
        if (data[key] !== value) changes[key] = value;
      }
    }

    if (Object.keys(changes).length > 0) {
      tx.set(ref, { ...changes, updated_at: now }, { merge: true });
    }
  });
}

/**
 * ID de la suscripción de Mercado Pago guardada en el perfil del usuario.
 */
export async function getUserSubscriptionId(userId: string): Promise<string | null> {
  const data = (await getAdminDb().collection('usuarios').doc(userId).get()).data();
  return data?.subscriptionId || data?.id_suscripcion_mercadopago || null;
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
