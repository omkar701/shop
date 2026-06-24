import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

export default function Upload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  // States
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadedDoc, setUploadedDoc] = useState(null);
  const [pricingRules, setPricingRules] = useState([]);
  
  // Print options
  const [printColor, setPrintColor] = useState('Black & White');
  const [paperSize, setPaperSize] = useState('A4');
  const [printSide, setPrintSide] = useState('Single Side');
  const [copies, setCopies] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  // Payment sandbox modal state
  const [showSandboxModal, setShowSandboxModal] = useState(false);
  const [sandboxOrderData, setSandboxOrderData] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);

  // Load pricing rules on mount
  useEffect(() => {
    const fetchPricing = async () => {
      try {
        const res = await api.get('/pricing');
        setPricingRules(res.data.rules);
      } catch (err) {
        console.error('Error fetching pricing rules:', err);
      }
    };
    fetchPricing();
  }, []);

  // Handle Drag Over / Leave
  const handleDragOver = (e) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  // Handle Drop
  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      processFile(files[0]);
    }
  };

  // Handle File Input Change
  const handleFileChange = (e) => {
    const files = e.target.files;
    if (files.length > 0) {
      processFile(files[0]);
    }
  };

  // File Processing and Upload to Backend
  const processFile = async (selectedFile) => {
    const allowedExtensions = ['pdf', 'docx', 'jpg', 'jpeg', 'png'];
    const ext = selectedFile.name.split('.').pop().toLowerCase();

    if (!allowedExtensions.includes(ext)) {
      setError('Unsupported file type. Please upload a PDF, DOCX, JPG, JPEG, or PNG.');
      return;
    }

    setError('');
    setFile(selectedFile);
    setUploading(true);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await api.post('/documents/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      setUploadedDoc(response.data.document);

      // Business Rule Constraint: Images can only print single side
      const isImage = ['jpg', 'jpeg', 'png'].includes(ext);
      if (isImage) {
        setPrintSide('Single Side');
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to upload and parse document. Try again.');
      setFile(null);
    } finally {
      setUploading(false);
    }
  };

  // Trigger File Input Click
  const handleZoneClick = () => {
    fileInputRef.current.click();
  };

  // Reset file selection
  const handleReset = () => {
    setFile(null);
    setUploadedDoc(null);
    setError('');
    setCopies(1);
    setPrintSide('Single Side');
    setPrintColor('Black & White');
  };

  // Live Price Calculation
  const calculatePrice = () => {
    if (!uploadedDoc || pricingRules.length === 0) return 0;
    
    // Find rate for color + side
    const rule = pricingRules.find(
      (r) => r.print_color === printColor && r.print_side === printSide
    );
    const rate = rule ? rule.rate_per_page : 0;
    
    // Sheets: Double side division
    const sheets = printSide === 'Double Side' ? Math.ceil(uploadedDoc.page_count / 2) : uploadedDoc.page_count;
    
    return sheets * copies * rate;
  };

  // Get current rate
  const getCurrentRate = () => {
    const rule = pricingRules.find(
      (r) => r.print_color === printColor && r.print_side === printSide
    );
    return rule ? rule.rate_per_page : 0;
  };

  // Helper check for double-sided support
  const isDoubleSideSupported = () => {
    if (!uploadedDoc) return true; // default enabled
    const ext = uploadedDoc.file_name.split('.').pop().toLowerCase();
    return ['pdf', 'docx'].includes(ext);
  };

  // Checkout order placement
  const handlePayment = async () => {
    if (!uploadedDoc) return;

    setError('');
    try {
      const orderRes = await api.post('/orders/create', {
        documentId: uploadedDoc.id,
        paperSize,
        printSide,
        printColor,
        copies
      });

      const { orderId, totalAmount, razorpayOrderId, keyId, isSandbox } = orderRes.data;

      if (isSandbox) {
        // Show simulated sandbox interface
        setSandboxOrderData({ orderId, totalAmount, razorpayOrderId });
        setShowSandboxModal(true);
      } else {
        // Trigger Live Razorpay Gateway
        const options = {
          key: keyId,
          amount: Math.round(totalAmount * 100),
          currency: 'INR',
          name: 'PrintEasy',
          description: `Document Print - ${uploadedDoc.file_name}`,
          order_id: razorpayOrderId,
          handler: async (response) => {
            try {
              const verifyRes = await api.post('/orders/verify-payment', {
                orderId,
                razorpayOrderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                isSandboxPayment: false
              });

              if (verifyRes.data.success) {
                confetti({
                  particleCount: 150,
                  spread: 80,
                  origin: { y: 0.6 }
                });
                navigate(`/track/${orderId}`);
              }
            } catch (vErr) {
              setError('Payment verification failed. Please contact support.');
            }
          },
          prefill: {
            name: user.name,
            email: user.email
          },
          theme: {
            color: '#6366f1'
          }
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to initialize checkout.');
    }
  };

  // Sandbox payment verification simulator helper
  const handleSimulatePayment = async (success) => {
    if (!sandboxOrderData) return;
    setProcessingPayment(true);
    
    try {
      if (success) {
        const verifyRes = await api.post('/orders/verify-payment', {
          orderId: sandboxOrderData.orderId,
          razorpayOrderId: sandboxOrderData.razorpayOrderId,
          isSandboxPayment: true
        });

        if (verifyRes.data.success) {
          setShowSandboxModal(false);
          confetti({
            particleCount: 150,
            spread: 80,
            origin: { y: 0.6 }
          });
          navigate(`/track/${sandboxOrderData.orderId}`);
        }
      } else {
        setShowSandboxModal(false);
        setError('Payment simulator: transaction declined by user.');
      }
    } catch (err) {
      console.error(err);
      setError('Simulation verification failed.');
    } finally {
      setProcessingPayment(false);
    }
  };

  // Helper formatting for file size
  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const totalPrice = calculatePrice();
  const doubleSideDisabled = !isDoubleSideSupported();

  return (
    <div className="container py-4 animate-fade-in-up">
      <div className="row g-4">
        
        {/* Left Column: Upload Zone / File Status */}
        <div className="col-lg-7">
          <div className="card glass-card h-100 p-4">
            <h3 className="mb-3"><i className="bi bi-file-earmark-arrow-up text-primary me-2"></i>1. Upload Document</h3>
            
            {error && (
              <div className="alert custom-alert mb-3" role="alert">
                <i className="bi bi-exclamation-triangle-fill me-2"></i>
                {error}
              </div>
            )}

            {!file ? (
              <div 
                className={`upload-zone h-100 d-flex flex-column align-items-center justify-content-center ${dragging ? 'dragging' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={handleZoneClick}
              >
                <input 
                  type="file" 
                  className="d-none" 
                  ref={fileInputRef} 
                  onChange={handleFileChange}
                  accept=".pdf,.docx,.jpg,.jpeg,.png"
                />
                
                {uploading ? (
                  <div className="text-center">
                    <div className="spinner-border text-primary mb-3" style={{ width: '3rem', height: '3rem' }} role="status"></div>
                    <h5>Processing & Counting Pages...</h5>
                    <p className="text-muted small">Extracting file properties securely</p>
                  </div>
                ) : (
                  <>
                    <i className="bi bi-cloud-arrow-up upload-zone-icon"></i>
                    <h4>Drag and drop document here</h4>
                    <p className="text-muted my-2">or click to browse local files</p>
                    <div className="mt-3">
                      <span className="badge bg-secondary me-2">PDF</span>
                      <span className="badge bg-secondary me-2">DOCX</span>
                      <span className="badge bg-secondary me-2">JPG</span>
                      <span className="badge bg-secondary me-2">PNG</span>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="p-3 border rounded bg-light d-flex flex-column justify-content-between h-100">
                <div>
                  <div className="d-flex align-items-center justify-content-between mb-4 border-bottom pb-3">
                    <div className="d-flex align-items-center">
                      <div className="display-6 me-3">
                        {file.name.endsWith('.pdf') ? '📕' : file.name.endsWith('.docx') ? '📘' : '🖼️'}
                      </div>
                      <div>
                        <h5 className="mb-0 text-truncate" style={{ maxWidth: '280px' }}>{file.name}</h5>
                        <small className="text-muted">{formatBytes(file.size)}</small>
                      </div>
                    </div>
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={handleReset}>
                      <i className="bi bi-trash"></i> Remove
                    </button>
                  </div>

                  {uploadedDoc ? (
                    <div className="row g-3">
                      <div className="col-6">
                        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
                          <small className="text-muted d-block mb-1">Total Pages</small>
                          <h3 className="mb-0 text-primary fw-bold">{uploadedDoc.page_count}</h3>
                          <small className="text-muted-xs font-headings small">⚠️ Automatically Determined</small>
                        </div>
                      </div>
                      <div className="col-6">
                        <div className="card border-0 bg-white p-3 shadow-sm rounded-3">
                          <small className="text-muted d-block mb-1">File Format</small>
                          <h3 className="mb-0 text-secondary fw-bold">{uploadedDoc.file_type}</h3>
                          <small className="text-muted-xs small">Print support configured</small>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="d-flex align-items-center justify-content-center py-4">
                      <div className="spinner-border text-primary spinner-border-sm me-2"></div>
                      <span>Verifying upload parsing...</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 p-3 bg-white border-start border-primary border-4 rounded shadow-sm">
                  <div className="fw-semibold text-primary"><i className="bi bi-shield-check me-2"></i>Auto-Print Guard Active</div>
                  <small className="text-muted">Once paid, this file downloads directly to the Xerox server and automatically configures layout options without administrative handling.</small>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Print Configurator & Live Price */}
        <div className="col-lg-5">
          <div className="card glass-card p-4 d-flex flex-column justify-content-between h-100">
            <div>
              <h3 className="mb-3"><i className="bi bi-sliders text-primary me-2"></i>2. Configure Print</h3>

              {/* 1. Color / B&W Selection */}
              <div className="mb-4">
                <label className="form-label font-headings fw-semibold small d-block mb-2">Print Color</label>
                <div className="row g-2">
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${printColor === 'Black & White' ? 'active' : ''}`}
                      onClick={() => setPrintColor('Black & White')}
                    >
                      <i className="bi bi-circle-half d-block mb-1 fs-4 text-secondary"></i>
                      <span className="small fw-semibold">Black & White</span>
                    </div>
                  </div>
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${printColor === 'Color' ? 'active' : ''}`}
                      onClick={() => setPrintColor('Color')}
                    >
                      <i className="bi bi-palette-fill d-block mb-1 fs-4 text-primary"></i>
                      <span className="small fw-semibold">Color Mode</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Paper Size */}
              <div className="mb-4">
                <label className="form-label font-headings fw-semibold small d-block mb-2">Paper Size</label>
                <div className="row g-2">
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${paperSize === 'A4' ? 'active' : ''}`}
                      onClick={() => setPaperSize('A4')}
                    >
                      <span className="d-block mb-1 fs-4 fw-bold">A4</span>
                      <span className="small text-muted">Standard Document</span>
                    </div>
                  </div>
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${paperSize === 'A3' ? 'active' : ''}`}
                      onClick={() => setPaperSize('A3')}
                    >
                      <span className="d-block mb-1 fs-4 fw-bold">A3</span>
                      <span className="small text-muted">Large Sheet</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Single / Double Sided print side */}
              <div className="mb-4">
                <label className="form-label font-headings fw-semibold small d-block mb-2">Printing Sides</label>
                <div className="row g-2">
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${printSide === 'Single Side' ? 'active' : ''}`}
                      onClick={() => setPrintSide('Single Side')}
                    >
                      <i className="bi bi-file-earmark d-block mb-1 fs-4 text-muted"></i>
                      <span className="small fw-semibold">Single Sided</span>
                    </div>
                  </div>
                  <div className="col-6">
                    <div 
                      className={`option-card text-center ${doubleSideDisabled ? 'opacity-50 bg-light' : ''} ${printSide === 'Double Side' && !doubleSideDisabled ? 'active' : ''}`}
                      onClick={() => {
                        if (!doubleSideDisabled) {
                          setPrintSide('Double Side');
                        }
                      }}
                    >
                      <i className="bi bi-file-earmark-diff d-block mb-1 fs-4 text-muted"></i>
                      <span className="small fw-semibold">Double Sided</span>
                    </div>
                  </div>
                </div>
                {doubleSideDisabled && (
                  <div className="mt-2 text-danger small border border-danger-subtle rounded-3 p-2 bg-danger-light d-flex align-items-start" style={{ fontSize: '0.75rem' }}>
                    <i className="bi bi-info-circle-fill me-2 mt-0.5"></i>
                    <div>Double-sided printing is only supported for PDF and Word documents. Image prints are strictly single-sided.</div>
                  </div>
                )}
              </div>

              {/* 4. Copies Counter */}
              <div className="mb-4">
                <label className="form-label font-headings fw-semibold small d-block mb-2">Print Copies</label>
                <div className="d-flex align-items-center">
                  <button 
                    type="button" 
                    className="btn btn-outline-primary btn-counter"
                    onClick={() => setCopies(prev => Math.max(1, prev - 1))}
                    disabled={copies <= 1}
                  >
                    <i className="bi bi-dash-lg"></i>
                  </button>
                  <span className="mx-4 fs-4 fw-bold font-headings" style={{ minWidth: '30px', textAlign: 'center' }}>{copies}</span>
                  <button 
                    type="button" 
                    className="btn btn-outline-primary btn-counter"
                    onClick={() => setCopies(prev => prev + 1)}
                  >
                    <i className="bi bi-plus-lg"></i>
                  </button>
                </div>
              </div>
            </div>

            {/* Price Calculator Summary & Pay Action */}
            <div className="border-top pt-3 mt-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div>
                  <h6 className="text-muted mb-0 small">Rate Card</h6>
                  <span className="small fw-semibold text-secondary">₹{getCurrentRate()}/page ({printColor} - {printSide})</span>
                </div>
                <div className="text-end">
                  <h6 className="text-muted mb-0 small">Total Amount</h6>
                  <h2 className="mb-0 text-primary fw-bold font-headings">₹{totalPrice}</h2>
                </div>
              </div>

              <button 
                type="button" 
                className="btn btn-premium w-100 py-3 d-flex align-items-center justify-content-center"
                disabled={!uploadedDoc || totalPrice <= 0}
                onClick={handlePayment}
              >
                <i className="bi bi-credit-card-fill me-2 fs-5"></i>
                <span>Pay & Send to Shop Printer</span>
              </button>
              
              {!uploadedDoc && (
                <small className="text-muted text-center d-block mt-2" style={{ fontSize: '0.78rem' }}>Please upload a document to proceed with payment.</small>
              )}
            </div>

          </div>
        </div>

      </div>

      {/* Sandbox Razorpay payment simulator Modal */}
      {showSandboxModal && sandboxOrderData && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(4px)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-3">
              <div className="modal-header border-bottom bg-light">
                <h5 className="modal-title font-headings fw-bold text-dark">
                  <i className="bi bi-wallet2 text-primary me-2"></i>
                  Razorpay Sandbox Simulator
                </h5>
                <button type="button" className="btn-close" onClick={() => setShowSandboxModal(false)}></button>
              </div>
              <div className="modal-body text-center p-4">
                <p className="text-muted small mb-2">Simulated payment process for local testing (No API keys configured)</p>
                
                <div className="card bg-light border p-3 my-3">
                  <div className="row text-start">
                    <div className="col-6 text-muted small">Merchant:</div>
                    <div className="col-6 fw-bold text-end">PrintEasy Xerox</div>
                    <div className="col-6 text-muted small">Order ID:</div>
                    <div className="col-6 text-end text-truncate">{sandboxOrderData.orderId}</div>
                    <div className="col-6 text-muted small">Razorpay Order:</div>
                    <div className="col-6 text-end text-truncate text-muted">{sandboxOrderData.razorpayOrderId}</div>
                    <hr className="my-2" />
                    <div className="col-6 fw-bold text-primary">Amount Due:</div>
                    <div className="col-6 text-end fw-bold text-primary">₹{sandboxOrderData.totalAmount}</div>
                  </div>
                </div>

                <div className="alert alert-info py-2 small mb-4 text-start">
                  <i className="bi bi-info-circle me-1"></i> Testing offline. Select simulation response below to verify the automatic print agent routing.
                </div>

                <div className="row g-2">
                  <div className="col-6">
                    <button 
                      type="button" 
                      className="btn btn-success w-100 py-2"
                      onClick={() => handleSimulatePayment(true)}
                      disabled={processingPayment}
                    >
                      {processingPayment ? 'Authorizing...' : 'Simulate Success'}
                    </button>
                  </div>
                  <div className="col-6">
                    <button 
                      type="button" 
                      className="btn btn-outline-danger w-100 py-2"
                      onClick={() => handleSimulatePayment(false)}
                      disabled={processingPayment}
                    >
                      Cancel / Decline
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
