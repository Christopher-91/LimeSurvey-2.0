import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export const Navbar = () => {
  const { user, isAuthenticated, isAdmin, isVoter, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <header className="ls-navbar" role="banner">
      <div
        style={{
          width: '100%',
          maxWidth: 'var(--ls-container-max)',
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
        }}
      >
        <Link
          to="/"
          className="ls-navbar-brand"
          aria-label="LimeSurvey Home"
          onClick={() => setMobileOpen(false)}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          >
            <defs>
              <linearGradient id="ls-brand-grad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1d4ed8" />
                <stop offset="55%" stopColor="#0f766e" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="24" height="24" rx="7" fill="#0f172a" />
            <path
              d="M9.5 14.5C9.5 11.4624 11.9624 9 15 9H18.5V12.5C18.5 15.5376 16.0376 18 13 18H9.5V14.5Z"
              stroke="url(#ls-brand-grad)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="14" r="2.2" fill="#ffffff" />
          </svg>
          <span
            style={{
              fontWeight: 700,
              fontSize: '18px',
              letterSpacing: '-0.035em',
              color: '#0f172a',
            }}
          >
            LimeSurvey
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav className="ls-navbar-actions" aria-label="Main Navigation" style={{ flexWrap: 'wrap' }}>
          <NavLink
            to="/"
            className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
            end
          >
            <span>Portal</span>
          </NavLink>

          {isAdmin && (
            <>
              <NavLink
                to="/admin/dashboard"
                className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
              >
                <span>Dashboard</span>
              </NavLink>
              <NavLink
                to="/admin/surveys"
                className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
              >
                <span>Surveys</span>
              </NavLink>
              <NavLink
                to="/admin/audit-logs"
                className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
              >
                <span>Audit Logs</span>
              </NavLink>
            </>
          )}

          {isVoter && (
            <NavLink
              to="/voter/dashboard"
              className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
            >
              <span>My Survey</span>
            </NavLink>
          )}

          {!isAuthenticated && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: '6px' }}>
              <Link
                to="/login?role=voter"
                className="ls-btn ls-btn-outline ls-btn-sm"
                style={{ borderRadius: '9999px', height: '34px', padding: '0 14px', fontSize: '13px' }}
              >
                Access Code
              </Link>
              <Link
                to="/login?role=admin"
                className="ls-btn ls-btn-primary ls-btn-sm"
                style={{ borderRadius: '9999px', height: '34px', padding: '0 14px', fontSize: '13px' }}
              >
                Sign In
              </Link>
            </div>
          )}

          {isAuthenticated && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginLeft: '8px', paddingLeft: '12px', borderLeft: '1px solid rgba(15, 23, 42, 0.08)' }}>
              {!isAdmin && (
                <span className="ls-badge ls-badge-info" style={{ fontSize: '10px' }}>
                  Voter
                </span>
              )}
              <span style={{ fontSize: '13px', fontWeight: 500, color: '#475569' }}>
                {user.fullName || user.username || user.voterId || user.email}
              </span>
              <button
                onClick={handleLogout}
                className="ls-btn ls-btn-outline ls-btn-sm"
                style={{ borderRadius: '9999px', height: '32px', padding: '0 12px', fontSize: '12px' }}
              >
                <i className="ri-logout-box-r-line" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
};
