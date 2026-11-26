import { NextRequest, NextResponse } from 'next/server';
import {
  updateUserSubscriptionInFirestore,
  findUserIdByEmail,
} from '@/lib/firebase-admin';

const MP_API_BASE = 'https://api.mercadopago.com';

async function fetchMpJson(path: string, accessToken: string) {
  const res = await fetch(`${MP_API_BASE}${path}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`[MP Webhook] Error HTTP ${res.status} en ${path}:`, text);
    return null;
  }

  return res.json();
}

export async function POST(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const body = await req.json().catch(() => ({}));

    const type = String(searchParams.get('type') || body.type || '');
    const topic = String(searchParams.get('topic') || body.topic || '');
    const action = String(body.action || '');

    let dataId =
      searchParams.get('data.id') ||
      searchParams.get('id') ||
      body.data?.id ||
      body.id;

    // Algunos webhooks antiguos envían resource: "https://api.mercadopago.com/v1/payments/123"
    if (!dataId && typeof body.resource === 'string') {
      const parts = body.resource.split('/').filter(Boolean);
      dataId = parts[parts.length - 1];
    }

    console.log(
      `[MP Webhook] Recibido: type=${type}, topic=${topic}, action=${action}, id=${dataId}`
    );

    if (!dataId) {
      return NextResponse.json({ received: true, ignored: true, reason: 'Sin dataId' }, { status: 200 });
    }

    const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      console.error('[MP Webhook] MP_ACCESS_TOKEN no configurado.');
      return NextResponse.json(
        { error: 'MP_ACCESS_TOKEN no configurado en el servidor.' },
        { status: 500 }
      );
    }

    const idStr = String(dataId);

    // 1. Notificación de suscripción (subscription_preapproval / preapproval)
    if (
      type === 'subscription_preapproval' ||
      type === 'preapproval' ||
      topic === 'preapproval' ||
      action.startsWith('subscription_preapproval')
    ) {
      const preapproval = await fetchMpJson(`/preapproval/${encodeURIComponent(idStr)}`, accessToken);
      if (!preapproval) {
        return NextResponse.json(
          { error: 'No se pudo consultar preapproval en Mercado Pago.' },
          { status: 502 }
        );
      }

      const mpStatus: string = preapproval.status || '';
      let userId: string | null = preapproval.external_reference || null;

      if (!userId && preapproval.payer_email) {
        userId = await findUserIdByEmail(preapproval.payer_email);
      }

      console.log(
        `[MP Webhook] Preapproval ${idStr}: status=${mpStatus}, userId=${userId}`
      );

      if (!userId) {
        return NextResponse.json(
          { received: true, warning: 'Sin external_reference ni email coincidente.' },
          { status: 200 }
        );
      }

      if (mpStatus === 'authorized') {
        await updateUserSubscriptionInFirestore(userId, {
          subscriptionStatus: 'active',
          subscriptionId: idStr,
        });
      } else if (mpStatus === 'cancelled' || mpStatus === 'paused') {
        await updateUserSubscriptionInFirestore(userId, {
          subscriptionStatus: 'inactive',
          subscriptionId: idStr,
        });
      }

      return NextResponse.json({ received: true, kind: 'preapproval', status: mpStatus, userId });
    }

    // 2. Notificación de cobro autorizado de suscripción (subscription_authorized_payment)
    if (
      type === 'subscription_authorized_payment' ||
      topic === 'authorized_payment' ||
      action.startsWith('subscription_authorized_payment')
    ) {
      const authPay = await fetchMpJson(`/authorized_payments/${encodeURIComponent(idStr)}`, accessToken);
      if (!authPay) {
        return NextResponse.json(
          { error: 'No se pudo consultar authorized_payment en Mercado Pago.' },
          { status: 502 }
        );
      }

      const preapprovalId: string | undefined = authPay.preapproval_id;
      const payStatus: string = authPay.payment?.status || authPay.status || '';
      let userId: string | null = authPay.external_reference || null;

      if (!userId && preapprovalId) {
        const preapproval = await fetchMpJson(`/preapproval/${encodeURIComponent(preapprovalId)}`, accessToken);
        userId = preapproval?.external_reference || null;
        if (!userId && preapproval?.payer_email) {
          userId = await findUserIdByEmail(preapproval.payer_email);
        }
      }

      console.log(
        `[MP Webhook] AuthorizedPayment ${idStr}: status=${payStatus}, preapprovalId=${preapprovalId}, userId=${userId}`
      );

      if (userId && (payStatus === 'approved' || payStatus === 'authorized')) {
        await updateUserSubscriptionInFirestore(userId, {
          subscriptionStatus: 'active',
          subscriptionId: String(preapprovalId || idStr),
        });
      }

      return NextResponse.json({ received: true, kind: 'authorized_payment', status: payStatus, userId });
    }

    // 3. Notificación de pago (payment)
    if (type === 'payment' || topic === 'payment' || action.startsWith('payment.')) {
      const payment = await fetchMpJson(`/v1/payments/${encodeURIComponent(idStr)}`, accessToken);
      if (!payment) {
        return NextResponse.json(
          { error: 'No se pudo consultar el pago en Mercado Pago.' },
          { status: 502 }
        );
      }

      const payStatus: string = payment.status || '';
      const preapprovalId: string | undefined =
        payment.metadata?.preapproval_id ||
        payment.point_of_interaction?.transaction_data?.subscription_id ||
        payment.preapproval_id ||
        undefined;

      let userId: string | null = payment.external_reference || null;

      if (!userId && preapprovalId) {
        const preapproval = await fetchMpJson(`/preapproval/${encodeURIComponent(preapprovalId)}`, accessToken);
        userId = preapproval?.external_reference || null;
      }

      if (!userId && payment.payer?.email) {
        userId = await findUserIdByEmail(payment.payer.email);
      }

      console.log(
        `[MP Webhook] Payment ${idStr}: status=${payStatus}, preapprovalId=${preapprovalId}, userId=${userId}`
      );

      if (!userId) {
        return NextResponse.json(
          { received: true, kind: 'payment', warning: 'No se pudo identificar al usuario (sin external_reference).' },
          { status: 200 }
        );
      }

      if (payStatus === 'approved') {
        await updateUserSubscriptionInFirestore(userId, {
          subscriptionStatus: 'active',
          subscriptionId: String(preapprovalId || idStr),
        });
      } else if (
        payStatus === 'cancelled' ||
        payStatus === 'refunded' ||
        payStatus === 'charged_back'
      ) {
        await updateUserSubscriptionInFirestore(userId, {
          subscriptionStatus: 'inactive',
          subscriptionId: String(preapprovalId || idStr),
        });
      }

      return NextResponse.json({ received: true, kind: 'payment', status: payStatus, userId });
    }

    return NextResponse.json({ received: true, ignored: true, type, topic }, { status: 200 });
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
