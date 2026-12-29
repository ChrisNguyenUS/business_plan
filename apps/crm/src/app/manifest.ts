import type { MetadataRoute } from 'next'

// Lets phones install the CRM; iPhone gives push notifications only to an installed app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Manna CRM',
    short_name: 'Manna CRM',
    lang: 'vi',
    start_url: '/today',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#247A71',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
