import { QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./AuthContext";
import { FeedbackProvider } from "./FeedbackContext";
import { PermissionGate, RequireAuth } from "./guards";
import { queryClient } from "./trpc";
import { AdminShell } from "./admin/AdminShell";
import { OverviewPage } from "./admin/OverviewPage";
import { LeadsPage } from "./admin/LeadsPage";
import { PortfolioPage } from "./admin/PortfolioPage";
import { BlogPage } from "./admin/BlogPage";
import { TeamPage } from "./admin/TeamPage";
import { AnalyticsPage } from "./admin/AnalyticsPage";
import { AuditPage } from "./admin/AuditPage";
import { SettingsPage } from "./admin/SettingsPage";
import { ServicesPage } from "./admin/ServicesPage";
import { TestimonialsPage } from "./admin/TestimonialsPage";
import { CareersPage } from "./admin/CareersPage";
import { CaseStudiesPage } from "./admin/CaseStudiesPage";
import { LoginPage } from "./pages/LoginPage";
import { EnrollTwoFactorPage } from "./pages/EnrollTwoFactorPage";
import { VerifyTwoFactorPage } from "./pages/VerifyTwoFactorPage";
import { AcceptInvitePage } from "./pages/AcceptInvitePage";

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FeedbackProvider>
          <Routes>
            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin/2fa/enroll" element={<EnrollTwoFactorPage />} />
            <Route path="/admin/2fa/verify" element={<VerifyTwoFactorPage />} />
            <Route path="/admin/accept-invite" element={<AcceptInvitePage />} />
            <Route
              path="/admin"
              element={
                <RequireAuth>
                  <AdminShell />
                </RequireAuth>
              }
            >
              <Route index element={<PermissionGate permission="tasks.own"><OverviewPage /></PermissionGate>} />
              <Route path="leads" element={<PermissionGate permission="leads.read"><LeadsPage /></PermissionGate>} />
              <Route path="analytics" element={<PermissionGate permission="analytics.read"><AnalyticsPage /></PermissionGate>} />
              <Route path="services" element={<PermissionGate permission="portfolio.write"><ServicesPage /></PermissionGate>} />
              <Route path="portfolio" element={<PermissionGate permission="portfolio.write"><PortfolioPage /></PermissionGate>} />
              <Route path="testimonials" element={<PermissionGate permission="portfolio.write"><TestimonialsPage /></PermissionGate>} />
              <Route path="blog" element={<PermissionGate permission="blog.write"><BlogPage /></PermissionGate>} />
              <Route path="careers" element={<PermissionGate permission="portfolio.write"><CareersPage /></PermissionGate>} />
              <Route path="case-studies" element={<PermissionGate permission="portfolio.write"><CaseStudiesPage /></PermissionGate>} />
              <Route path="team" element={<PermissionGate permission="team.manage"><TeamPage /></PermissionGate>} />
              <Route path="audit" element={<PermissionGate permission="audit.read"><AuditPage /></PermissionGate>} />
              <Route path="settings" element={<PermissionGate permission="settings.manage"><SettingsPage /></PermissionGate>} />
            </Route>
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </FeedbackProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
