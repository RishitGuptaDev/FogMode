import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FogMode",
  description: "Railway journey monitoring and connection-risk protection for winter travel."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
