import pages from './routes.json'
import { isPreviewDeployment } from '@/lib/site-config'
import { SiteEvents } from './SiteEvents'
import Studio from './Studio'
export const paths = Object.keys(pages)
export function meta(route: string) {
  const page = pages[route as keyof typeof pages]
  const url = 'https://vocalrangetest.tools' + route
  return {
    ...page,
    alternates: { canonical: url },
    robots: { index: !isPreviewDeployment() && route != '/practice/', follow: !isPreviewDeployment() },
    openGraph: { ...page, url, siteName: 'Vocal Range Test', type: 'website' as const },
  }
}
export default function StudioPage({ route }: { route: string }) {
  const page = meta(route)
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/studio.css" />
        <link rel="stylesheet" href="/instruments.css" />
        {route != '/practice/' && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                '@context': 'https://schema.org',
                '@type': route === '/pricing/' ? 'WebPage' : 'WebApplication',
                name: page.title,
                description: page.description,
                url: page.alternates.canonical,
              }),
            }}
          />
        )}
      </head>
      <body className="A">
        <div id="app">
          <Studio route={route} />
        </div>
        {!isPreviewDeployment() && <SiteEvents />}
      </body>
    </html>
  )
}
