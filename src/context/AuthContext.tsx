'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { auth, db } from '@/lib/firebase';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { ensureProfile } from '@/lib/authFetch';
import { isMasterAdmin } from '@/lib/masterAdmin';
import { Usuario, EstadoSuscripcion, RolUsuario, isSubscriptionActive } from '@/types/database';

interface AuthContextType {
  user: Usuario | null;
  isLoading: boolean;
  signIn: (email: string, pass: string) => Promise<{ error?: string; estado_suscripcion?: EstadoSuscripcion }>;
  signUp: (email: string, pass: string, nombre: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function syncUserCookies(u: Usuario | null) {
  if (typeof document === 'undefined') return;
  if (u) {
    const effectiveRole = u.rol || 'user';
    const subStatus = isSubscriptionActive(u.estado_suscripcion) ? 'activa' : (u.estado_suscripcion || 'inactiva');
    document.cookie = `reprograma_auth=true; path=/; max-age=2592000; SameSite=Lax`;
    document.cookie = `reprograma_sub=${subStatus}; path=/; max-age=2592000; SameSite=Lax`;
    document.cookie = `reprograma_role=${effectiveRole}; path=/; max-age=2592000; SameSite=Lax`;
    document.cookie = `reprograma_email=${encodeURIComponent(u.email || '')}; path=/; max-age=2592000; SameSite=Lax`;
    document.cookie = `reprograma_user_id=${u.id}; path=/; max-age=2592000; SameSite=Lax`;
  } else {
    document.cookie = `reprograma_auth=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    document.cookie = `reprograma_sub=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    document.cookie = `reprograma_role=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    document.cookie = `reprograma_email=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    document.cookie = `reprograma_user_id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUserProfile = async (uid: string, email: string): Promise<Usuario> => {
    try {
      const userDocRef = doc(db, 'usuarios', uid);
      const docSnap = await getDoc(userDocRef);
      const isOwner = isMasterAdmin(email, auth.currentUser?.emailVerified);

      if (docSnap.exists()) {
        const data = docSnap.data();
        const rawSub = data.subscriptionStatus || data.estado_suscripcion || data.estado || 'inactiva';
        const normalizedSub: EstadoSuscripcion = isSubscriptionActive(rawSub) ? 'activa' : 'inactiva';

        const effectiveRole: RolUsuario = isOwner ? 'admin' : (data.rol || 'user');
        const effectiveSub: EstadoSuscripcion = isOwner ? 'activa' : normalizedSub;
        const effectiveSubId = data.subscriptionId || data.id_suscripcion_mercadopago || null;

        // Si es el dueño y en Firestore no figuraba como admin, persistirlo automáticamente
        if (isOwner && (data.rol !== 'admin' || data.estado_suscripcion !== 'activa' || data.subscriptionStatus !== 'active')) {
          try {
            await ensureProfile();
          } catch (err) {
            console.warn('No se pudo sincronizar el perfil de administrador:', err);
          }
        }

        const u: Usuario = {
          id: uid,
          email: data.email || email,
          nombre_completo: data.nombre_completo || email.split('@')[0],
          estado_suscripcion: effectiveSub,
          subscriptionStatus: effectiveSub === 'activa' ? 'active' : 'inactive',
          rol: effectiveRole,
          id_suscripcion_mercadopago: effectiveSubId,
          subscriptionId: effectiveSubId,
          created_at: data.created_at || new Date().toISOString(),
          updated_at: data.updated_at || new Date().toISOString(),
        };
        setUser(u);
        syncUserCookies(u);
        return u;
      } else {
        // Si el documento aún no existe, el servidor lo crea con el rol y la suscripción iniciales
        const newUserData: Usuario = {
          id: uid,
          email,
          nombre_completo: email.split('@')[0],
          estado_suscripcion: isOwner ? 'activa' : 'inactiva',
          subscriptionStatus: isOwner ? 'active' : 'inactive',
          rol: isOwner ? 'admin' : 'user',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        await ensureProfile();
        setUser(newUserData);
        syncUserCookies(newUserData);
        return newUserData;
      }
    } catch (err) {
      console.warn('Error al obtener perfil en Firestore:', err);
      const isOwner = isMasterAdmin(email, auth.currentUser?.emailVerified);
      const fallbackUser: Usuario = {
        id: uid,
        email,
        nombre_completo: email.split('@')[0],
        estado_suscripcion: isOwner ? 'activa' : 'inactiva',
        rol: isOwner ? 'admin' : 'user',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setUser(fallbackUser);
      syncUserCookies(fallbackUser);
      return fallbackUser;
    }
  };

  useEffect(() => {
    // Limpiar sesiones de demostración guardadas por versiones anteriores
    localStorage.removeItem('hipnosis_demo_user');

    try {
      const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
          await fetchUserProfile(firebaseUser.uid, firebaseUser.email || '');
        } else {
          setUser(null);
          syncUserCookies(null);
        }
        setIsLoading(false);
      });

      return () => unsubscribe();
    } catch {
      setIsLoading(false);
    }
  }, []);

  const signIn = async (email: string, pass: string): Promise<{ error?: string; estado_suscripcion?: EstadoSuscripcion }> => {
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, pass);
      const u = await fetchUserProfile(userCredential.user.uid, userCredential.user.email || email);
      return { estado_suscripcion: u.estado_suscripcion };
    } catch (err: any) {
      return { error: err?.message || 'Error al iniciar sesión con Firebase' };
    }
  };

  const signUp = async (email: string, pass: string, nombre: string): Promise<{ error?: string }> => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, pass);
      const uid = userCredential.user.uid;

      try {
        await updateProfile(userCredential.user, { displayName: nombre });
      } catch {
        // ignore profile displayName error
      }

      // El servidor crea el perfil con rol 'user' y suscripción inactiva
      await ensureProfile(nombre);

      const u: Usuario = {
        id: uid,
        email,
        nombre_completo: nombre,
        estado_suscripcion: 'inactiva',
        rol: 'user',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      setUser(u);
      syncUserCookies(u);
      return {};
    } catch (err: any) {
      return { error: err?.message || 'Error al procesar el registro con Firebase' };
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
    syncUserCookies(null);
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      if (auth.currentUser) {
        await fetchUserProfile(auth.currentUser.uid, auth.currentUser.email || '');
      }
    } catch (err) {
      console.warn('Error al refrescar usuario desde Firestore:', err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        signIn,
        signUp,
        signOut,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
}
