import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import appCss from "../styles.css?url";

const BASE = import.meta.env.BASE_URL;
const APP_NAME = "h2c_Creates · PH Weather & SMPC Risk Command";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      {
        name: "description",
        content:
          "Automatic weather for Semirara, Calaca, Makati, and General Trias. Free Open-Meteo, JMA, JTWC, and GDACS feeds.",
      },
      { name: "theme-color", content: "#071812" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: `${BASE}favicon.svg` },
      { rel: "stylesheet", href: appCss },
      // The PWA manifest is served by the Nitro server middleware, which the static Pages build omits.
      ...(import.meta.env.VITE_PAGES_BUILD === "1"
        ? []
        : [{ rel: "manifest", href: `${BASE}__grok/manifest.webmanifest` }]),
      { rel: "apple-touch-icon", href: `${BASE}__grok/icon-180.png` },
    ],
  }),
  component: () => (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="antialiased">
        <PreviewHostBridge />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});
