
import express from "express";
import cors from "cors";
import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 10000;

const sql = neon(process.env.DATABASE_URL);

const allowedOrigins = [
  "https://michelle254-design.github.io"
];

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error("Origin not allowed"));
  }
}));

const JWKS = createRemoteJWKSet(
  new URL(process.env.NEON_AUTH_JWKS_URL)
);

const SERVICES = {
  "classic-cut": { name: "Classic haircut", price: 500, duration: 30 },
  "beard-trim": { name: "Beard trim", price: 300, duration: 20 },
  "braids": { name: "Braiding", price: 1500, duration: 90 },
  "wash-style": { name: "Wash & style", price: 800, duration: 45 },
  "hair-colour": { name: "Hair colouring", price: 2500, duration: 120 },
  "kids-cut": { name: "Kids haircut", price: 350, duration: 25 }
};

async function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ")
      ? header.slice(7)
      : "";

    if (!token) {
      return res.status(401).json({ error: "Please sign in." });
    }

    const { payload } = await jwtVerify(token, JWKS);

    if (!payload.sub) {
      return res.status(401).json({ error: "Invalid login." });
    }

    const admins = await sql`
      SELECT user_id
      FROM public.booking_admins
      WHERE user_id = ${payload.sub}::uuid
      LIMIT 1
    `;

    if (!admins.length) {
      return res.status(403).json({ error: "Admin access required." });
    }

    req.adminId = payload.sub;
    next();
  } catch (error) {
    console.error("Authentication error:", error.message);
    return res.status(401).json({ error: "Authentication failed." });
  }
}

app.get("/", (req, res) => {
  res.json({ message: "Velvet & Blade backend is running." });
});

app.get("/api/availability", async (req, res) => {
  try {
    const { date } = req.query;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
      return res.status(400).json({ error: "Invalid date." });
    }

    const rows = await sql`
      SELECT start_time
      FROM public.bookings
      WHERE appointment_date = ${date}::date
      AND status = 'confirmed'
    `;

    res.json({
      booked: rows.map(row => String(row.start_time).slice(0, 5))
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not load availability." });
  }
});

app.post("/api/bookings", async (req, res) => {
  try {
    const {
      customer_name, phone, email, service_id,
      stylist, appointment_date, start_time, notes
    } = req.body;

    const service = SERVICES[service_id];

    if (!service || !customer_name?.trim() || !phone?.trim()) {
      return res.status(400).json({ error: "Please complete the required fields." });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointment_date || "") ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(start_time || "")) {
      return res.status(400).json({ error: "Invalid appointment date or time." });
    }

    const minutes = Number(start_time.slice(0, 2)) * 60 +
      Number(start_time.slice(3, 5));

    if (minutes < 540 || minutes >= 1020 || minutes % 30 !== 0) {
      return res.status(400).json({ error: "Please choose an available salon time." });
    }

    const rows = await sql`
      INSERT INTO public.bookings (
        customer_name, phone, email, service_id, service_name,
        stylist, appointment_date, start_time, price_kes,
        duration_minutes, notes
      )
      VALUES (
        ${customer_name.trim()}, ${phone.trim()}, ${email || null},
        ${service_id}, ${service.name}, ${stylist || "No preference"},
        ${appointment_date}::date, ${start_time}::time,
        ${service.price}, ${service.duration}, ${notes || null}
      )
      RETURNING id
    `;

    res.status(201).json({
      message: "Booking saved successfully.",
      id: rows[0].id
    });
  } catch (error) {
    console.error(error);

    if (error.code === "23505") {
      return res.status(409).json({
        error: "That time has just been booked. Please choose another time."
      });
    }

    res.status(500).json({ error: "Booking could not be saved." });
  }
});

app.get("/api/admin/bookings", requireAdmin, async (req, res) => {
  try {
    const rows = await sql`
      SELECT *
      FROM public.bookings
      ORDER BY appointment_date, start_time
    `;

    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not load bookings." });
  }
});

app.patch("/api/admin/bookings/:id/cancel", requireAdmin, async (req, res) => {
  try {
    const rows = await sql`
      UPDATE public.bookings
      SET status = 'cancelled'
      WHERE id = ${req.params.id}::uuid
      AND status = 'confirmed'
      RETURNING id
    `;

    if (!rows.length) {
      return res.status(404).json({ error: "Booking not found or already cancelled." });
    }

    res.json({ message: "Booking cancelled successfully." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not cancel booking." });
  }
});

app.listen(PORT, () => {
  console.log(`Velvet & Blade backend running on port ${PORT}`);
});
