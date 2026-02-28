import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = path.join(process.cwd(), 'data');
if (!fs.existsSync(dbPath)) {
  fs.mkdirSync(dbPath, { recursive: true });
}

const db = new Database(path.join(dbPath, 'database.sqlite'));

db.pragma('journal_mode = WAL');

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price INTEGER NOT NULL,
    duration_minutes INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id TEXT UNIQUE NOT NULL,
    first_name TEXT,
    last_name TEXT,
    username TEXT,
    phone TEXT,
    loyalty_points INTEGER DEFAULT 0,
    total_spent INTEGER DEFAULT 0,
    visits_count INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    service_id INTEGER NOT NULL,
    appointment_date TEXT NOT NULL, -- ISO string YYYY-MM-DD
    appointment_time TEXT NOT NULL, -- HH:MM
    status TEXT DEFAULT 'pending', -- pending, confirmed, cancelled, completed
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients (id),
    FOREIGN KEY (service_id) REFERENCES services (id)
  );
`);

// Add columns if they don't exist (for existing databases)
try { db.exec('ALTER TABLE clients ADD COLUMN loyalty_points INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE clients ADD COLUMN total_spent INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE clients ADD COLUMN visits_count INTEGER DEFAULT 0'); } catch (e) {}

// Seed initial services if empty
const stmt = db.prepare('SELECT COUNT(*) as count FROM services');
const { count } = stmt.get() as { count: number };

if (count === 0) {
  const insertService = db.prepare('INSERT INTO services (name, description, price, duration_minutes) VALUES (?, ?, ?, ?)');
  insertService.run('Маникюр без покрытия', 'Аппаратный или комбинированный маникюр', 1000, 45);
  insertService.run('Маникюр + Гель-лак', 'Маникюр, выравнивание, однотонное покрытие', 2000, 90);
  insertService.run('Наращивание ногтей', 'Наращивание на формы, маникюр, покрытие', 3500, 150);
  insertService.run('Педикюр (пальчики)', 'Обработка пальцев + покрытие', 2200, 60);
  insertService.run('Смарт-педикюр полный', 'Обработка стоп, пальцев + покрытие', 3000, 90);
}

export default db;
