import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/features/auth/AuthContext'
import { ThemeProvider } from '@/lib/theme/ThemeContext'
import { AuthPage } from '@/features/auth/AuthPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { SemesterProvider } from '@/features/semesters/SemesterContext'
import { PendingCountProvider } from '@/features/calendar/PendingCountContext'
import { CalendarPage } from '@/features/calendar/CalendarPage'
import { PendingPage } from '@/features/pending/PendingPage'
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage'
import { SubjectsPage } from '@/features/subjects/SubjectsPage'
import { TimetablePage } from '@/features/timetable/TimetablePage'
import { SettingsPage } from '@/features/notifications/SettingsPage'
import { AppShell } from '@/components/layout/AppShell'
import { NAV_ITEMS } from '@/components/layout/navigation'
import { OverviewPage } from '@/pages/OverviewPage'
import { ShellPlaceholderPage } from '@/pages/ShellPlaceholderPage'
import { isSupabaseConfigured } from '@/lib/supabase'

const futurePhaseRoutes = NAV_ITEMS.filter(
  (item) =>
    item.to !== '/' &&
    item.to !== '/pending' &&
    item.to !== '/analytics' &&
    item.to !== '/subjects' &&
    item.to !== '/timetable' &&
    item.to !== '/settings',
)

const previewPlaceholderRoutes = NAV_ITEMS.filter((item) => item.to !== '/')

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SemesterProvider>
          <PendingCountProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<AuthPage />} />

                {/* Layout preview route is available only before Supabase credentials are configured. */}
                {!isSupabaseConfigured && (
                  <Route path="/preview" element={<AppShell isPreview />}>
                    <Route index element={<OverviewPage />} />
                    {previewPlaceholderRoutes.map((item) => (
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
                  <Route index element={<CalendarPage />} />
                  <Route path="pending" element={<PendingPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="subjects" element={<SubjectsPage />} />
                  <Route path="timetable" element={<TimetablePage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  {futurePhaseRoutes.map((item) => (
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
          </PendingCountProvider>
        </SemesterProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
