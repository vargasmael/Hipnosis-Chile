import { NextRequest, NextResponse } from 'next/server';
import { updateUserSubscriptionInFirestore } from '@/lib/firebase-admin';

const MP_API_BASE = 'https://api.mercadopago.com';

export async function POST(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const body = await req.json().catch(() => ({}));

    const type = searchParams.get('type') || body.type;
    const topic = searchParams.get('topic') || body.topic;
    const subscriptionId =
      searchParams.get('data.id') ||
      searchParams.get('id') ||
      body.data?.id ||
      body.id;

    console.log(
      `[MP Webhook] Notificación recibida: type=${type}, topic=${topic}, id=${subscriptionId}`
    );

    const isPreapprovalEvent =
      type === 'subscription_preapproval' ||
      topic === 'preapproval' ||
      type === 'preapproval';

    if (!isPreapprovalEvent || !subscriptionId) {
      return NextResponse.json({ received: true, ignored: true }, { status: 200 });
    }

    const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      console.error('[MP Webhook] MP_ACCESS_TOKEN no configurado.');
      return NextResponse.json(
        { error: 'MP_ACCESS_TOKEN no configurado en el servidor.' },
        { status: 500 }
      );
    }

    // Consultar el estado real de la suscripción en la API de Mercado Pago
    const mpResponse = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(String(subscriptionId))}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    });

    if (!mpResponse.ok) {
      const errBody = await mpResponse.text();
      console.error(`[MP Webhook] Error consultando preapproval/${subscriptionId}:`, errBody);
      return NextResponse.json(
        { error: 'No se pudo consultar la suscripción en Mercado Pago.' },
        { status: 502 }
      );
    }

    const preapproval = await mpResponse.json();
    const externalReference: string | undefined = preapproval.external_reference;
    const mpStatus: string | undefined = preapproval.status;

    console.log(
      `[MP Webhook] Preapproval ${subscriptionId}: status=${mpStatus}, external_reference=${externalReference}`
    );

    if (!externalReference) {
      return NextResponse.json(
        { received: true, warning: 'Sin external_reference en la suscripción.' },
        { status: 200 }
      );
    }

    if (mpStatus === 'authorized') {
      await updateUserSubscriptionInFirestore(externalReference, {
        subscriptionStatus: 'active',
        subscriptionId: String(subscriptionId),
      });
    } else if (mpStatus === 'cancelled' || mpStatus === 'paused') {
      await updateUserSubscriptionInFirestore(externalReference, {
        subscriptionStatus: 'inactive',
        subscriptionId: String(subscriptionId),
      });
    }

    return NextResponse.json({
      received: true,
      status: mpStatus,
      userId: externalReference,
    });
  } catch (error: any) {
    console.error('[MP Webhook] Error interno:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno procesando webhook.' },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'active',
    service: 'Re-Programa Mercado Pago Webhook',
  });
}
