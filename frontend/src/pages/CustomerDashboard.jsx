import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const response = await api.get('/orders/customer-history');
        setOrders(response.data.orders);
      } catch (err) {
        console.error(err);
        setError('Failed to fetch order history.');
      } finally {
        setLoading(false);
      }
    };

    fetchOrders();
  }, []);

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'Uploaded': return 'bg-secondary';
      case 'Paid': return 'bg-info text-dark';
      case 'Queued': return 'bg-warning text-dark';
      case 'Printing': return 'bg-primary';
      case 'Completed': return 'bg-success';
      case 'Ready For Pickup': return 'bg-success';
      case 'Collected': return 'bg-dark';
      default: return 'bg-secondary';
    }
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="container py-4 animate-fade-in-up">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h2 className="mb-0">My Print Jobs</h2>
          <p className="text-muted mb-0">Track files sent to LaserJet & Epson printers</p>
        </div>
        <Link to="/upload" className="btn btn-premium d-flex align-items-center">
          <i className="bi bi-plus-circle-fill me-2"></i>
          <span>New Print Job</span>
        </Link>
      </div>

      {error && (
        <div className="alert custom-alert mb-4" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status"></div>
          <p className="mt-3 text-muted">Retrieving order database...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="card glass-card text-center p-5 animate-fade-in-up">
          <div className="display-1 mb-3">🖨️</div>
          <h3>No print history yet</h3>
          <p className="text-muted">Upload a PDF, Word document, or image to start printing online.</p>
          <div className="mt-4">
            <Link to="/upload" className="btn btn-premium px-4">
              Upload Your First File
            </Link>
          </div>
        </div>
      ) : (
        <div className="row g-4">
          {/* Dashboard Summary Cards */}
          <div className="col-12">
            <div className="row g-3">
              <div className="col-md-4">
                <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
                  <div className="d-flex align-items-center">
                    <div className="bg-primary-subtle text-primary rounded-circle p-3 me-3">
                      <i className="bi bi-files fs-4"></i>
                    </div>
                    <div>
                      <small className="text-muted d-block">Total Orders</small>
                      <h4 className="mb-0 fw-bold">{orders.length}</h4>
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-md-4">
                <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
                  <div className="d-flex align-items-center">
                    <div className="bg-success-subtle text-success rounded-circle p-3 me-3">
                      <i className="bi bi-check-circle fs-4"></i>
                    </div>
                    <div>
                      <small className="text-muted d-block">Active / Printing</small>
                      <h4 className="mb-0 fw-bold">
                        {orders.filter(o => ['Paid', 'Queued', 'Printing'].includes(o.order_status)).length}
                      </h4>
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-md-4">
                <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
                  <div className="d-flex align-items-center">
                    <div className="bg-warning-subtle text-warning rounded-circle p-3 me-3">
                      <i className="bi bi-wallet2 fs-4"></i>
                    </div>
                    <div>
                      <small className="text-muted d-block">Ready for Pickup</small>
                      <h4 className="mb-0 fw-bold text-success animate-pulse">
                        {orders.filter(o => o.order_status === 'Ready For Pickup').length}
                      </h4>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Orders Table list */}
          <div className="col-12">
            <div className="card glass-card p-4">
              <h4 className="mb-3 font-headings">Order History</h4>
              <div className="table-responsive">
                <table className="table table-hover table-glass align-middle mb-0">
                  <thead>
                    <tr>
                      <th scope="col">Order ID</th>
                      <th scope="col">Document</th>
                      <th scope="col">Options</th>
                      <th scope="col">Pages / Copies</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <span className="font-headings fw-bold">{order.id}</span>
                          <span className="d-block small text-muted">
                            {new Date(order.created_at).toLocaleDateString(undefined, { 
                              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' 
                            })}
                          </span>
                        </td>
                        <td>
                          <div className="d-flex align-items-center" style={{ maxWidth: '200px' }}>
                            <span className="me-2 fs-5">
                              {order.file_type === 'PDF' ? '📕' : order.file_type === 'DOCX' ? '📘' : '🖼️'}
                            </span>
                            <span className="text-truncate text-dark font-headings small" title={order.file_name}>
                              {order.file_name}
                            </span>
                          </div>
                          <span className="d-block small text-muted ms-4" style={{ fontSize: '0.75rem' }}>
                            {formatBytes(order.file_size)} • {order.file_type}
                          </span>
                        </td>
                        <td>
                          <span className="small d-block">{order.print_color}</span>
                          <span className="small text-muted">{order.paper_size} • {order.print_side}</span>
                        </td>
                        <td>
                          <span className="small d-block fw-semibold">{order.page_count} Pages</span>
                          <span className="small text-muted">{order.copies} {order.copies > 1 ? 'copies' : 'copy'}</span>
                        </td>
                        <td>
                          <span className="fw-bold text-primary font-headings">₹{order.total_amount}</span>
                          <span className={`d-block badge rounded-pill ${order.payment_status === 'Paid' ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`} style={{ fontSize: '0.65rem', width: 'fit-content' }}>
                            {order.payment_status}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${getStatusBadgeClass(order.order_status)}`}>
                            {order.order_status}
                          </span>
                        </td>
                        <td className="text-center">
                          <Link to={`/track/${order.id}`} className="btn btn-outline-primary btn-sm px-3">
                            <i className="bi bi-eye-fill me-1"></i> Track
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
