'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/lib/firebase';
import { ArrowRight, CreditCard, Loader2 } from 'lucide-react';

interface SubscribeButtonProps {
  label?: string;
  className?: string;
  redirectIfUnauthenticated?: string;
  showIcon?: boolean;
}

export function SubscribeButton({
  label = 'Suscribirse ($9.990 CLP / mes)',
  className = 'inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-full bg-[#a55850] hover:bg-[#b8665d] text-white font-medium text-sm shadow-xl shadow-[#a55850]/25 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-60 border border-[#a55850]',
  redirectIfUnauthenticated = '/login?redirect=/suscripcion',
  showIcon = true,
}: SubscribeButtonProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubscribe = async () => {
    setErrorMsg(null);
    const currentUser = auth.currentUser;
    const uid = currentUser?.uid || user?.id;
    const email = currentUser?.email || user?.email;

    if (!uid || !email) {
      router.push(redirectIfUnauthenticated);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/mercadopago/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: uid,
          email,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.init_point) {
        setErrorMsg(data?.error || 'No se pudo iniciar el checkout con Mercado Pago.');
        setLoading(false);
        return;
      }

      window.location.href = data.init_point;
    } catch (err: any) {
      console.error('Error iniciando suscripción:', err);
      setErrorMsg('Error de conexión al iniciar el pago.');
      setLoading(false);
    }
  };

  return (
    <div className="w-full flex flex-col items-center">
      <button
        type="button"
        onClick={handleSubscribe}
        disabled={loading}
        className={className}
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Conectando con Mercado Pago...</span>
          </>
        ) : (
          <>
            {showIcon && <CreditCard className="w-4 h-4 shrink-0" />}
            <span>{label}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </>
        )}
      </button>
      {errorMsg && (
        <p className="mt-2 text-xs text-red-400 text-center">{errorMsg}</p>
      )}
    </div>
  );
}
