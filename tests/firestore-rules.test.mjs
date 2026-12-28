// Ejecutar con: npm run test:rules (requiere Java 25+)
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
} from 'firebase/firestore';

const PROTECTED = {
  rol: 'admin',
  estado_suscripcion: 'activa',
  subscriptionStatus: 'active',
  id_suscripcion_mercadopago: 'mp_x',
  subscriptionId: 'mp_x',
  estado: 'activa',
};
const ANA = {
  uid: 'ana', id: 'ana', email: 'ana@test.cl', nombre_completo: 'Ana',
  rol: 'user', estado_suscripcion: 'inactiva', subscriptionStatus: 'inactive',
  id_suscripcion_mercadopago: 'mp_ana', subscriptionId: 'mp_ana', estado: 'inactiva',
};

let env;
const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@test.cl` }).firestore();
const perfil = (db, uid) => doc(db, 'usuarios', uid);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-reprograma-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(perfil(db, 'ana'), ANA);
    await setDoc(perfil(db, 'beto'), { email: 'beto@test.cl', rol: 'user' });
    await setDoc(perfil(db, 'jefa'), { email: 'jefa@test.cl', rol: 'admin' });
    await setDoc(perfil(db, 'sinrol'), { email: 'sinrol@test.cl' });
  });
});

test('lee su propio perfil, también si aún no existe', async () => {
  await assertSucceeds(getDoc(perfil(as('ana'), 'ana')));
  await assertSucceeds(getDoc(perfil(as('nuevo'), 'nuevo')));
});

test('no lee perfiles ajenos ni los lista', async () => {
  const db = as('ana');
  await assertFails(getDoc(perfil(db, 'beto')));
  await assertFails(getDocs(collection(db, 'usuarios')));
  await assertFails(getDocs(query(collection(db, 'usuarios'), where('email', '==', 'beto@test.cl'))));
  await assertFails(getDoc(perfil(as('sinrol'), 'ana')));
});

test('sin sesión no lee ni escribe perfiles', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(perfil(db, 'ana')));
  await assertFails(setDoc(perfil(db, 'x'), { nombre_completo: 'X' }));
});

for (const [campo, valor] of Object.entries(PROTECTED)) {
  test(`no crea el perfil con ${campo}`, async () => {
    const base = { email: 'nuevo@test.cl', nombre_completo: 'Nuevo' };
    await assertFails(setDoc(perfil(as('nuevo'), 'nuevo'), { ...base, [campo]: valor }));
  });
  test(`no modifica, agrega ni borra ${campo}`, async () => {
    await assertFails(updateDoc(perfil(as('ana'), 'ana'), { [campo]: valor }));
    await assertFails(setDoc(perfil(as('ana'), 'ana'), { [campo]: valor }, { merge: true }));
    await assertFails(updateDoc(perfil(as('ana'), 'ana'), { [campo]: deleteField() }));
    await assertFails(updateDoc(perfil(as('sinrol'), 'sinrol'), { [campo]: valor }));
  });
}

test('no crea el perfil ni con valores inofensivos en campos protegidos', async () => {
  await assertFails(setDoc(perfil(as('nuevo'), 'nuevo'), { email: 'nuevo@test.cl', rol: 'user' }));
});

test('no reemplaza el documento completo para quitar campos protegidos', async () => {
  await assertFails(setDoc(perfil(as('ana'), 'ana'), { email: 'ana@test.cl' }));
});

test('crea y edita sus datos no protegidos', async () => {
  await assertSucceeds(setDoc(perfil(as('nuevo'), 'nuevo'), { email: 'nuevo@test.cl', nombre_completo: 'N' }));
  await assertSucceeds(updateDoc(perfil(as('ana'), 'ana'), { nombre_completo: 'Ana María' }));
});

test('no usa el correo de otra persona', async () => {
  await assertFails(setDoc(perfil(as('nuevo'), 'nuevo'), { email: 'beto@test.cl' }));
  await assertFails(updateDoc(perfil(as('ana'), 'ana'), { email: 'beto@test.cl' }));
});

test('no escribe ni borra perfiles ajenos, ni borra el suyo', async () => {
  const db = as('ana');
  await assertFails(updateDoc(perfil(db, 'beto'), { nombre_completo: 'X' }));
  await assertFails(setDoc(perfil(db, 'otro'), { email: 'ana@test.cl' }));
  await assertFails(deleteDoc(perfil(db, 'beto')));
  await assertFails(deleteDoc(perfil(db, 'ana')));
});

test('un administrador lista y modifica todo', async () => {
  const porCorreo = env.authenticatedContext('m', { email: 'admin@re-programa.cl' }).firestore();
  for (const db of [as('jefa'), porCorreo]) {
    await assertSucceeds(getDocs(collection(db, 'usuarios')));
    await assertSucceeds(updateDoc(perfil(db, 'ana'), PROTECTED));
    await assertSucceeds(getDoc(perfil(db, 'beto')));
  }
});

test('catálogo y progreso siguen funcionando', async () => {
  const db = as('ana');
  await assertSucceeds(getDocs(collection(env.unauthenticatedContext().firestore(), 'sesiones')));
  await assertFails(setDoc(doc(db, 'sesiones', 's1'), { titulo: 'x' }));
  await assertSucceeds(
    setDoc(doc(db, 'progreso_favoritos', 'ana_s1'), { id_usuario: 'ana', es_favorito: true }, { merge: true })
  );
});
