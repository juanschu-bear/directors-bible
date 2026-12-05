import type { MetadataRoute } from 'next'

/** What a phone needs to put the platform on its home screen: a name, a sign, and that it opens without the browser around it. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Director's OS",
    short_name: "Director's OS",
    description: 'From the idea to the finished film, in 1 place.',
    // The start page sends everyone on to their language, and to the login when nobody is signed in.
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0B1112',
    theme_color: '#0B1112',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
