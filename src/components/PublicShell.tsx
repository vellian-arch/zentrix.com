import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import { useMarketplace } from "../context/MarketplaceContext";
import { workspaceForRole } from "./ProtectedRoute";

export default function PublicShell({ children }: { children: React.ReactNode }) {
  const { data, logout, adminLogout } = useMarketplace();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentUser = data?.authenticated ? data.currentUser : null;
  const workspacePath = workspaceForRole(currentUser?.role);

  const navItems = [
    { label: "Opportunities", to: "/jobs" },
    { label: "Global talent", to: "/technology-talent/global" },
    { label: "Companies", to: "/companies" },
    { label: "Projects", to: "/repositories" },
    { label: "Hackathons", to: "/hackathons" },
    { label: "Insights", to: "/insights" },
  ];

  async function handleSignOut() {
    if (currentUser?.role === "ADMIN") {
      await adminLogout();
    } else {
      await logout();
    }
    setMobileOpen(false);
    navigate("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F7FF] text-[#1C2459]">
      <div className="zentrix-spectrum-bar h-[3px] w-full" aria-hidden="true" />
      <header className="sticky top-0 z-40 border-b border-[#DCE5F5] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-8 px-5 sm:px-8 lg:px-12">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight text-[#1C2459] whitespace-nowrap shrink-0"
          >
            <img src="/favicon.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0 object-contain" /><span>ZENTRIX</span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm font-medium text-[#59617F] md:flex"
          >
            {navItems.map((item) => {
              const active =
                location.pathname === item.to ||
                (item.to !== "/" && location.pathname.startsWith(item.to + "/"));
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#1C2459] ${
                    active
                      ? "text-[#1C2459] underline decoration-[#FF7138] decoration-2 underline-offset-8"
                      : ""
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {currentUser ? (
              <>
                <span className="hidden text-xs font-medium text-[#59617F] lg:inline">
                  {currentUser.firstName}{currentUser.lastName && currentUser.lastName.toLowerCase() !== "administrator" ? ` ${currentUser.lastName}` : ""}
                </span>
                <Link
                  to={workspacePath}
                  className="hidden rounded-lg bg-[#1C2459] px-4 py-2 text-sm font-semibold text-[#D8F04A] transition-colors hover:bg-[#121940] whitespace-nowrap shrink-0 sm:inline-flex"
                >
                  Open Workspace
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="hidden items-center gap-1.5 rounded-lg border border-[#DCE5F5] bg-white px-3 py-2 text-xs font-semibold text-[#1C2459] transition-colors hover:border-[#FF7138] whitespace-nowrap shrink-0 sm:inline-flex"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden rounded-lg border border-[#DCE5F5] bg-white px-4 py-2 text-sm font-semibold text-[#1C2459] transition-colors hover:border-[#6757C8] whitespace-nowrap shrink-0 sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="hidden rounded-lg bg-[#1C2459] px-4 py-2 text-sm font-semibold text-[#D8F04A] transition-colors hover:bg-[#121940] whitespace-nowrap shrink-0 sm:inline-flex"
                >
                  Create account
                </Link>
              </>
            )}

            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE5F5] text-[#1C2459] md:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-[#DCE5F5] bg-white px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-3 text-sm font-medium text-[#1C2459]">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="py-1.5"
                >
                  {item.label}
                </Link>
              ))}
              {currentUser ? (
                <>
                  <Link
                    to={workspacePath}
                    onClick={() => setMobileOpen(false)}
                    className="mt-2 inline-flex justify-center rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-[#D8F04A]"
                  >
                    Open Workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex justify-center rounded-lg border border-[#DCE5F5] px-4 py-2.5 text-sm font-semibold text-[#1C2459]"
                  >
                    Sign out ({currentUser.firstName})
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="mt-2 inline-flex justify-center rounded-lg border border-[#DCE5F5] px-4 py-2.5 text-sm font-semibold text-[#1C2459]"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex justify-center rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-[#D8F04A]"
                  >
                    Create account
                  </Link>
                </>
              )}
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-12 sm:px-8 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr] lg:px-12">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight text-[#1C2459]"
            >
              <img src="/favicon.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0 object-contain" /><span>ZENTRIX</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-6 text-[#59617F]">
              Technology work, thoughtfully connected through verified talent, transparent 40/60 milestones, and clear delivery review.
            </p>
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wider text-[#1C2459]">
              Marketplace
            </h3>
            <div className="mt-4 flex flex-col gap-3 text-sm text-[#59617F]">
              <Link to="/jobs" className="hover:text-[#1C2459]">
                Find opportunities
              </Link>
              <Link to="/companies" className="hover:text-[#1C2459]">
                Browse companies
              </Link>
              <Link to="/individual-client" className="hover:text-[#1C2459]">
                Client workspace
              </Link>
            </div>
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wider text-[#1C2459]">
              Community
            </h3>
            <div className="mt-4 flex flex-col gap-3 text-sm text-[#59617F]">
              <Link to="/repositories" className="hover:text-[#1C2459]">
                Developer projects
              </Link>
              <Link to="/hackathons" className="hover:text-[#1C2459]">
                Hackathons
              </Link>
              <Link to="/insights" className="hover:text-[#1C2459]">
                Insights & guides
              </Link>
              <Link to="/dashboard" className="hover:text-[#1C2459]">
                Freelancer hub
              </Link>
            </div>
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wider text-[#1C2459]">
              Global talent
            </h3>
            <div className="mt-4 flex flex-col gap-3 text-sm text-[#59617F]">
              <Link to="/technology-talent/global" className="hover:text-[#1C2459]">
                Global technology talent
              </Link>
              <Link to="/technology-talent/north-america" className="hover:text-[#1C2459]">
                North America
              </Link>
              <Link to="/technology-talent/europe" className="hover:text-[#1C2459]">
                Europe
              </Link>
              <Link to="/technology-talent/asia-pacific" className="hover:text-[#1C2459]">
                Asia-Pacific
              </Link>
              <Link to="/technology-talent/latin-america" className="hover:text-[#1C2459]">
                Latin America
              </Link>
              <Link to="/technology-talent/middle-east" className="hover:text-[#1C2459]">
                Middle East
              </Link>
              <Link to="/technology-talent/africa" className="hover:text-[#1C2459]">
                Africa
              </Link>
              <Link to="/technology-talent/kenya" className="hover:text-[#1C2459]">
                Kenya
              </Link>
            </div>
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wider text-[#1C2459]">
              Company
            </h3>
            <div className="mt-4 flex flex-col gap-3 text-sm text-[#59617F]">
              <Link to="/about" className="hover:text-[#1C2459]">
                About ZENTRIX
              </Link>
              <Link to="/privacy" className="hover:text-[#1C2459]">
                Privacy notice
              </Link>
              <Link to="/terms" className="hover:text-[#1C2459]">
                Terms of service
              </Link>
              <a
                href="mailto:fintechdevelopersolutions@gmail.com"
                className="hover:text-[#1C2459]"
              >
                Support: fintechdevelopersolutions@gmail.com
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-[#DCE5F5] px-5 py-4 text-xs text-[#59617F] sm:px-8 lg:px-12">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            <span>© 2026 ZENTRIX. All rights reserved.</span>
            {currentUser ? (
              <div className="flex items-center gap-4">
                <Link to={workspacePath} className="font-medium text-[#1C2459] hover:underline">
                  Open Workspace
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="font-medium text-[#59617F] hover:text-[#1C2459] hover:underline"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <Link to="/login" className="font-medium text-[#1C2459] hover:underline">
                  Sign in
                </Link>
                <Link to="/register" className="font-medium text-[#6757C8] hover:underline">
                  Create account
                </Link>
              </div>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
