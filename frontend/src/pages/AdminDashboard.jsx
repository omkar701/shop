import React, { useState, useEffect } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
} from 'chart.js';
import api from '../services/api';

// Register ChartJS modules
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [printers, setPrinters] = useState([]);
  const [pricingRules, setPricingRules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Search/Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [colorFilter, setColorFilter] = useState('');

  // Pricing edit modal state
  const [editingRule, setEditingRule] = useState(null);
  const [editRate, setEditRate] = useState('');

  // Fetch admin dashboard details
  const fetchDashboardData = async () => {
    try {
      const statsRes = await api.get('/analytics/dashboard-stats');
      setStats(statsRes.data);

      const printersRes = await api.get('/printers');
      setPrinters(printersRes.data.printers);

      const pricingRes = await api.get('/pricing');
      setPricingRules(pricingRes.data.rules);
    } catch (err) {
      console.error(err);
      setError('Failed to retrieve statistics data.');
    }
  };

  // Fetch orders with current filters
  const fetchOrders = async () => {
    try {
      const res = await api.get('/analytics/orders', {
        params: {
          search: searchQuery,
          status: statusFilter,
          paymentStatus: paymentFilter,
          printColor: colorFilter
        }
      });
      setOrders(res.data.orders);
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch print agent logs
  const fetchLogs = async () => {
    try {
      const res = await api.get('/analytics/logs');
      setLogs(res.data.logs);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchDashboardData(), fetchOrders(), fetchLogs()]).then(() => {
      setLoading(false);
    });
  }, []);

  // Poll dashboard, logs, and orders every 5 seconds for live tracking
  useEffect(() => {
    const interval = setInterval(() => {
      fetchDashboardData();
      fetchOrders();
      fetchLogs();
    }, 5000);
    return () => clearInterval(interval);
  }, [searchQuery, statusFilter, paymentFilter, colorFilter]);

  // Apply filters on query change
  useEffect(() => {
    fetchOrders();
  }, [searchQuery, statusFilter, paymentFilter, colorFilter]);

  // Handle printer status change
  const handleUpdatePrinterStatus = async (id, currentStatus) => {
    const nextStatus = currentStatus === 'Online' ? 'Offline' : 'Online';
    try {
      await api.runCommand ? null : api.put(`/printers/${id}`, { status: nextStatus });
      fetchDashboardData();
    } catch (err) {
      console.error(err);
    }
  };

  // Edit pricing rule handler
  const handleSavePriceRule = async () => {
    if (!editingRule || isNaN(editRate) || editRate < 0) return;
    try {
      await api.put(`/pricing/${editingRule.id}`, { rate_per_page: parseFloat(editRate) });
      setEditingRule(null);
      fetchDashboardData();
    } catch (err) {
      console.error(err);
      setError('Failed to update pricing rule.');
    }
  };

  // Update order status manually
  const handleUpdateOrderStatus = async (orderId, nextStatus) => {
    try {
      await api.post(`/analytics/orders/${orderId}/status`, { status: nextStatus });
      fetchOrders();
      fetchLogs();
    } catch (err) {
      console.error(err);
    }
  };

  // Formatting helpers
  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  // Charts Config
  const getRevenueChartData = () => {
    if (!stats || !stats.dailyRevenue) return { labels: [], datasets: [] };
    const dates = stats.dailyRevenue.map(d => d.date);
    const revenues = stats.dailyRevenue.map(d => d.revenue);

    return {
      labels: dates,
      datasets: [
        {
          label: 'Revenue (₹)',
          data: revenues,
          backgroundColor: '#6366f1',
          borderRadius: 6,
        }
      ]
    };
  };

  const getPrinterChartData = () => {
    if (!stats || !stats.printerShares) return { labels: [], datasets: [] };
    const names = stats.printerShares.map(p => p.printer_name);
    const counts = stats.printerShares.map(p => p.count);

    return {
      labels: names,
      datasets: [
        {
          data: counts,
          backgroundColor: ['#4f46e5', '#10b981', '#f59e0b'],
          borderWidth: 0,
        }
      ]
    };
  };

  if (loading || !stats) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status"></div>
        <p className="mt-3 text-muted">Analyzing dashboard metrics...</p>
      </div>
    );
  }

  return (
    <div className="container py-4 animate-fade-in-up">
      {/* Page Header */}
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h2 className="mb-0">Admin Dashboard</h2>
          <p className="text-muted mb-0">Manage Xerox queue, pricing, and printer operations</p>
        </div>
        <span className="badge bg-primary px-3 py-2 fs-7">
          <i className="bi bi-cpu me-1"></i> Windows Print Server Online
        </span>
      </div>

      {error && (
        <div className="alert custom-alert mb-4" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          {error}
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="dashboard-grid mb-4">
        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
          <div className="d-flex align-items-center">
            <div className="bg-primary-subtle text-primary rounded-circle p-3 me-3">
              <i className="bi bi-currency-rupee fs-4"></i>
            </div>
            <div>
              <small className="text-muted d-block">Total Revenue</small>
              <h3 className="mb-0 fw-bold text-dark">₹{stats.kpis.revenue}</h3>
            </div>
          </div>
        </div>

        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
          <div className="d-flex align-items-center">
            <div className="bg-success-subtle text-success rounded-circle p-3 me-3">
              <i className="bi bi-card-checklist fs-4"></i>
            </div>
            <div>
              <small className="text-muted d-block">Paid Print Jobs</small>
              <h3 className="mb-0 fw-bold text-dark">{stats.kpis.ordersCount}</h3>
            </div>
          </div>
        </div>

        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
          <div className="d-flex align-items-center">
            <div className="bg-warning-subtle text-warning rounded-circle p-3 me-3">
              <i className="bi bi-printer fs-4"></i>
            </div>
            <div>
              <small className="text-muted d-block">Pending in Queue</small>
              <h3 className="mb-0 fw-bold text-dark">{stats.kpis.pendingCount}</h3>
            </div>
          </div>
        </div>

        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
          <div className="d-flex align-items-center">
            <div className="bg-info-subtle text-info rounded-circle p-3 me-3">
              <i className="bi bi-wifi fs-4"></i>
            </div>
            <div>
              <small className="text-muted d-block">Online Printers</small>
              <h3 className="mb-0 fw-bold text-dark">{stats.kpis.activePrintersCount}</h3>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <ul className="nav nav-pills mb-4 border-bottom pb-2">
        <li className="nav-item">
          <button 
            type="button" 
            className={`nav-link fw-semibold px-4 ${activeTab === 'overview' ? 'active btn-premium border-0' : 'text-secondary bg-transparent border-0'}`}
            onClick={() => setActiveTab('overview')}
          >
            <i className="bi bi-bar-chart-line-fill me-2"></i> Analytics Overview
          </button>
        </li>
        <li className="nav-item">
          <button 
            type="button" 
            className={`nav-link fw-semibold px-4 ${activeTab === 'orders' ? 'active btn-premium border-0' : 'text-secondary bg-transparent border-0'}`}
            onClick={() => setActiveTab('orders')}
          >
            <i className="bi bi-layers-half me-2"></i> Orders Board ({orders.length})
          </button>
        </li>
        <li className="nav-item">
          <button 
            type="button" 
            className={`nav-link fw-semibold px-4 ${activeTab === 'config' ? 'active btn-premium border-0' : 'text-secondary bg-transparent border-0'}`}
            onClick={() => setActiveTab('config')}
          >
            <i className="bi bi-gear-fill me-2"></i> Shop Settings
          </button>
        </li>
        <li className="nav-item">
          <button 
            type="button" 
            className={`nav-link fw-semibold px-4 ${activeTab === 'logs' ? 'active btn-premium border-0' : 'text-secondary bg-transparent border-0'}`}
            onClick={() => setActiveTab('logs')}
          >
            <i className="bi bi-terminal-fill me-2"></i> Server Logs
          </button>
        </li>
      </ul>

      {/* Tab Contents */}
      {activeTab === 'overview' && (
        <div className="row g-4 animate-fade-in-up">
          {/* Revenue chart */}
          <div className="col-lg-8">
            <div className="card glass-card p-4 h-100">
              <h4 className="mb-3 font-headings">Daily Revenue (Last 7 Days)</h4>
              <div style={{ height: '300px' }}>
                <Bar 
                  data={getRevenueChartData()} 
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } }
                  }} 
                />
              </div>
            </div>
          </div>

          {/* Printer distribution chart */}
          <div className="col-lg-4">
            <div className="card glass-card p-4 h-100">
              <h4 className="mb-3 font-headings">Printer Workload Shares</h4>
              <div style={{ height: '240px' }} className="d-flex align-items-center justify-content-center">
                <Doughnut 
                  data={getPrinterChartData()}
                  options={{ responsive: true, maintainAspectRatio: false }} 
                />
              </div>
              <div className="text-center mt-3 small text-muted">Distribution based on paid items</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="card glass-card p-4 animate-fade-in-up">
          {/* Search and Filters */}
          <div className="row g-3 mb-4">
            <div className="col-md-4">
              <div className="input-group">
                <span className="input-group-text bg-transparent border-end-0 text-muted">
                  <i className="bi bi-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-start-0 ps-0 bg-transparent"
                  placeholder="Search order ID, file or customer..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="col-md-2">
              <select 
                className="form-select bg-transparent text-secondary"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="Uploaded">Uploaded</option>
                <option value="Paid">Paid</option>
                <option value="Queued">Queued</option>
                <option value="Printing">Printing</option>
                <option value="Ready For Pickup">Ready For Pickup</option>
                <option value="Collected">Collected</option>
              </select>
            </div>

            <div className="col-md-2">
              <select 
                className="form-select bg-transparent text-secondary"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
              >
                <option value="">All Payments</option>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
                <option value="Failed">Failed</option>
              </select>
            </div>

            <div className="col-md-2">
              <select 
                className="form-select bg-transparent text-secondary"
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
              >
                <option value="">All Colors</option>
                <option value="Black & White">Black & White</option>
                <option value="Color">Color Mode</option>
              </select>
            </div>
          </div>

          {/* Orders Queue Table */}
          <div className="table-responsive">
            <table className="table table-hover table-glass align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col">ID / Customer</th>
                  <th scope="col">Document</th>
                  <th scope="col">Configuration</th>
                  <th scope="col">Amt / Payment</th>
                  <th scope="col">Queue Printer</th>
                  <th scope="col">Job Status</th>
                  <th scope="col" className="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <span className="font-headings fw-bold d-block">{order.id}</span>
                      <span className="small text-muted">{order.customer_name}</span>
                    </td>
                    <td>
                      <div className="d-flex align-items-center" style={{ maxWidth: '160px' }}>
                        <span className="me-2 fs-5">
                          {order.file_type === 'PDF' ? '📕' : order.file_type === 'DOCX' ? '📘' : '🖼️'}
                        </span>
                        <span className="text-truncate text-dark font-headings small" title={order.file_name}>
                          {order.file_name}
                        </span>
                      </div>
                      <span className="d-block small text-muted ms-4" style={{ fontSize: '0.7rem' }}>
                        {formatBytes(order.file_size)} • {order.page_count} Pages
                      </span>
                    </td>
                    <td>
                      <span className="small d-block fw-semibold">{order.print_color}</span>
                      <span className="small text-muted">{order.paper_size} • {order.print_side} • {order.copies}x</span>
                    </td>
                    <td>
                      <span className="fw-bold text-primary font-headings">₹{order.total_amount}</span>
                      <span className={`d-block badge ${order.payment_status === 'Paid' ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`} style={{ fontSize: '0.65rem', width: 'fit-content' }}>
                        {order.payment_status}
                      </span>
                    </td>
                    <td>
                      <span className="badge bg-dark font-headings">{order.printer_name}</span>
                    </td>
                    <td>
                      <span className={`badge ${order.order_status === 'Ready For Pickup' || order.order_status === 'Completed' ? 'bg-success' : order.order_status === 'Printing' ? 'bg-primary' : 'bg-warning text-dark'}`}>
                        {order.order_status}
                      </span>
                    </td>
                    <td className="text-center">
                      <select 
                        className="form-select form-select-sm bg-transparent border-primary text-primary"
                        value={order.order_status}
                        onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                        style={{ fontSize: '0.8rem' }}
                      >
                        <option value="Uploaded">Uploaded</option>
                        <option value="Paid">Paid</option>
                        <option value="Queued">Queued</option>
                        <option value="Printing">Printing</option>
                        <option value="Ready For Pickup">Ready For Pickup</option>
                        <option value="Collected">Collected</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'config' && (
        <div className="row g-4 animate-fade-in-up">
          {/* Printers status list */}
          <div className="col-md-6">
            <div className="card glass-card p-4">
              <h4 className="mb-3 font-headings"><i className="bi bi-printer me-2 text-primary"></i>Connected Printers</h4>
              <div className="list-group list-group-flush">
                {printers.map((p) => (
                  <div key={p.id} className="list-group-item bg-transparent d-flex justify-content-between align-items-center px-0 py-3 border-bottom">
                    <div>
                      <h5 className="mb-0 font-headings text-dark">{p.name}</h5>
                      <span className="text-muted small">Type: {p.type === 'COLOR' ? 'Color' : 'Black & White'}</span>
                      <span className="d-block text-muted-xs small text-muted" style={{ fontSize: '0.75rem' }}>
                        Last seen: {new Date(p.last_seen).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="d-flex align-items-center">
                      <span className={`badge rounded-pill me-3 ${p.status === 'Online' ? 'bg-success' : 'bg-danger'}`}>
                        {p.status}
                      </span>
                      <button 
                        type="button" 
                        className={`btn btn-sm ${p.status === 'Online' ? 'btn-outline-danger' : 'btn-outline-success'}`}
                        onClick={() => handleUpdatePrinterStatus(p.id, p.status)}
                      >
                        Toggle
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Pricing rules editor */}
          <div className="col-md-6">
            <div className="card glass-card p-4">
              <h4 className="mb-3 font-headings"><i className="bi bi-tags me-2 text-primary"></i>Pricing Management</h4>
              <div className="list-group list-group-flush mb-3">
                {pricingRules.map((rule) => (
                  <div key={rule.id} className="list-group-item bg-transparent d-flex justify-content-between align-items-center px-0 py-3 border-bottom">
                    <div>
                      <h6 className="mb-0 fw-bold">{rule.print_color}</h6>
                      <span className="text-muted small">Layout: {rule.print_side}</span>
                    </div>
                    <div className="text-end">
                      <h5 className="mb-1 text-primary fw-bold font-headings">₹{rule.rate_per_page}/page</h5>
                      <button 
                        type="button" 
                        className="btn btn-sm btn-outline-primary px-3"
                        onClick={() => {
                          setEditingRule(rule);
                          setEditRate(rule.rate_per_page.toString());
                        }}
                      >
                        Edit Rate
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Editing Rule Dialog inline */}
              {editingRule && (
                <div className="p-3 border rounded bg-light border-primary animate-fade-in-up">
                  <div className="fw-bold text-dark mb-2">Edit Rate: {editingRule.print_color} - {editingRule.print_side}</div>
                  <div className="input-group mb-2">
                    <span className="input-group-text">₹</span>
                    <input 
                      type="number" 
                      className="form-control" 
                      placeholder="Rate per page" 
                      value={editRate} 
                      onChange={(e) => setEditRate(e.target.value)}
                      step="0.5"
                      min="0"
                    />
                  </div>
                  <div className="d-flex gap-2">
                    <button type="button" className="btn btn-sm btn-success" onClick={handleSavePriceRule}>Save</button>
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditingRule(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'logs' && (
        <div className="card glass-card p-4 animate-fade-in-up">
          <h4 className="mb-3 font-headings"><i className="bi bi-terminal me-2 text-primary"></i>Live Print server System Logs</h4>
          <div className="table-responsive" style={{ maxHeight: '480px', overflowY: 'auto' }}>
            <table className="table table-sm table-glass align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col" style={{ width: '100px' }}>Timestamp</th>
                  <th scope="col" style={{ width: '100px' }}>Level</th>
                  <th scope="col" style={{ width: '120px' }}>Order ID</th>
                  <th scope="col" style={{ width: '120px' }}>Printer</th>
                  <th scope="col">Log Output Message</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="small text-muted">{new Date(log.created_at).toLocaleTimeString()}</td>
                    <td>
                      <span className={`badge ${log.log_level === 'ERROR' ? 'bg-danger' : log.log_level === 'WARNING' ? 'bg-warning' : 'bg-secondary'}`} style={{ fontSize: '0.62rem' }}>
                        {log.log_level}
                      </span>
                    </td>
                    <td className="font-headings fw-semibold small">{log.order_id}</td>
                    <td className="text-secondary small">{log.printer_name}</td>
                    <td className="small text-dark">{log.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
