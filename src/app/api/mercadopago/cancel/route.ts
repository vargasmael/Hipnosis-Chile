import { NextRequest, NextResponse } from 'next/server';
import { getUserSubscriptionId, updateUserSubscriptionInFirestore } from '@/lib/firebase-admin';
import { AuthError, requireUser } from '@/lib/server-auth';

const MP_API_BASE = 'https://api.mercadopago.com';

export async function POST(req: NextRequest) {
  try {
    const { uid: userId } = await requireUser(req);
    const subscriptionId = await getUserSubscriptionId(userId);

    if (!subscriptionId) {
      return NextResponse.json(
        { error: 'No se encontró una suscripción de Mercado Pago vinculada a tu cuenta.' },
        { status: 404 }
      );
    }

    const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      return NextResponse.json(
        { error: 'MP_ACCESS_TOKEN no está configurado en el servidor.' },
        { status: 500 }
      );
    }

    const preapprovalUrl = `${MP_API_BASE}/preapproval/${encodeURIComponent(subscriptionId)}`;

    // El ID pudo guardarse desde el cliente antes de cerrar las reglas: confirmar con
    // Mercado Pago que la suscripción es de este usuario antes de cancelarla.
    const currentResponse = await fetch(preapprovalUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const current = await currentResponse.json().catch(() => ({}));
    if (!currentResponse.ok) {
      console.error(`[MP Cancel] Error consultando preapproval/${subscriptionId}:`, current);
      return NextResponse.json(
        { error: 'No se pudo consultar la suscripción en Mercado Pago.' },
        { status: 502 }
      );
    }
    if (current.external_reference && current.external_reference !== userId) {
      console.error(`[MP Cancel] preapproval/${subscriptionId} no pertenece al usuario ${userId}`);
      return NextResponse.json(
        { error: 'Esta suscripción no pertenece a tu cuenta.' },
        { status: 403 }
      );
    }

    const mpResponse = await fetch(preapprovalUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'cancelled' }),
    });

    const mpData = await mpResponse.json().catch(() => ({}));

    if (!mpResponse.ok) {
      console.error(`[MP Cancel] Error cancelando preapproval/${subscriptionId}:`, mpData);
      return NextResponse.json(
        {
          error: mpData?.message || 'Error al cancelar la suscripción en Mercado Pago.',
          details: mpData,
        },
        { status: mpResponse.status || 502 }
      );
    }

    await updateUserSubscriptionInFirestore(userId, {
      subscriptionStatus: 'inactive',
      subscriptionId,
    });

    return NextResponse.json({
      success: true,
      subscriptionStatus: 'inactive',
      subscriptionId,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[MP Cancel] Error interno:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno al cancelar la suscripción.' },
      { status: 500 }
    );
  }
}
