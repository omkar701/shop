import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.resolve(__dirname, 'database.sqlite');

let dbConnection = null;

export async function getDb() {
  if (dbConnection) return dbConnection;
  
  dbConnection = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });
  
  return dbConnection;
}

export async function initDb() {
  const db = await getDb();
  
  // Enable foreign keys
  await db.run('PRAGMA foreign_keys = ON');
  
  // Create tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'customer')) NOT NULL DEFAULT 'customer',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_type TEXT NOT NULL,
      page_count INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      document_id INTEGER NOT NULL,
      paper_size TEXT CHECK(paper_size IN ('A4', 'A3')) NOT NULL,
      print_side TEXT CHECK(print_side IN ('Single Side', 'Double Side')) NOT NULL,
      print_color TEXT CHECK(print_color IN ('Black & White', 'Color')) NOT NULL,
      copies INTEGER NOT NULL CHECK(copies > 0),
      total_amount REAL NOT NULL,
      payment_status TEXT CHECK(payment_status IN ('Pending', 'Paid', 'Failed')) NOT NULL DEFAULT 'Pending',
      order_status TEXT CHECK(order_status IN ('Uploaded', 'Paid', 'Queued', 'Printing', 'Completed', 'Ready For Pickup', 'Collected')) NOT NULL DEFAULT 'Uploaded',
      printer_name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (document_id) REFERENCES documents(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      razorpay_order_id TEXT NOT NULL,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      amount REAL NOT NULL,
      status TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS pricing_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      print_color TEXT CHECK(print_color IN ('Black & White', 'Color')) NOT NULL,
      print_side TEXT CHECK(print_side IN ('Single Side', 'Double Side')) NOT NULL,
      rate_per_page REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(print_color, print_side)
    );

    CREATE TABLE IF NOT EXISTS printers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      type TEXT CHECK(type IN ('BW', 'COLOR')) NOT NULL,
      status TEXT CHECK(status IN ('Online', 'Offline', 'Error')) NOT NULL DEFAULT 'Online',
      last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS print_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT UNIQUE NOT NULL,
      status TEXT CHECK(status IN ('Queued', 'Printing', 'Completed', 'Failed')) NOT NULL DEFAULT 'Queued',
      error_message TEXT,
      printed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS print_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      printer_name TEXT NOT NULL,
      message TEXT NOT NULL,
      log_level TEXT CHECK(log_level IN ('INFO', 'WARNING', 'ERROR')) NOT NULL DEFAULT 'INFO',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  
  // Seed initial pricing rules if empty
  const rulesCount = await db.get('SELECT COUNT(*) as count FROM pricing_rules');
  if (rulesCount.count === 0) {
    await db.run("INSERT INTO pricing_rules (print_color, print_side, rate_per_page) VALUES ('Black & White', 'Single Side', 2.0)");
    await db.run("INSERT INTO pricing_rules (print_color, print_side, rate_per_page) VALUES ('Black & White', 'Double Side', 3.0)");
    await db.run("INSERT INTO pricing_rules (print_color, print_side, rate_per_page) VALUES ('Color', 'Single Side', 10.0)");
    await db.run("INSERT INTO pricing_rules (print_color, print_side, rate_per_page) VALUES ('Color', 'Double Side', 15.0)");
    console.log('Seeded default pricing rules.');
  }

  // Seed default printers if empty
  const printersCount = await db.get('SELECT COUNT(*) as count FROM printers');
  if (printersCount.count === 0) {
    await db.run("INSERT INTO printers (name, type, status) VALUES ('HP_LaserJet_BW', 'BW', 'Online')");
    await db.run("INSERT INTO printers (name, type, status) VALUES ('Epson_Color', 'COLOR', 'Online')");
    console.log('Seeded default printers.');
  }

  // Seed default users if empty
  const usersCount = await db.get('SELECT COUNT(*) as count FROM users');
  if (usersCount.count === 0) {
    const adminHash = await bcrypt.hash('adminpassword', 10);
    const customerHash = await bcrypt.hash('customerpassword', 10);
    
    await db.run("INSERT INTO users (name, email, password_hash, role) VALUES ('Shop Admin', 'admin@printeasy.com', ?, 'admin')", [adminHash]);
    await db.run("INSERT INTO users (name, email, password_hash, role) VALUES ('Jane Doe', 'customer@printeasy.com', ?, 'customer')", [customerHash]);
    console.log('Seeded default users (Admin: admin@printeasy.com, Customer: customer@printeasy.com).');
  }
}
