import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
  outputFileTracingIncludes: {
    "/api/portal/planning-pdf": ["./lib/portal/fonts/CormorantGaramond-Medium.ttf", "./lib/portal/fonts/Outfit-Regular.ttf"],
    "/api/portal/products-pdf": [
      "./lib/portal/fonts/CormorantGaramond-Medium.ttf",
      "./lib/portal/fonts/Outfit-Regular.ttf",
      "./public/brand/mail/logo.png",
    ],
    "/api/wp/planning": ["./lib/portal/fonts/CormorantGaramond-Medium.ttf", "./lib/portal/fonts/Outfit-Regular.ttf"],
  },
  async rewrites() {
    return [
      {
        source: "/privado/api/:path*",
        destination: "/api/:path*",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/novias",
        destination: "/parejas",
        permanent: true,
      },
      {
        source: "/:locale(en|fr)/novias",
        destination: "/:locale/parejas",
        permanent: true,
      },
      {
        source: "/tienda/uniforme-60-200-9",
        destination: "/tienda/uniforme-60-220-9",
        permanent: true,
      },
      {
        source: "/:locale(en|fr)/tienda/uniforme-60-200-9",
        destination: "/:locale/tienda/uniforme-60-220-9",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
