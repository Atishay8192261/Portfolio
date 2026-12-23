// Enzo's pages (public/enzo) have an address of their own. Everything else is atie.dev.
const ENZO = 'enzo\\.atie\\.dev';
const onEnzo = [{ type: 'host', value: ENZO }];
const onAtie = [{ type: 'host', value: '(?:www\\.)?atie\\.dev' }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['mapbox-gl', 'react-map-gl'],
  async redirects() {
    return [
      // The launch page lives at enzo.atie.dev. Preview deployments keep serving it at /enzo.
      { source: '/enzo', has: onAtie, destination: 'https://enzo.atie.dev/', permanent: false },
      { source: '/enzo', has: onEnzo, destination: '/', permanent: false },
      // The rest of the site has one address.
      {
        source: '/:path(blog|v1|resume.pdf)/:rest*',
        has: onEnzo,
        destination: 'https://www.atie.dev/:path/:rest*',
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        // Built files with a hash in their name.
        source: '/enzo/app/assets/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  // The archived v1 site is a static export in public/v1; map its
  // directory URLs to their index.html files.
  async rewrites() {
    return {
      // Before the site's own pages, or "/" would be the portfolio.
      beforeFiles: [
        { source: '/', has: onEnzo, destination: '/enzo/index.html' },
        { source: '/:page(privacy|terms)', has: onEnzo, destination: '/enzo/:page.html' },
      ],
      afterFiles: [
        { source: '/v1', destination: '/v1/index.html' },
        { source: '/v1/:page(projects|architecture)', destination: '/v1/:page/index.html' },
        { source: '/v1/:page(projects|architecture)/', destination: '/v1/:page/index.html' },
        // Enzo's own pages (public/enzo): home, privacy policy and terms.
        { source: '/enzo', destination: '/enzo/index.html' },
        { source: '/enzo/:page(privacy|terms)', destination: '/enzo/:page.html' },
      ],
    };
  },
};

export default nextConfig;
