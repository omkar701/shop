import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDb } from './db.js';

// Route imports
import authRouter from './routes/auth.js';
import documentsRouter from './routes/documents.js';
import ordersRouter from './routes/orders.js';
import pricingRouter from './routes/pricing.js';
import printersRouter from './routes/printers.js';
import printQueueRouter from './routes/print-queue.js';
import analyticsRouter from './routes/analytics.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for frontend requests
app.use(cors({
  origin: '*', // Allows all origins for local development/testing; can be narrowed for production
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static uploaded files (optional fallback, download endpoint preferred for agent)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'UP', message: 'PrintEasy API is running.' });
});

// Bind Route Controllers
app.use('/api/auth', authRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/pricing', pricingRouter);
app.use('/api/printers', printersRouter);
app.use('/api/print-queue', printQueueRouter);
app.use('/api/analytics', analyticsRouter);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: err.message || 'Internal server error occurred.' });
});

// Initialize database and start server
async function startServer() {
  try {
    console.log('Initializing SQLite database schema...');
    await initDb();
    console.log('Database initialized successfully.');
    
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`===================================================`);
      console.log(` PrintEasy Server is live at http://localhost:${PORT}`);
      console.log(` Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`===================================================`);
    });
  } catch (error) {
    console.error('Fatal: Failed to start backend server:', error);
    process.exit(1);
  }
}

startServer();
