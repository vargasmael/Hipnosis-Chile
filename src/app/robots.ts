import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/og-image.png', '/suscripcion', '/terminos', '/privacidad'],
        disallow: ['/admin/', '/api/'],
      },
      {
        userAgent: ['WhatsApp', 'facebookexternalhit', 'TelegramBot', 'Twitterbot'],
        allow: ['/', '/og-image.png'],
      },
    ],
  };
}
