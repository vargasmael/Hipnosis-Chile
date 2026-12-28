import { NextRequest, NextResponse } from 'next/server';
import { createMonthlySubscription } from '@/lib/mercadopago/client';
import { AuthError, requireUser } from '@/lib/server-auth';

export async function POST(req: NextRequest) {
  try {
    const { uid: userId, email: userEmail } = await requireUser(req);
    const { backUrl } = await req.json().catch(() => ({}));

    if (!userEmail) {
      return NextResponse.json(
        { error: 'Tu cuenta no tiene un correo asociado para crear la suscripción.' },
        { status: 400 }
      );
    }

    const { initPoint, id } = await createMonthlySubscription({
      userId,
      userEmail,
      backUrl,
    });

    return NextResponse.json({ initPoint, subscriptionId: id });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error en API create-subscription:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno al generar suscripción' },
      { status: 500 }
    );
  }
}
