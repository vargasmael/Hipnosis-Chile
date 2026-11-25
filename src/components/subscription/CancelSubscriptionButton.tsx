'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/lib/firebase';
import { Loader2, XCircle, CheckCircle2 } from 'lucide-react';

interface CancelSubscriptionButtonProps {
  className?: string;
  onCancelled?: () => void;
}

export function CancelSubscriptionButton({
  className = 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-[#1e1716] hover:bg-[#2b1716] border border-[#a55850]/40 hover:border-red-500/60 text-xs font-medium text-[#d8aba1] hover:text-red-300 transition-all disabled:opacity-50',
  onCancelled,
}: CancelSubscriptionButtonProps) {
  const { user, refreshUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const subscriptionId = user?.subscriptionId || user?.id_suscripcion_mercadopago;
  const userId = auth.currentUser?.uid || user?.id;

  const handleCancel = async () => {
    if (!userId) return;
    if (!subscriptionId) {
      setErrorMsg('No se encontró un ID de suscripción de Mercado Pago vinculado.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/mercadopago/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          subscriptionId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'No se pudo cancelar la suscripción en Mercado Pago.');
        setLoading(false);
        return;
      }

      await refreshUser();
      setSuccessMsg('Suscripción cancelada. No se realizarán más cobros.');
      onCancelled?.();
    } catch (err: any) {
      console.error('Error cancelando suscripción:', err);
      setErrorMsg('Error de red al cancelar la suscripción.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1.5">
      <button
        type="button"
        onClick={handleCancel}
        disabled={loading}
        className={className}
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Cancelando en Mercado Pago...</span>
          </>
        ) : (
          <>
            <XCircle className="w-3.5 h-3.5" />
            <span>Cancelar suscripción con 1 clic</span>
          </>
        )}
      </button>
      {errorMsg && <span className="text-[11px] text-red-400">{errorMsg}</span>}
      {successMsg && (
        <span className="text-[11px] text-emerald-400 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" /> {successMsg}
        </span>
      )}
    </div>
  );
}
