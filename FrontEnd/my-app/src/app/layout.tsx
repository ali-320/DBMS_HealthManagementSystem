import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Patient Management System",
  description: "Manage patients, live ECG/SpO2 device data, clinical records, and alerts",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
