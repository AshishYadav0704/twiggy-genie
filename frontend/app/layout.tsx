import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — Smart Food Ordering Assistant",
  description: "Botanical AI dining concierge powered by MCP and FastAPI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        style={
          {
            "--font-space-grotesk": "'Space Grotesk', sans-serif",
            "--font-plus-jakarta": "'Plus Jakarta Sans', sans-serif",
          } as React.CSSProperties
        }
        className="antialiased"
      >
        {children}
      </body>
    </html>
  );
}
