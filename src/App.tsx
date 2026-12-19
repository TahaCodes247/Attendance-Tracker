import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/features/auth/AuthContext'
import { AuthPage } from '@/features/auth/AuthPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { NAV_ITEMS } from '@/components/layout/navigation'
import { OverviewPage } from '@/pages/OverviewPage'
import { ShellPlaceholderPage } from '@/pages/ShellPlaceholderPage'
import { isSupabaseConfigured } from '@/lib/supabase'

const placeholderRoutes = NAV_ITEMS.filter((item) => item.to !== '/')

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage />} />

          {/* Layout preview route is available only before Supabase credentials are configured. */}
          {!isSupabaseConfigured && (
            <Route path="/preview" element={<AppShell isPreview />}>
              <Route index element={<OverviewPage />} />
              {placeholderRoutes.map((item) => (
                <Route
                  key={item.to}
                  path={item.to.slice(1)}
                  element={<ShellPlaceholderPage item={item} />}
                />
              ))}
            </Route>
          )}

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            {placeholderRoutes.map((item) => (
              <Route
                key={item.to}
                path={item.to.slice(1)}
                element={<ShellPlaceholderPage item={item} />}
              />
            ))}
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
