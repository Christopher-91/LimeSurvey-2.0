import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { LimeSurveyLogo } from './LimeSurveyLogo.jsx';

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
          style={{ gap: '8px' }}
        >
          <LimeSurveyLogo
            size={28}
            style={{ flexShrink: 0, display: 'block', transform: 'translateY(-2px)' }}
          />
          <span
            style={{
              fontWeight: 700,
              fontSize: '18px',
              lineHeight: 1,
              letterSpacing: '-0.035em',
              color: '#0f172a',
              display: 'inline-block',
              transform: 'translateY(1px)',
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
                to="/admin/ballots"
                className={({ isActive }) => `ls-navbar-link ${isActive ? 'active' : ''}`}
              >
                <span>Ballots</span>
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
