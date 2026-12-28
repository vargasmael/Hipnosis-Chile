import { MercadoPagoConfig, PreApproval } from 'mercadopago';

const accessToken = process.env.MP_ACCESS_TOKEN || process.env.MERCADO_PAGO_ACCESS_TOKEN || '';
const client = new MercadoPagoConfig({ accessToken });
const preApprovalClient = new PreApproval(client);

export interface CreateSubscriptionParams {
  userId: string;
  userEmail: string;
  backUrl?: string;
  planPrice?: number;
  planTitle?: string;
}

/**
 * Crea una suscripción mensual recurrente en Mercado Pago (PreApproval)
 */
export async function createMonthlySubscription({
  userId,
  userEmail,
  backUrl,
  planPrice = Number(process.env.MERCADO_PAGO_PLAN_PRICE) || 9990,
  planTitle = process.env.MERCADO_PAGO_PLAN_TITLE || 'Membresía Mensual Hipnosis Chile',
}: CreateSubscriptionParams): Promise<{ initPoint: string; id: string }> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://www.reprogramamente.com';
  const returnUrl = backUrl || `${appUrl}/suscripcion/exito`;

  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN no está configurado en el servidor.');
  }

  try {
    const response = await preApprovalClient.create({
      body: {
        reason: planTitle,
        payer_email: userEmail,
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: planPrice,
          currency_id: 'CLP',
        },
        back_url: returnUrl,
        external_reference: userId,
        status: 'pending',
      },
    });

    return {
      initPoint: response.init_point || '',
      id: response.id || '',
    };
  } catch (error: any) {
    console.error('Error creando suscripción en Mercado Pago:', error?.message || error);
    throw new Error('No se pudo crear la suscripción en Mercado Pago.');
  }
}
