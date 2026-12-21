CREATE TABLE IF NOT EXISTS bookings (
  ref TEXT PRIMARY KEY, room TEXT NOT NULL, arrive TEXT NOT NULL, leave TEXT NOT NULL, nights INTEGER NOT NULL,
  adults INTEGER NOT NULL, children INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, phone TEXT NOT NULL,
  email TEXT, email_given INTEGER NOT NULL DEFAULT 0, notes TEXT, amount INTEGER NOT NULL, pay TEXT NOT NULL,
  status TEXT NOT NULL, paid_at TEXT, paystack_channel TEXT, staff_note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_arrive ON bookings (arrive);
CREATE TABLE IF NOT EXISTS tables (
  ref TEXT PRIMARY KEY, date TEXT NOT NULL, time TEXT NOT NULL, people INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  status TEXT NOT NULL, staff_note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, page TEXT, name TEXT, phone TEXT, message TEXT NOT NULL,
  status TEXT NOT NULL, staff_note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, created_at TEXT NOT NULL);
