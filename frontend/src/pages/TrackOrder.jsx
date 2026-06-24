import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';

export default function TrackOrder() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Status mapping to index
  const statusSteps = [
    { label: 'Uploaded', val: 'Uploaded' },
    { label: 'Paid', val: 'Paid' },
    { label: 'Queued', val: 'Queued' },
    { label: 'Printing', val: 'Printing' },
    { label: 'Ready For Pickup', val: 'Ready For Pickup' },
    { label: 'Collected', val: 'Collected' }
  ];

  const getActiveStepIndex = (status) => {
    switch (status) {
      case 'Uploaded': return 0;
      case 'Paid': return 1;
      case 'Queued': return 2;
      case 'Printing': return 3;
      case 'Completed': 
      case 'Ready For Pickup': return 4;
      case 'Collected': return 5;
      default: return 0;
    }
  };

  const fetchOrderDetails = async () => {
    try {
      const response = await api.get(`/orders/track/${id}`);
      setOrder(response.data.order);
      setLogs(response.data.logs);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to load order details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrderDetails();
    
    // Poll for status updates every 4 seconds
    const interval = setInterval(fetchOrderDetails, 4000);
    return () => clearInterval(interval);
  }, [id]);

  // Client-side print function for Invoice
  const handlePrintInvoice = () => {
    const printWindow = window.open('', '_blank');
    const invoiceHtml = `
      <html>
        <head>
          <title>Invoice - ${order.id}</title>
          <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css">
          <style>
            body { font-family: 'Inter', sans-serif; padding: 40px; }
            .invoice-header { border-bottom: 2px solid #6366f1; padding-bottom: 20px; margin-bottom: 30px; }
            .brand-name { color: #6366f1; font-weight: 800; font-size: 1.8rem; }
            .receipt-title { font-weight: 700; text-transform: uppercase; font-size: 1.1rem; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="container border p-5 bg-white rounded shadow-sm">
            <div class="row invoice-header align-items-center">
              <div class="col-6">
                <div class="brand-name">PrintEasy</div>
                <div class="text-muted small">Automated Printing & Xerox Solutions</div>
              </div>
              <div class="col-6 text-end">
                <div class="receipt-title text-primary">Tax Invoice / Receipt</div>
                <div class="text-muted small">Order ID: <strong>${order.id}</strong></div>
                <div class="text-muted small">Date: ${new Date(order.created_at).toLocaleDateString()}</div>
              </div>
            </div>

            <div class="row mb-4">
              <div class="col-6">
                <h6 class="text-muted">Billed To:</h6>
                <div><strong>${order.customer_name}</strong></div>
                <div>Email: ${order.customer_email}</div>
              </div>
              <div class="col-6 text-end">
                <h6 class="text-muted">Payment Summary:</h6>
                <div>Status: <span class="badge bg-success">SUCCESSFUL</span></div>
                <div>Method: Razorpay Payment Gateway</div>
              </div>
            </div>

            <table class="table table-bordered my-4">
              <thead class="table-light">
                <tr>
                  <th>Item / Document</th>
                  <th>Print Layout Configuration</th>
                  <th class="text-center">Pages</th>
                  <th class="text-center">Copies</th>
                  <th class="text-end">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>${order.file_name}</strong>
                    <div class="text-muted small">Type: ${order.file_type}</div>
                  </td>
                  <td>
                    <div>Color: ${order.print_color}</div>
                    <div>Side: ${order.print_side}</div>
                    <div>Paper: ${order.paper_size}</div>
                  </td>
                  <td class="text-center align-middle">${order.page_count}</td>
                  <td class="text-center align-middle">${order.copies}</td>
                  <td class="text-end align-middle">₹${order.total_amount}</td>
                </tr>
                <tr>
                  <td colspan="4" class="text-end fw-bold">Total (Inclusive of taxes)</td>
                  <td class="text-end fw-bold text-primary">₹${order.total_amount}</td>
                </tr>
              </tbody>
            </table>

            <div class="text-center mt-5 text-muted small border-top pt-4">
              Thank you for printing with PrintEasy! This is a system-generated document. No signature required.
            </div>
          </div>
        </body>
      </html>
    `;
    printWindow.document.write(invoiceHtml);
    printWindow.document.close();
  };

  const getStatusMessage = (status) => {
    switch (status) {
      case 'Uploaded': return 'Document uploaded. Waiting for payment authorization.';
      case 'Paid': return 'Payment successful. Checking printer queue.';
      case 'Queued': return `In queue. Waiting for printer allocation (${order.printer_name}).`;
      case 'Printing': return `Document is being printed right now on printer: ${order.printer_name}.`;
      case 'Completed':
      case 'Ready For Pickup': return 'Printing complete! You can pick up your documents at the shop counter.';
      case 'Collected': return 'Order picked up and completed. Thank you!';
      default: return 'Processing print job.';
    }
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status"></div>
        <p className="mt-3 text-muted">Connecting to print server...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="container py-4">
        <div className="alert custom-alert" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          {error || 'Order detail not found.'}
        </div>
        <Link to="/" className="btn btn-primary mt-3">Back to Dashboard</Link>
      </div>
    );
  }

  const activeIndex = getActiveStepIndex(order.order_status);
  const stepPercentage = (activeIndex / (statusSteps.length - 1)) * 100;

  return (
    <div className="container py-4 animate-fade-in-up">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <Link to="/" className="text-decoration-none small fw-semibold text-primary">
            <i className="bi bi-arrow-left me-1"></i> Back to Dashboard
          </Link>
          <h2 className="mb-0 mt-1 font-headings">Track Order: {order.id}</h2>
        </div>
        
        {order.payment_status === 'Paid' && (
          <button 
            type="button" 
            className="btn btn-outline-primary d-flex align-items-center"
            onClick={handlePrintInvoice}
          >
            <i className="bi bi-file-earmark-pdf-fill me-2 text-danger"></i>
            <span>Download Invoice</span>
          </button>
        )}
      </div>

      <div className="row g-4">
        {/* Real-time Stepper Tracker */}
        <div className="col-12">
          <div className="card glass-card p-4">
            <div className="stepper-container mt-3">
              <div className="stepper-progress" style={{ width: `${stepPercentage}%` }}></div>
              {statusSteps.map((step, idx) => (
                <div 
                  key={step.val} 
                  className={`stepper-step ${idx === activeIndex ? 'active' : ''} ${idx < activeIndex ? 'completed' : ''}`}
                >
                  <div className="step-bubble">
                    {idx < activeIndex ? <i className="bi bi-check-lg"></i> : idx + 1}
                  </div>
                  <span className="step-label">{step.label}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 p-3 border rounded text-center bg-light">
              <h5 className="mb-1 text-primary">
                {order.order_status === 'Completed' || order.order_status === 'Ready For Pickup' ? (
                  <i className="bi bi-check-circle-fill text-success me-2"></i>
                ) : order.order_status === 'Printing' ? (
                  <span className="spinner-grow spinner-grow-sm text-primary me-2" role="status"></span>
                ) : null}
                {order.order_status}
              </h5>
              <p className="text-muted small mb-0">{getStatusMessage(order.order_status)}</p>
            </div>
          </div>
        </div>

        {/* Order specs details */}
        <div className="col-md-5">
          <div className="card glass-card p-4 h-100">
            <h4 className="mb-3 font-headings">Job Specifications</h4>
            
            <div className="mb-3 border-bottom pb-2">
              <span className="text-muted small d-block">Document Name</span>
              <span className="fw-semibold text-truncate d-block" style={{ maxWidth: '280px' }}>{order.file_name}</span>
            </div>

            <div className="row g-3 mb-3 border-bottom pb-2">
              <div className="col-6">
                <span className="text-muted small d-block">Color Profile</span>
                <span className="fw-semibold">{order.print_color}</span>
              </div>
              <div className="col-6">
                <span className="text-muted small d-block">Printing Layout</span>
                <span className="fw-semibold">{order.print_side}</span>
              </div>
            </div>

            <div className="row g-3 mb-3 border-bottom pb-2">
              <div className="col-6">
                <span className="text-muted small d-block">Paper Standard</span>
                <span className="fw-semibold">{order.paper_size}</span>
              </div>
              <div className="col-6">
                <span className="text-muted small d-block">Number of Copies</span>
                <span className="fw-semibold">{order.copies} copies</span>
              </div>
            </div>

            <div className="row g-3 mb-3 border-bottom pb-2">
              <div className="col-6">
                <span className="text-muted small d-block">Total Pages</span>
                <span className="fw-semibold text-primary">{order.page_count} Pages</span>
              </div>
              <div className="col-6">
                <span className="text-muted small d-block">Allocated Shop Printer</span>
                <span className="fw-semibold badge bg-dark">{order.printer_name}</span>
              </div>
            </div>

            <div className="mt-3">
              <span className="text-muted small d-block">Amount Charged</span>
              <h3 className="mb-0 text-primary fw-bold font-headings">₹{order.total_amount}</h3>
              <small className="text-success"><i className="bi bi-check-circle-fill me-1"></i>Paid successfully via Razorpay</small>
            </div>
          </div>
        </div>

        {/* Activity Logs */}
        <div className="col-md-7">
          <div className="card glass-card p-4 h-100">
            <h4 className="mb-3 font-headings">Print Queue Activity Logs</h4>
            {logs.length === 0 ? (
              <p className="text-muted small">No activity logged yet.</p>
            ) : (
              <div className="list-group list-group-flush" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                {logs.map((log) => (
                  <div key={log.id} className="list-group-item bg-transparent border-0 px-0 py-2">
                    <div className="d-flex justify-content-between align-items-start">
                      <div>
                        <span className={`badge ${log.log_level === 'ERROR' ? 'bg-danger' : log.log_level === 'WARNING' ? 'bg-warning' : 'bg-secondary'} me-2`} style={{ fontSize: '0.6rem' }}>
                          {log.log_level}
                        </span>
                        <span className="small text-dark">{log.message}</span>
                      </div>
                      <small className="text-muted ms-2" style={{ fontSize: '0.7rem' }}>
                        {new Date(log.created_at).toLocaleTimeString()}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
            
            <div className="mt-4 p-3 bg-light rounded-3 border">
              <div className="fw-semibold small text-secondary"><i className="bi bi-info-circle me-1"></i>Pickup Guidelines:</div>
              <ul className="small text-muted mb-0 ps-3 mt-1">
                <li>Pick up your printout at the main desk using your Order ID.</li>
                <li>Ensure order status is marked <strong>Ready For Pickup</strong> before coming to the counter.</li>
              </ul>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
