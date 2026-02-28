import express from 'express';
import { createServer as createViteServer } from 'vite';
import db from './src/db.js';
import bot from './src/bot.js';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes for Dashboard
  app.get('/api/appointments', (req, res) => {
    const appointments = db.prepare(`
      SELECT a.*, s.name as service_name, c.first_name, c.last_name, c.username, c.telegram_id
      FROM appointments a
      JOIN services s ON a.service_id = s.id
      JOIN clients c ON a.client_id = c.id
      ORDER BY a.appointment_date DESC, a.appointment_time DESC
    `).all();
    res.json(appointments);
  });

  app.put('/api/appointments/:id/status', (req, res) => {
    const { id } = req.params;
    const { status, notify } = req.body;
    db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
    
    // Loyalty points logic: add 10% of price as points when completed
    if (status === 'completed') {
      const appt = db.prepare(`
        SELECT a.client_id, s.price
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        WHERE a.id = ?
      `).get(id) as { client_id: number, price: number };
      
      if (appt) {
        const points = Math.floor(appt.price * 0.1);
        db.prepare(`
          UPDATE clients 
          SET loyalty_points = loyalty_points + ?,
              total_spent = total_spent + ?,
              visits_count = visits_count + 1
          WHERE id = ?
        `).run(points, appt.price, appt.client_id);
      }
    }
    
    if (notify) {
      const appt = db.prepare(`
        SELECT a.*, s.name as service_name, c.telegram_id, c.first_name
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        JOIN clients c ON a.client_id = c.id
        WHERE a.id = ?
      `).get(id) as any;

      if (appt && appt.telegram_id && bot) {
        const statusMap: Record<string, string> = {
          'confirmed': '✅ Подтверждена',
          'cancelled': '❌ Отменена',
          'completed': '🏁 Завершена'
        };
        
        let message = `🔔 <b>Обновление статуса записи!</b>\n\n`;
        message += `Здравствуйте, <b>${appt.first_name}</b>! ✨\n`;
        message += `Статус вашей записи на <b>${appt.service_name}</b> изменен.\n\n`;
        message += `📅 <b>Дата:</b> <code>${appt.appointment_date}</code>\n`;
        message += `🕒 <b>Время:</b> <code>${appt.appointment_time}</code>\n`;
        message += `💬 <b>Новый статус:</b> <i>${statusMap[status] || status}</i>\n\n`;
        message += `───────────────────\n`;
        message += `<i>Спасибо, что вы с нами! 💖</i>`;

        bot.sendMessage(appt.telegram_id, message, { parse_mode: 'HTML' });
      }
    }

    res.json({ success: true });
  });

  app.put('/api/appointments/:id/reschedule', (req, res) => {
    const { id } = req.params;
    const { date, time, notify } = req.body;
    
    db.prepare('UPDATE appointments SET appointment_date = ?, appointment_time = ? WHERE id = ?')
      .run(date, time, id);

    if (notify) {
      const appt = db.prepare(`
        SELECT a.*, s.name as service_name, c.telegram_id, c.first_name
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        JOIN clients c ON a.client_id = c.id
        WHERE a.id = ?
      `).get(id) as any;

      if (appt && appt.telegram_id && bot) {
        let message = `🗓 <b>Ваша запись перенесена!</b>\n\n`;
        message += `Здравствуйте, <b>${appt.first_name}</b>! ✨\n`;
        message += `Мастер перенес вашу запись на <b>${appt.service_name}</b>.\n\n`;
        message += `📅 <b>Новая дата:</b> <code>${date}</code>\n`;
        message += `🕒 <b>Новое время:</b> <code>${time}</code>\n\n`;
        message += `───────────────────\n`;
        message += `<i>Ждем вас в назначенное время! Если у вас возникли вопросы, свяжитесь с нами. 💖</i>`;

        bot.sendMessage(appt.telegram_id, message, { parse_mode: 'HTML' });
      }
    }

    res.json({ success: true });
  });

  app.get('/api/services', (req, res) => {
    const services = db.prepare('SELECT * FROM services').all();
    res.json(services);
  });

  app.post('/api/services', (req, res) => {
    const { name, description, price, duration_minutes } = req.body;
    const result = db.prepare('INSERT INTO services (name, description, price, duration_minutes) VALUES (?, ?, ?, ?)').run(name, description, price, duration_minutes);
    res.json({ id: result.lastInsertRowid });
  });

  app.put('/api/services/:id', (req, res) => {
    const { id } = req.params;
    const { name, description, price, duration_minutes } = req.body;
    db.prepare('UPDATE services SET name = ?, description = ?, price = ?, duration_minutes = ? WHERE id = ?').run(name, description, price, duration_minutes, id);
    res.json({ success: true });
  });

  app.delete('/api/services/:id', (req, res) => {
    const { id } = req.params;
    const count = db.prepare('SELECT COUNT(*) as count FROM appointments WHERE service_id = ?').get(id) as { count: number };
    if (count.count > 0) {
      return res.status(400).json({ error: 'Cannot delete service with existing appointments' });
    }
    db.prepare('DELETE FROM services WHERE id = ?').run(id);
    res.json({ success: true });
  });

  app.get('/api/clients', (req, res) => {
    const clients = db.prepare('SELECT * FROM clients').all();
    res.json(clients);
  });

  app.post('/api/clients/:id/loyalty', (req, res) => {
    const { id } = req.params;
    const { points, action } = req.body; // action: 'add' or 'set'
    
    if (action === 'set') {
      db.prepare('UPDATE clients SET loyalty_points = ? WHERE id = ?').run(points, id);
    } else {
      db.prepare('UPDATE clients SET loyalty_points = loyalty_points + ? WHERE id = ?').run(points, id);
    }
    
    res.json({ success: true });
  });

  app.get('/api/bot-status', (req, res) => {
    res.json({ active: !!process.env.TELEGRAM_BOT_TOKEN });
  });

  app.post('/api/broadcast', async (req, res) => {
    const { message } = req.body;
    if (!message || !bot) {
      return res.status(400).json({ error: 'Message is required and bot must be active' });
    }

    const clients = db.prepare('SELECT telegram_id FROM clients').all() as { telegram_id: string }[];
    let successCount = 0;
    let failCount = 0;

    for (const client of clients) {
      try {
        await bot.sendMessage(client.telegram_id, message, { parse_mode: 'HTML' });
        successCount++;
      } catch (error) {
        console.error(`Failed to send broadcast to ${client.telegram_id}:`, error);
        failCount++;
      }
    }

    res.json({ success: true, successCount, failCount });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
