import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

// Pages imports
import Login from './pages/Login';
import Register from './pages/Register';
import Upload from './pages/Upload';
import CustomerDashboard from './pages/CustomerDashboard';
import TrackOrder from './pages/TrackOrder';
import AdminDashboard from './pages/AdminDashboard';

// CSS imports
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

// Route guards
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="text-center py-5"><div className="spinner-border text-primary"></div></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="text-center py-5"><div className="spinner-border text-primary"></div></div>;
  if (!user || user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

function Navigation() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [darkMode, setDarkMode] = useState(localStorage.getItem('printeasy_theme') === 'dark');

  // Toggle Dark Theme
  useEffect(() => {
    const htmlEl = document.documentElement;
    if (darkMode) {
      htmlEl.setAttribute('data-bs-theme', 'dark');
      localStorage.setItem('printeasy_theme', 'dark');
    } else {
      htmlEl.setAttribute('data-bs-theme', 'light');
      localStorage.setItem('printeasy_theme', 'light');
    }
  }, [darkMode]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <nav className="navbar navbar-expand-lg border-bottom py-3 sticky-top glass-card rounded-0 mb-4 bg-opacity-75" style={{ backdropFilter: 'blur(10px)' }}>
      <div className="container">
        <Link className="navbar-brand d-flex align-items-center" to="/">
          <span className="fs-3 me-2">🖨️</span>
          <span className="brand-font fw-extrabold fs-4 text-primary bg-gradient bg-clip-text">PrintEasy</span>
        </Link>
        
        <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarContent">
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarContent">
          <ul className="navbar-nav me-auto mb-2 mb-lg-0 ms-lg-3">
            {user && user.role === 'customer' && (
              <>
                <li className="nav-item">
                  <Link className="nav-link fw-semibold px-3" to="/upload">
                    <i className="bi bi-file-earmark-plus me-1 text-primary"></i> New Job
                  </Link>
                </li>
                <li className="nav-item">
                  <Link className="nav-link fw-semibold px-3" to="/">
                    <i className="bi bi-clock-history me-1 text-secondary"></i> My History
                  </Link>
                </li>
              </>
            )}
            {user && user.role === 'admin' && (
              <li className="nav-item">
                <Link className="nav-link fw-semibold px-3 text-primary" to="/admin">
                  <i className="bi bi-speedometer2 me-1"></i> Admin Panel
                </Link>
              </li>
            )}
          </ul>

          <div className="d-flex align-items-center gap-3">
            {/* Theme Toggle Button */}
            <button 
              type="button" 
              className="btn btn-outline-secondary border-0 p-2 d-flex align-items-center justify-content-center"
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              <i className={`bi ${darkMode ? 'bi-sun-fill text-warning' : 'bi-moon-stars-fill text-primary'} fs-5`}></i>
            </button>

            {user ? (
              <div className="d-flex align-items-center gap-3">
                <span className="d-none d-md-inline small fw-semibold text-muted">
                  Hello, <strong className="text-dark">{user.name}</strong>
                </span>
                <button type="button" className="btn btn-outline-danger btn-sm px-3" onClick={handleLogout}>
                  <i className="bi bi-box-arrow-right me-1"></i> Logout
                </button>
              </div>
            ) : (
              <div className="d-flex align-items-center gap-2">
                <Link to="/login" className="btn btn-outline-primary btn-sm px-3">Sign In</Link>
                <Link to="/register" className="btn btn-premium btn-sm px-3">Register</Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

function MainRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route 
        path="/login" 
        element={user ? <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace /> : <Login />} 
      />
      <Route 
        path="/register" 
        element={user ? <Navigate to="/" replace /> : <Register />} 
      />
      
      {/* Customer Routes */}
      <Route 
        path="/" 
        element={
          <ProtectedRoute>
            {user?.role === 'admin' ? <Navigate to="/admin" replace /> : <CustomerDashboard />}
          </ProtectedRoute>
        } 
      />
      <Route 
        path="/upload" 
        element={
          <ProtectedRoute>
            <Upload />
          </ProtectedRoute>
        } 
      />
      <Route 
        path="/track/:id" 
        element={
          <ProtectedRoute>
            <TrackOrder />
          </ProtectedRoute>
        } 
      />

      {/* Admin Routes */}
      <Route 
        path="/admin" 
        element={
          <AdminRoute>
            <AdminDashboard />
          </AdminRoute>
        } 
      />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <Navigation />
        <MainRoutes />
      </AuthProvider>
    </Router>
  );
}
