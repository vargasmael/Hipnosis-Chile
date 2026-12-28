import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/server-auth';

const MP_API_BASE = 'https://api.mercadopago.com';

export async function POST(req: NextRequest) {
  try {
    const { uid: userId, email } = await requireUser(req);

    if (!email) {
      return NextResponse.json(
        { error: 'Tu cuenta no tiene un correo asociado para crear la suscripción.' },
        { status: 400 }
      );
    }

    const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      return NextResponse.json(
        { error: 'MP_ACCESS_TOKEN no está configurado en las variables de entorno del servidor.' },
        { status: 500 }
      );
    }

    const origin =
      req.headers.get('origin')?.replace(/\/$/, '') ||
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ||
      'https://www.reprogramamente.com';

    const mpResponse = await fetch(`${MP_API_BASE}/preapproval`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        reason: 'Suscripción Mensual - Re-Programa',
        external_reference: userId,
        payer_email: email,
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 9990,
          currency_id: 'CLP',
        },
        back_url: `${origin}/dashboard`,
      }),
    });

    const mpData = await mpResponse.json();

    if (!mpResponse.ok) {
      console.error('[MercadoPago Subscribe] Error de API:', mpData);
      return NextResponse.json(
        {
          error: mpData?.message || 'Error al crear la suscripción en Mercado Pago.',
          details: mpData,
        },
        { status: mpResponse.status || 502 }
      );
    }

    return NextResponse.json({
      init_point: mpData.init_point,
      initPoint: mpData.init_point,
      id: mpData.id,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[MercadoPago Subscribe] Error interno:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno al procesar la suscripción.' },
      { status: 500 }
    );
  }
}
