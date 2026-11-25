import { NextRequest, NextResponse } from 'next/server';
import { updateUserSubscriptionInFirestore } from '@/lib/firebase-admin';

const MP_API_BASE = 'https://api.mercadopago.com';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userId: string | undefined = body.userId;
    const subscriptionId: string | undefined = body.subscriptionId;

    if (!userId || !subscriptionId) {
      return NextResponse.json(
        { error: 'userId y subscriptionId son requeridos para cancelar la suscripción.' },
        { status: 400 }
      );
    }

    const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      return NextResponse.json(
        { error: 'MP_ACCESS_TOKEN no está configurado en el servidor.' },
        { status: 500 }
      );
    }

    const mpResponse = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(subscriptionId)}`, {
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
    console.error('[MP Cancel] Error interno:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno al cancelar la suscripción.' },
      { status: 500 }
    );
  }
}
