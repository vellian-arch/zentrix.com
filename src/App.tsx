import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MarketplaceProvider } from "./context/MarketplaceContext";
import HomePage from "./pages/HomePage";
import JobsPage from "./pages/JobsPage";
import JobDetailPage from "./pages/JobDetailPage";
import CompaniesPage from "./pages/CompaniesPage";
import RepositoriesPage from "./pages/RepositoriesPage";
import HackathonsPage from "./pages/HackathonsPage";
import { AboutPage, PrivacyPage, TermsPage } from "./pages/InfoPages";
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from "./pages/AuthPages";
import FreelancerWorkspace from "./pages/FreelancerWorkspace";
import CompanyWorkspace from "./pages/CompanyWorkspace";
import IndividualClientWorkspace from "./pages/IndividualClientWorkspace";
import AdminWorkspace from "./pages/AdminWorkspace";
import ProtectedRoute from "./components/ProtectedRoute";

export default function App() {
  return (
    <MarketplaceProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/jobs/:jobId" element={<JobDetailPage />} />
          <Route path="/companies" element={<CompaniesPage />} />
          <Route path="/repositories" element={<RepositoriesPage />} />
          <Route path="/hackathons" element={<HackathonsPage />} />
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
      </BrowserRouter>
    </MarketplaceProvider>
  );
}
