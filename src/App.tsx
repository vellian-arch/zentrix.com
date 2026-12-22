import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MarketplaceProvider } from "./context/MarketplaceContext";
import ProtectedRoute from "./components/ProtectedRoute";

const HomePage = lazy(() => import("./pages/HomePage"));
const InsightsPage = lazy(() => import("./pages/InsightsPage").then((module) => ({ default: module.InsightsPage })));
const InsightArticlePage = lazy(() => import("./pages/InsightsPage"));
const TalentGuidePage = lazy(() => import("./pages/TalentGuidePage"));
const JobsPage = lazy(() => import("./pages/JobsPage"));
const JobDetailPage = lazy(() => import("./pages/JobDetailPage"));
const CompaniesPage = lazy(() => import("./pages/CompaniesPage"));
const RepositoriesPage = lazy(() => import("./pages/RepositoriesPage"));
const HackathonsPage = lazy(() => import("./pages/HackathonsPage"));
const AboutPage = lazy(() =>
  import("./pages/InfoPages").then((module) => ({ default: module.AboutPage }))
);
const PrivacyPage = lazy(() =>
  import("./pages/InfoPages").then((module) => ({ default: module.PrivacyPage }))
);
const TermsPage = lazy(() =>
  import("./pages/InfoPages").then((module) => ({ default: module.TermsPage }))
);
const LoginPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.LoginPage }))
);
const RegisterPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.ResetPasswordPage }))
);
const VerifyEmailPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.VerifyEmailPage }))
);
const FreelancerWorkspace = lazy(() => import("./pages/FreelancerWorkspace"));
const CompanyWorkspace = lazy(() => import("./pages/CompanyWorkspace"));
const IndividualClientWorkspace = lazy(() => import("./pages/IndividualClientWorkspace"));
const AdminWorkspace = lazy(() => import("./pages/AdminWorkspace"));
const NetworkHub = lazy(() => import("./pages/NetworkHub"));

export default function App() {
  return (
    <MarketplaceProvider>
      <BrowserRouter>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#F7F8FC] text-sm font-medium text-[#59617F]">
              Loading ZENTRIX...
            </div>
          }
        >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/jobs/:jobId" element={<JobDetailPage />} />
          <Route path="/companies" element={<CompaniesPage />} />
          <Route path="/repositories" element={<RepositoriesPage />} />
          <Route path="/hackathons" element={<HackathonsPage />} />
          <Route path="/insights" element={<InsightsPage />} />
          <Route path="/insights/:slug" element={<InsightArticlePage />} />
          <Route path="/technology-talent/:region" element={<TalentGuidePage />} />
          <Route path="/network" element={<ProtectedRoute allowedRoles={["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]}><NetworkHub /></ProtectedRoute>} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* Freelancer Workspace Routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/profile"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/portfolio"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/jobs"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/applications"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/projects"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/payouts"
            element={
              <ProtectedRoute allowedRoles={["FREELANCER"]}>
                <FreelancerWorkspace />
              </ProtectedRoute>
            }
          />

          {/* Company, Client & Admin Workspaces */}
          <Route
            path="/company"
            element={
              <ProtectedRoute allowedRoles={["COMPANY"]}>
                <CompanyWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/individual-client"
            element={
              <ProtectedRoute allowedRoles={["INDIVIDUAL_CLIENT"]}>
                <IndividualClientWorkspace />
              </ProtectedRoute>
            }
          />
          <Route path="/admin" element={<AdminWorkspace />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </MarketplaceProvider>
  );
}
