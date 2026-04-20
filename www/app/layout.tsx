import { RootProvider } from 'fumadocs-ui/provider/next';
import './global.css';
import { GeistMono } from 'geist/font/mono';

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={GeistMono.className} suppressHydrationWarning>
      <body className="flex flex-col min-h-screen">
        <RootProvider
          theme={{
            defaultTheme: 'dark',
            forcedTheme: 'dark',
          }}
        >
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
