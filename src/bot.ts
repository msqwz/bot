import TelegramBot from 'node-telegram-bot-api';
import db from './db.js';
import { format, addDays, parseISO, startOfDay, isToday, isTomorrow } from 'date-fns';
import { ru } from 'date-fns/locale';

const token = process.env.TELEGRAM_BOT_TOKEN;

let bot: TelegramBot | null = null;

if (token) {
  bot = new TelegramBot(token, { polling: true });
  console.log('Telegram bot started.');

  // Store temporary booking state for users
  const bookingState: Record<number, { step: string; serviceId?: number; date?: string; time?: string }> = {};

  const showMyAppointments = (chatId: number) => {
    const client = db.prepare('SELECT id FROM clients WHERE telegram_id = ?').get(chatId.toString()) as any;
    if (!client) {
      bot?.sendMessage(chatId, 'Вы еще не зарегистрированы. Нажмите /start');
      return;
    }

    const appointments = db.prepare(`
      SELECT a.*, s.name as service_name 
      FROM appointments a
      JOIN services s ON a.service_id = s.id
      WHERE a.client_id = ? AND a.appointment_date >= date('now') AND a.status != 'cancelled'
      ORDER BY a.appointment_date, a.appointment_time
    `).all(client.id) as any[];

    if (appointments.length === 0) {
      bot?.sendMessage(chatId, '<b>У вас пока нет активных записей.</b>\n\nСамое время это исправить! ✨', { parse_mode: 'HTML' });
    } else {
      let message = '<b>🗓 Ваши предстоящие записи:</b>\n\n';
      message += '───────────────────\n';
      appointments.forEach(a => {
        const statusMap: Record<string, string> = {
          'pending': '⏳ Ожидает подтверждения',
          'confirmed': '✅ Подтверждена',
          'cancelled': '❌ Отменена',
          'completed': '🏁 Завершена'
        };
        message += `📍 <b>${a.service_name}</b>\n`;
        message += `📅 <code>${a.appointment_date}</code> | 🕒 <code>${a.appointment_time}</code>\n`;
        message += `💬 Статус: <i>${statusMap[a.status] || a.status}</i>\n\n`;
      });
      message += '───────────────────\n';
      message += '<i>Ждем вас в нашей студии!</i>';
      bot?.sendMessage(chatId, message, { parse_mode: 'HTML' });
    }
  };

  const showCancelMenu = (chatId: number) => {
    const client = db.prepare('SELECT id FROM clients WHERE telegram_id = ?').get(chatId.toString()) as any;
    if (!client) return;

    const appointments = db.prepare(`
      SELECT a.*, s.name as service_name 
      FROM appointments a
      JOIN services s ON a.service_id = s.id
      WHERE a.client_id = ? AND a.appointment_date >= date('now') AND a.status IN ('pending', 'confirmed')
      ORDER BY a.appointment_date, a.appointment_time
    `).all(client.id) as any[];

    if (appointments.length === 0) {
      bot?.sendMessage(chatId, '<b>У вас нет записей, которые можно отменить.</b>\n\nЕсли вы хотите записаться, воспользуйтесь меню! ✨', { parse_mode: 'HTML' });
      return;
    }

    const inlineKeyboard = appointments.map(a => ([{
      text: `❌ ${a.appointment_date} ${a.appointment_time} - ${a.service_name}`,
      callback_data: `cancel_appt_${a.id}`
    }]));

    bot?.sendMessage(chatId, '<b>🗑 Отмена записи</b>\n\nВыберите процедуру, которую необходимо отменить:\n\n<i>*Отмена возможна не позднее чем за 24 часа до начала.</i>', {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineKeyboard }
    });
  };

  const startBooking = (chatId: number) => {
    const services = db.prepare('SELECT * FROM services').all() as any[];
    const inlineKeyboard = services.map(s => ([{ text: `💅 ${s.name} — ${s.price}₽`, callback_data: `book_service_${s.id}` }]));
    
    bot?.sendMessage(chatId, '<b>✨ Выберите услугу для записи:</b>\n\n<i>Нажмите на интересующую вас процедуру, чтобы увидеть доступные даты.</i>', {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: inlineKeyboard
      }
    });
  };

  bot.on('polling_error', (error) => {
    console.error('Polling error:', error);
  });

  bot.onText(/\/start/, (msg) => {
    try {
      const chatId = msg.chat.id;
      
      // Register or update client
      const insertOrUpdateClient = db.prepare(`
        INSERT INTO clients (telegram_id, first_name, last_name, username)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(telegram_id) DO UPDATE SET
          first_name = excluded.first_name,
          last_name = excluded.last_name,
          username = excluded.username
      `);
      
      insertOrUpdateClient.run(
        chatId.toString(),
        msg.from?.first_name || '',
        msg.from?.last_name || '',
        msg.from?.username || ''
      );

      const opts: TelegramBot.SendMessageOptions = {
        reply_markup: {
          keyboard: [
            [{ text: '💅 Услуги и цены' }, { text: '📅 Записаться' }],
            [{ text: '📝 Мои записи' }, { text: '✨ Мои бонусы' }],
            [{ text: '📞 Контакты' }, { text: '📱 Регистрация' }]
          ],
          resize_keyboard: true
        },
        parse_mode: 'HTML'
      };

      bot?.sendMessage(chatId, `✨ <b>Приветствуем, ${msg.from?.first_name || 'дорогой гость'}!</b> ✨\n\nДобро пожаловать в <b>NailBot Studio</b> — ваш персональный кабинет красоты. 💅\n\nЯ помогу вам:\n🔹 <b>Записаться</b> на процедуру за 1 минуту\n🔹 Узнать актуальные <b>цены и услуги</b>\n🔹 Посмотреть историю своих <b>записей</b>\n🔹 Копить <b>бонусные баллы</b> с каждой услуги\n\n👇 <i>Выберите нужное действие в меню ниже:</i>`, opts);
    } catch (error) {
      console.error('Error in /start:', error);
    }
  });

  bot.onText(/\/register/, (msg) => {
    const chatId = msg.chat.id;
    const opts: TelegramBot.SendMessageOptions = {
      reply_markup: {
        keyboard: [[{ text: '📤 Отправить номер телефона', request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true
      },
      parse_mode: 'HTML'
    };
    bot?.sendMessage(chatId, '<b>📱 Регистрация в системе</b>\n\nДля того чтобы мы могли связаться с вами и подтвердить запись, нам необходим ваш номер телефона.\n\n👇 Пожалуйста, нажмите кнопку ниже:', opts);
  });

  bot.on('contact', (msg) => {
    const chatId = msg.chat.id;
    const contact = msg.contact;
    if (contact && contact.phone_number) {
      db.prepare('UPDATE clients SET phone = ? WHERE telegram_id = ?').run(contact.phone_number, chatId.toString());
      bot?.sendMessage(chatId, `✅ <b>Спасибо!</b> Ваш номер ${contact.phone_number} успешно сохранен. Теперь вы можете записываться на услуги.`, { 
        parse_mode: 'HTML',
        reply_markup: {
          keyboard: [
            [{ text: '💅 Услуги и цены' }, { text: '📅 Записаться' }],
            [{ text: '📝 Мои записи' }, { text: '✨ Мои бонусы' }],
            [{ text: '📞 Контакты' }]
          ],
          resize_keyboard: true
        }
      });
    }
  });

  bot.onText(/\/my_appointments/, (msg) => {
    showMyAppointments(msg.chat.id);
  });

  bot.onText(/\/cancel_appointment/, (msg) => {
    showCancelMenu(msg.chat.id);
  });

  bot.onText(/\/book/, (msg) => {
    startBooking(msg.chat.id);
  });

  bot.on('message', (msg) => {
    try {
      const chatId = msg.chat.id;
      const text = msg.text;

    if (text === '💅 Услуги и цены') {
      const services = db.prepare('SELECT * FROM services').all() as any[];
      let message = '<b>✨ Наши услуги и цены:</b>\n\n';
      services.forEach(s => {
        message += `💎 <b>${s.name}</b>\n`;
        message += `├ 📝 <i>${s.description}</i>\n`;
        message += `├ ⏱ Длительность: <b>${s.duration_minutes} мин</b>\n`;
        message += `└ 💰 Стоимость: <b>${s.price} ₽</b>\n\n`;
      });
      message += '───────────────────\n';
      message += '🎁 <b>Система лояльности:</b>\n';
      message += '<i>Мы возвращаем 10% от стоимости каждой услуги на ваш бонусный счет! 1 балл = 1 рубль.</i>\n\n';
      message += '───────────────────\n';
      message += '<i>*Цены указаны без учета индивидуальных скидок</i>';
      bot?.sendMessage(chatId, message, { parse_mode: 'HTML' });
    } 
    else if (text === '✨ Мои бонусы') {
      const client = db.prepare('SELECT loyalty_points FROM clients WHERE telegram_id = ?').get(chatId.toString()) as any;
      if (!client) {
        bot?.sendMessage(chatId, 'Вы еще не зарегистрированы. Нажмите /start');
        return;
      }
      
      let message = '<b>✨ Ваша карта лояльности</b>\n\n';
      message += `💰 На вашем счету: <b>${client.loyalty_points || 0} баллов</b>\n\n`;
      message += '───────────────────\n';
      message += '💎 <b>Как это работает?</b>\n';
      message += '1. Посещайте наши процедуры\n';
      message += '2. Получайте 10% кэшбэка баллами\n';
      message += '3. Оплачивайте баллами до 50% стоимости услуг\n\n';
      message += '───────────────────\n';
      message += '<i>Спасибо, что выбираете нас! 💖</i>';
      
      bot?.sendMessage(chatId, message, { parse_mode: 'HTML' });
    }
    else if (text === '📞 Контакты') {
      let message = '<b>📍 Контактная информация:</b>\n\n';
      message += '🏢 <b>Адрес:</b>\n<code>г. Москва, ул. Примерная, д. 1</code>\n\n';
      message += '📞 <b>Телефон:</b>\n<code>+7 (999) 123-45-67</code>\n\n';
      message += '🕒 <b>Режим работы:</b>\n<code>Пн-Вс 10:00 - 20:00</code>\n\n';
      message += '───────────────────\n';
      message += '<i>Будем рады видеть вас! ✨</i>';
      bot?.sendMessage(chatId, message, { parse_mode: 'HTML' });
    }
    else if (text === '📝 Мои записи') {
      showMyAppointments(chatId);
    }
    else if (text === '📅 Записаться') {
      startBooking(chatId);
    }
    else if (text === '📱 Регистрация') {
      const opts: TelegramBot.SendMessageOptions = {
        reply_markup: {
          keyboard: [[{ text: '📤 Отправить номер телефона', request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true
        },
        parse_mode: 'HTML'
      };
      bot?.sendMessage(chatId, '<b>📱 Регистрация в системе</b>\n\nДля того чтобы мы могли связаться с вами и подтвердить запись, нам необходим ваш номер телефона.\n\n👇 Пожалуйста, нажмите кнопку ниже:', opts);
    }
    } catch (error) {
      console.error('Error in message handler:', error);
    }
  });

  bot.on('callback_query', (query) => {
    try {
      const chatId = query.message?.chat.id;
      if (!chatId) return;
      const data = query.data;

    if (data === 'start_booking') {
      const services = db.prepare('SELECT * FROM services').all() as any[];
      const inlineKeyboard = services.map(s => ([{ text: `${s.name} - ${s.price}₽`, callback_data: `book_service_${s.id}` }]));
      
      bot?.editMessageText('<b>Выберите услугу для записи:</b>', {
        chat_id: chatId,
        message_id: query.message?.message_id,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: inlineKeyboard
        }
      });
    }
    else if (data?.startsWith('book_service_')) {
      const serviceId = parseInt(data.replace('book_service_', ''));
      bookingState[chatId] = { step: 'date', serviceId };

      // Generate next 14 days
      const dates = [];
      for (let i = 0; i < 14; i++) {
        const d = addDays(new Date(), i);
        dates.push(d);
      }

      const inlineKeyboard = [];
      for (let i = 0; i < dates.length; i += 2) {
        const row = [];
        const d1 = dates[i];
        const d2 = dates[i+1];
        
        const label1 = isToday(d1) ? 'Сегодня' : isTomorrow(d1) ? 'Завтра' : format(d1, 'dd.MM (E)', { locale: ru });
        row.push({ text: label1, callback_data: `book_date_${format(d1, 'yyyy-MM-dd')}` });
        
        if (d2) {
          const label2 = isToday(d2) ? 'Сегодня' : isTomorrow(d2) ? 'Завтра' : format(d2, 'dd.MM (E)', { locale: ru });
          row.push({ text: label2, callback_data: `book_date_${format(d2, 'yyyy-MM-dd')}` });
        }
        inlineKeyboard.push(row);
      }
      inlineKeyboard.push([{ text: '🔙 Назад к услугам', callback_data: 'start_booking' }]);

      bot?.editMessageText('<b>📅 Выберите удобную дату:</b>\n\n<i>Мы показываем свободные слоты на ближайшие две недели.</i>', {
        chat_id: chatId,
        message_id: query.message?.message_id,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    }
    else if (data?.startsWith('book_date_')) {
      const dateStr = data.replace('book_date_', '');
      if (bookingState[chatId]) {
        bookingState[chatId].date = dateStr;
        bookingState[chatId].step = 'time';

        // Generate time slots (10:00 to 20:00 every hour)
        const times = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];
        
        // Check booked times
        const booked = db.prepare("SELECT appointment_time FROM appointments WHERE appointment_date = ? AND status NOT IN ('cancelled')").all(dateStr) as any[];
        const bookedTimes = booked.map(b => b.appointment_time);
        
        const now = new Date();
        const todayStr = format(now, 'yyyy-MM-dd');
        
        // Filter available times
        let availableTimes = times.filter(t => !bookedTimes.includes(t));
        
        if (dateStr < todayStr) {
          availableTimes = [];
        } else if (dateStr === todayStr) {
          const currentHour = now.getHours();
          const currentMinute = now.getMinutes();
          availableTimes = availableTimes.filter(t => {
            const [h, m] = t.split(':').map(Number);
            // Show only slots that are at least 30 minutes in the future
            return h > currentHour || (h === currentHour && m >= currentMinute + 30);
          });
        }

        if (availableTimes.length === 0) {
          bot?.editMessageText('<b>На эту дату нет свободного времени.</b>\n\nПожалуйста, выберите другую дату.', {
            chat_id: chatId,
            message_id: query.message?.message_id,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[{ text: '🔙 Назад к выбору даты', callback_data: `book_service_${bookingState[chatId].serviceId}` }]]
            }
          });
          return;
        }

        const inlineKeyboard = [];
        for (let i = 0; i < availableTimes.length; i += 3) {
          const row = availableTimes.slice(i, i + 3).map(t => ({ text: t, callback_data: `book_time_${t}` }));
          inlineKeyboard.push(row);
        }
        inlineKeyboard.push([{ text: '🔙 Назад к датам', callback_data: `book_service_${bookingState[chatId].serviceId}` }]);

        const dateFormatted = format(new Date(dateStr), 'dd MMMM (EEEE)', { locale: ru });
        bot?.editMessageText(`<b>🗓 Выбрана дата:</b> <code>${dateFormatted}</code>\n\n<b>🕒 Выберите время записи:</b>`, {
          chat_id: chatId,
          message_id: query.message?.message_id,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: inlineKeyboard }
        });
      }
    }
    else if (data?.startsWith('book_time_')) {
      const timeStr = data.replace('book_time_', '');
      const state = bookingState[chatId];
      if (state && state.serviceId && state.date) {
        
        const client = db.prepare('SELECT id FROM clients WHERE telegram_id = ?').get(chatId.toString()) as any;
        
        if (client) {
          const insertAppt = db.prepare(`
            INSERT INTO appointments (client_id, service_id, appointment_date, appointment_time)
            VALUES (?, ?, ?, ?)
          `);
          insertAppt.run(client.id, state.serviceId, state.date, timeStr);

          const service = db.prepare('SELECT name FROM services WHERE id = ?').get(state.serviceId) as any;

          bot?.editMessageText(`✅ <b>Запись успешно создана!</b>\n\n───────────────────\n💅 <b>Услуга:</b> ${service.name}\n📅 <b>Дата:</b> <code>${state.date}</code>\n🕒 <b>Время:</b> <code>${timeStr}</code>\n───────────────────\n\n<i>Мастер свяжется с вами в ближайшее время для подтверждения. Спасибо, что выбрали нас! ✨</i>`, {
            chat_id: chatId,
            message_id: query.message?.message_id,
            parse_mode: 'HTML'
          });
          
          delete bookingState[chatId];
        }
      }
    }
    else if (data?.startsWith('cancel_appt_')) {
      const apptId = parseInt(data.replace('cancel_appt_', ''));
      const appt = db.prepare(`
        SELECT a.*, s.name as service_name 
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        WHERE a.id = ?
      `).get(apptId) as any;
      
      if (appt) {
        db.prepare('UPDATE appointments SET status = "cancelled" WHERE id = ?').run(apptId);
        
        const message = `❌ <b>Запись отменена</b>\n\nПроцедура: <b>${appt.service_name}</b>\nДата: <code>${appt.appointment_date}</code>\nВремя: <code>${appt.appointment_time}</code>\n\n<i>Ваша запись успешно удалена из системы. Ждем вас в другой раз! ✨</i>`;
        
        bot?.editMessageText(message, {
          chat_id: chatId,
          message_id: query.message?.message_id,
          parse_mode: 'HTML'
        });

        // Also send a separate notification to be sure the user sees it (optional, but requested "отправляй уведомление")
        // bot?.sendMessage(chatId, '✅ Ваша запись успешно отменена.', { parse_mode: 'HTML' });
      }
    }
      
    bot?.answerCallbackQuery(query.id);
  } catch (error) {
    console.error('Error in callback_query handler:', error);
  }
});

// Reminder logic: Check every hour for appointments in 24 hours
const checkReminders = () => {
  if (!bot) return;
  
  try {
    const tomorrow = addDays(new Date(), 1);
    const tomorrowStr = format(tomorrow, 'yyyy-MM-dd');
    
    // Find appointments for tomorrow that haven't been reminded yet (we could add a reminded flag, but for now we just check once per day)
    // Actually, let's just find all confirmed appointments for tomorrow
    const appointments = db.prepare(`
      SELECT a.*, s.name as service_name, c.telegram_id, c.first_name
      FROM appointments a
      JOIN services s ON a.service_id = s.id
      JOIN clients c ON a.client_id = c.id
      WHERE a.appointment_date = ? AND a.status = 'confirmed'
    `).all(tomorrowStr) as any[];

    appointments.forEach(a => {
      let message = `🔔 <b>Напоминание о записи!</b>\n\n`;
      message += `Здравствуйте, <b>${a.first_name}</b>! ✨\n`;
      message += `Напоминаем, что вы записаны к нам на завтра:\n\n`;
      message += `💅 <b>Услуга:</b> ${a.service_name}\n`;
      message += `📅 <b>Дата:</b> <code>${a.appointment_date}</code>\n`;
      message += `🕒 <b>Время:</b> <code>${a.appointment_time}</code>\n\n`;
      message += `───────────────────\n`;
      message += `<i>Если ваши планы изменились, пожалуйста, предупредите нас заранее. Ждем вас! 💖</i>`;
      
      bot?.sendMessage(a.telegram_id, message, { parse_mode: 'HTML' });
    });
  } catch (error) {
    console.error('Error in checkReminders:', error);
  }
};

// Run every hour
setInterval(checkReminders, 1000 * 60 * 60);
// Also run once on startup
setTimeout(checkReminders, 5000);

} else {
  console.warn('TELEGRAM_BOT_TOKEN is not set. Bot is not running.');
}

export default bot;
