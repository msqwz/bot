import React, { useEffect, useState, useMemo } from 'react';
import { 
  Calendar, Clock, User, CheckCircle, XCircle, AlertCircle, Settings, 
  Users, CalendarDays, MessageCircle, Plus, Trash2, Edit2, Save, X, 
  BarChart3, PieChart as PieChartIcon, TrendingUp, Bell, ChevronLeft, ChevronRight, Search, Filter,
  Megaphone, Lock, LogOut
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, LineChart, Line, Legend
} from 'recharts';
import { 
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, 
  eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths,
  parseISO, isAfter, isBefore, startOfDay, addDays
} from 'date-fns';
import { ru } from 'date-fns/locale';
import { cn } from './lib/utils';

type Appointment = {
  id: number;
  client_id: number;
  service_id: number;
  appointment_date: string;
  appointment_time: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  service_name: string;
  first_name: string;
  last_name: string;
  username: string;
  telegram_id: string;
  price?: number; // Added for analytics
};

type Service = {
  id: number;
  name: string;
  description: string;
  price: number;
  duration_minutes: number;
};

type Client = {
  id: number;
  telegram_id: string;
  first_name: string;
  last_name: string;
  username: string;
  phone: string;
  loyalty_points: number;
};

type Task = {
  id: number;
  title: string;
  completed: boolean;
  created_at: string;
};

type BotStatus = {
  active: boolean;
};

type Notification = {
  id: string;
  type: 'new' | 'cancelled' | 'noshow';
  message: string;
  timestamp: Date;
  read: boolean;
};

export default function App() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [botStatus, setBotStatus] = useState<BotStatus>({ active: false });
  const [activeTab, setActiveTab] = useState<'appointments' | 'clients' | 'analytics' | 'settings'>('appointments');
  const [editingService, setEditingService] = useState<Partial<Service> | null>(null);
  const [isAddingService, setIsAddingService] = useState(false);
  const [serviceToDelete, setServiceToDelete] = useState<number | null>(null);
  const [editingLoyalty, setEditingLoyalty] = useState<{ id: number, points: number } | null>(null);

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState(localStorage.getItem('admin_auth') === 'true');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState(false);

  // Broadcast state
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState<{ success: boolean, successCount: number, failCount: number } | null>(null);

  // Status update confirmation state
  const [statusUpdate, setStatusUpdate] = useState<{ id: number, status: string } | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleData, setRescheduleData] = useState({ date: '', time: '' });
  const [notifyClient, setNotifyClient] = useState(true);

  // Appointments View State
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'week'>('list');
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Filtering state
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDateStart, setFilterDateStart] = useState<string>('');
  const [filterDateEnd, setFilterDateEnd] = useState<string>('');

  // Client filtering state
  const [clientSearch, setClientSearch] = useState('');

  // Notifications state
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    fetchAppointments();
    fetchServices();
    fetchClients();
    fetch('/api/bot-status')
      .then(res => res.json())
      .then(data => setBotStatus(data));
  }, []);

  // Simulate notifications when appointments change
  useEffect(() => {
    if (appointments.length > 0) {
      const lastAppt = appointments[0];
      // Simple logic to add a notification for the most recent appointment if it's new
      // In a real app, this would be handled by the backend/websockets
      const newNotif: Notification = {
        id: Math.random().toString(36).substr(2, 9),
        type: lastAppt.status === 'cancelled' ? 'cancelled' : 'new',
        message: `${lastAppt.status === 'cancelled' ? 'Отмена' : 'Новая запись'}: ${lastAppt.first_name} на ${lastAppt.service_name}`,
        timestamp: new Date(),
        read: false
      };
      setNotifications(prev => [newNotif, ...prev].slice(0, 10));
    }
  }, [appointments.length]);

  const fetchAppointments = () => {
    fetch('/api/appointments')
      .then(res => res.json())
      .then(data => setAppointments(data));
  };

  const fetchServices = () => {
    fetch('/api/services')
      .then(res => res.json())
      .then(data => setServices(data));
  };

  const fetchClients = () => {
    fetch('/api/clients')
      .then(res => res.json())
      .then(data => setClients(data));
  };

  const updateStatus = async (id: number, status: string, notify: boolean = true) => {
    await fetch(`/api/appointments/${id}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, notify })
    });
    setStatusUpdate(null);
    fetchAppointments();
  };

  const handleReschedule = async () => {
    if (!rescheduleTarget || !rescheduleData.date || !rescheduleData.time) return;

    await fetch(`/api/appointments/${rescheduleTarget.id}/reschedule`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        date: rescheduleData.date, 
        time: rescheduleData.time, 
        notify: notifyClient 
      })
    });

    setRescheduleTarget(null);
    setRescheduleData({ date: '', time: '' });
    fetchAppointments();
  };

  const handleSaveService = async (service: Partial<Service>) => {
    if (!service.name || service.price === undefined || service.duration_minutes === undefined) {
      alert('Пожалуйста, заполните все обязательные поля');
      return;
    }

    if (service.duration_minutes <= 0) {
      alert('Длительность услуги должна быть положительным числом');
      return;
    }

    const method = service.id ? 'PUT' : 'POST';
    const url = service.id ? `/api/services/${service.id}` : '/api/services';
    
    await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(service)
    });
    
    setEditingService(null);
    setIsAddingService(false);
    fetchServices();
  };

  const handleDeleteService = async (id: number) => {
    const res = await fetch(`/api/services/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || 'Ошибка при удалении');
      setServiceToDelete(null);
      return;
    }
    setServiceToDelete(null);
    fetchServices();
  };

  const updateLoyalty = async (id: number, points: number) => {
    await fetch(`/api/clients/${id}/loyalty`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points, action: 'set' })
    });
    setEditingLoyalty(null);
    fetchClients();
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const adminPassword = import.meta.env.VITE_ADMIN_PASSWORD || 'admin';
    if (password === adminPassword) {
      setIsAuthenticated(true);
      localStorage.setItem('admin_auth', 'true');
      setLoginError(false);
    } else {
      setLoginError(true);
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem('admin_auth');
  };

  const handleSendBroadcast = async () => {
    if (!broadcastMessage.trim()) return;
    
    setIsSendingBroadcast(true);
    setBroadcastResult(null);
    
    try {
      const response = await fetch('/api/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: broadcastMessage })
      });
      const data = await response.json();
      setBroadcastResult(data);
      if (data.success) {
        setBroadcastMessage('');
      }
    } catch (error) {
      console.error('Broadcast failed:', error);
      setBroadcastResult({ success: false, successCount: 0, failCount: 0 });
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const statusColors = {
    pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    confirmed: 'bg-green-100 text-green-800 border-green-200',
    cancelled: 'bg-red-100 text-red-800 border-red-200',
    completed: 'bg-gray-100 text-gray-800 border-gray-200',
  };

  const statusLabels = {
    pending: 'Ожидает',
    confirmed: 'Подтверждена',
    cancelled: 'Отменена',
    completed: 'Завершена',
  };

  // Analytics calculations
  const analyticsData = useMemo(() => {
    const serviceStats: Record<string, { name: string, count: number, revenue: number }> = {};
    let totalRevenue = 0;
    const clientApptCount: Record<number, number> = {};

    appointments.forEach(appt => {
      const service = services.find(s => s.id === appt.service_id);
      const price = service?.price || 0;

      if (!serviceStats[appt.service_id]) {
        serviceStats[appt.service_id] = { name: appt.service_name, count: 0, revenue: 0 };
      }
      serviceStats[appt.service_id].count++;
      
      if (appt.status === 'completed') {
        serviceStats[appt.service_id].revenue += price;
        totalRevenue += price;
      }

      clientApptCount[appt.client_id] = (clientApptCount[appt.client_id] || 0) + 1;
    });

    const retentionRate = clients.length > 0 
      ? (Object.values(clientApptCount).filter(count => count > 1).length / clients.length) * 100 
      : 0;

    return {
      serviceStats: Object.values(serviceStats),
      totalRevenue,
      retentionRate: Math.round(retentionRate),
      totalAppointments: appointments.length,
      totalClients: clients.length
    };
  }, [appointments, services, clients]);

  // Calendar logic
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentMonth]);

  const filteredClients = useMemo(() => {
    return clients.filter(c => 
      `${c.first_name} ${c.last_name}`.toLowerCase().includes(clientSearch.toLowerCase()) ||
      (c.username && c.username.toLowerCase().includes(clientSearch.toLowerCase())) ||
      (c.phone && c.phone.includes(clientSearch))
    );
  }, [clients, clientSearch]);

  const filteredAppointments = useMemo(() => {
    return appointments.filter(appt => {
      const matchesStatus = filterStatus === 'all' || appt.status === filterStatus;
      const matchesDateStart = !filterDateStart || appt.appointment_date >= filterDateStart;
      const matchesDateEnd = !filterDateEnd || appt.appointment_date <= filterDateEnd;
      return matchesStatus && matchesDateStart && matchesDateEnd;
    });
  }, [appointments, filterStatus, filterDateStart, filterDateEnd]);

  const COLORS = ['#18181b', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8'];

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6 font-sans">
        <div className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-xl p-8 space-y-8">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-zinc-900 rounded-2xl flex items-center justify-center mx-auto text-white mb-4">
              <Lock className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-bold text-zinc-900">NailBot Admin</h1>
            <p className="text-zinc-500 text-sm">Введите пароль для входа в панель управления</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Пароль</label>
              <input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={cn(
                  "w-full px-4 py-3 bg-zinc-50 border rounded-2xl outline-none transition-all",
                  loginError ? "border-red-500 ring-4 ring-red-500/5" : "border-zinc-200 focus:ring-4 focus:ring-zinc-900/5"
                )}
                placeholder="••••••••"
                autoFocus
              />
              {loginError && <p className="text-xs text-red-500 font-medium">Неверный пароль</p>}
            </div>
            <button 
              type="submit"
              className="w-full py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all active:scale-[0.98]"
            >
              Войти
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col md:flex-row font-sans pb-20 md:pb-0">
      {/* Sidebar - Desktop */}
      <aside className="hidden md:flex w-64 bg-white border-r border-zinc-200 flex-col sticky top-0 h-screen z-20">
        <div className="p-6 border-b border-zinc-200">
          <h1 className="text-xl font-bold text-zinc-900 flex items-center gap-2">
            <span className="text-2xl">💅</span> NailBot
          </h1>
        </div>
        <nav className="flex-1 p-4 space-y-1 mt-6">
          <button
            onClick={() => setActiveTab('appointments')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
              activeTab === 'appointments' 
                ? "bg-zinc-100 text-zinc-900" 
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            )}
          >
            <CalendarDays className="w-5 h-5" />
            Записи
          </button>
          <button
            onClick={() => setActiveTab('clients')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
              activeTab === 'clients' 
                ? "bg-zinc-100 text-zinc-900" 
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            )}
          >
            <Users className="w-5 h-5" />
            Клиенты
          </button>
          <button
            onClick={() => setActiveTab('broadcast')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
              activeTab === 'broadcast' 
                ? "bg-zinc-100 text-zinc-900" 
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            )}
          >
            <Megaphone className="w-5 h-5" />
            Рассылка
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
              activeTab === 'analytics' 
                ? "bg-zinc-100 text-zinc-900" 
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            )}
          >
            <BarChart3 className="w-5 h-5" />
            Аналитика
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={cn(
              "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
              activeTab === 'settings' 
                ? "bg-zinc-100 text-zinc-900" 
                : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            )}
          >
            <Settings className="w-5 h-5" />
            Настройки
          </button>
        </nav>
        
        <div className="p-4 border-t border-zinc-200 space-y-4">
          <div className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-lg text-sm",
            botStatus.active ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          )}>
            <div className={cn(
              "w-2 h-2 rounded-full",
              botStatus.active ? "bg-emerald-500" : "bg-red-500"
            )} />
            {botStatus.active ? "Бот активен" : "Бот не настроен"}
          </div>
          
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2 text-red-600 hover:bg-red-50 rounded-xl text-sm font-medium transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Выйти
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-zinc-200 px-2 py-2 flex items-center justify-around z-50">
        <button 
          onClick={() => setActiveTab('appointments')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-colors",
            activeTab === 'appointments' ? "text-zinc-900" : "text-zinc-400"
          )}
        >
          <CalendarDays className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase tracking-tighter">Записи</span>
        </button>
        <button 
          onClick={() => setActiveTab('clients')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-colors",
            activeTab === 'clients' ? "text-zinc-900" : "text-zinc-400"
          )}
        >
          <Users className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase tracking-tighter">Клиенты</span>
        </button>
        <button 
          onClick={() => setActiveTab('broadcast')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-colors",
            activeTab === 'broadcast' ? "text-zinc-900" : "text-zinc-400"
          )}
        >
          <Megaphone className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase tracking-tighter">Рассылка</span>
        </button>
        <button 
          onClick={() => setActiveTab('analytics')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-colors",
            activeTab === 'analytics' ? "text-zinc-900" : "text-zinc-400"
          )}
        >
          <BarChart3 className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase tracking-tighter">Отчеты</span>
        </button>
        <button 
          onClick={() => setActiveTab('settings')}
          className={cn(
            "flex flex-col items-center gap-1 p-2 rounded-xl transition-colors",
            activeTab === 'settings' ? "text-zinc-900" : "text-zinc-400"
          )}
        >
          <Settings className="w-6 h-6" />
          <span className="text-[10px] font-bold uppercase tracking-tighter">Опции</span>
        </button>
      </nav>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        {/* Top Header */}
        <header className="bg-white border-b border-zinc-200 px-6 py-4 sticky top-0 z-10 flex items-center justify-between">
          <div className="flex items-center gap-4">
          </div>
          
          <div className="flex items-center gap-4">
            <div className="relative">
              <button 
                onClick={() => setShowNotifications(!showNotifications)}
                className="p-2 text-zinc-500 hover:bg-zinc-100 rounded-full relative transition-colors"
              >
                <Bell className="w-5 h-5" />
                {notifications.some(n => !n.read) && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full border-2 border-white" />
                )}
              </button>
              
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-zinc-200 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="p-4 border-b border-zinc-100 flex items-center justify-between">
                    <span className="font-bold text-sm">Уведомления</span>
                    <button 
                      onClick={() => setNotifications(prev => prev.map(n => ({ ...n, read: true })))}
                      className="text-xs text-zinc-500 hover:text-zinc-900"
                    >
                      Прочитать все
                    </button>
                  </div>
                  <div className="max-h-96 overflow-auto divide-y divide-zinc-50">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-zinc-400 text-sm">Нет новых уведомлений</div>
                    ) : (
                      notifications.map(n => (
                        <div key={n.id} className={cn("p-4 hover:bg-zinc-50 transition-colors", !n.read && "bg-zinc-50/50")}>
                          <div className="flex gap-3">
                            <div className={cn(
                              "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                              n.type === 'new' ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"
                            )}>
                              {n.type === 'new' ? <Plus className="w-4 h-4" /> : <X className="w-4 h-4" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-zinc-900 leading-snug">{n.message}</p>
                              <p className="text-xs text-zinc-400 mt-1">{format(n.timestamp, 'HH:mm, d MMM', { locale: ru })}</p>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center text-xs font-bold">
              A
            </div>
          </div>
        </header>

        <div className="p-6 md:p-8">
          {activeTab === 'appointments' && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2 bg-zinc-100 p-1 rounded-xl">
                  <button 
                    onClick={() => setViewMode('list')}
                    className={cn(
                      "px-4 py-1.5 text-sm font-medium rounded-lg transition-all",
                      viewMode === 'list' ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"
                    )}
                  >
                    Список
                  </button>
                  <button 
                    onClick={() => setViewMode('calendar')}
                    className={cn(
                      "px-4 py-1.5 text-sm font-medium rounded-lg transition-all",
                      viewMode === 'calendar' ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"
                    )}
                  >
                    Месяц
                  </button>
                  <button 
                    onClick={() => setViewMode('week')}
                    className={cn(
                      "px-4 py-1.5 text-sm font-medium rounded-lg transition-all",
                      viewMode === 'week' ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-900"
                    )}
                  >
                    Неделя
                  </button>
                </div>
                
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 bg-white border border-zinc-200 rounded-xl px-3 py-1.5">
                    <Search className="w-4 h-4 text-zinc-400" />
                    <input 
                      type="date" 
                      onChange={(e) => {
                        if (e.target.value) {
                          setCurrentMonth(new Date(e.target.value));
                        }
                      }}
                      className="text-sm bg-transparent border-none focus:ring-0 p-0"
                    />
                  </div>
                  <select 
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  >
                    <option value="all">Все статусы</option>
                    <option value="pending">Ожидают</option>
                    <option value="confirmed">Подтверждены</option>
                    <option value="cancelled">Отменены</option>
                    <option value="completed">Завершены</option>
                  </select>
                  
                  <div className="flex items-center gap-2 bg-white border border-zinc-200 rounded-xl px-3 py-1.5">
                    <Calendar className="w-4 h-4 text-zinc-400" />
                    <input 
                      type="date" 
                      value={filterDateStart}
                      onChange={(e) => setFilterDateStart(e.target.value)}
                      className="text-sm bg-transparent border-none focus:ring-0 p-0"
                    />
                    <span className="text-zinc-300">—</span>
                    <input 
                      type="date" 
                      value={filterDateEnd}
                      onChange={(e) => setFilterDateEnd(e.target.value)}
                      className="text-sm bg-transparent border-none focus:ring-0 p-0"
                    />
                  </div>
                </div>
              </div>

              {viewMode === 'list' ? (
                <div className="bg-transparent md:bg-white md:border md:border-zinc-200 md:rounded-3xl md:shadow-sm overflow-hidden">
                  {filteredAppointments.length === 0 ? (
                    <div className="p-20 text-center bg-white border border-zinc-200 rounded-[40px] text-zinc-500 flex flex-col items-center">
                      <div className="w-16 h-16 rounded-full bg-zinc-50 flex items-center justify-center mb-4">
                        <Calendar className="w-8 h-8 text-zinc-300" />
                      </div>
                      <p className="text-lg font-bold text-zinc-900">Записей не найдено</p>
                      <p className="text-sm mt-1">Попробуйте изменить параметры фильтрации.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:gap-0 md:divide-y md:divide-zinc-100">
                      {filteredAppointments.map((appt) => (
                        <div key={appt.id} className="p-6 bg-white border border-zinc-200 rounded-[32px] md:rounded-none md:border-none flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-zinc-50/50 transition-colors group shadow-sm md:shadow-none">
                          <div className="flex items-start gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center shrink-0 text-xl group-hover:bg-zinc-900 group-hover:text-white transition-all">
                              {appt.first_name?.[0] || '👤'}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-col md:flex-row md:items-center gap-1 md:gap-2">
                                <h3 className="font-bold text-zinc-900 truncate">
                                  {appt.first_name} {appt.last_name}
                                </h3>
                                {appt.username && <span className="text-sm text-zinc-400 font-normal truncate">@{appt.username}</span>}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500">
                                <span className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 rounded-xl border border-zinc-100">
                                  <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                                  {appt.appointment_date}
                                </span>
                                <span className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 rounded-xl border border-zinc-100">
                                  <Clock className="w-3.5 h-3.5 text-zinc-400" />
                                  {appt.appointment_time}
                                </span>
                                <span className="flex items-center gap-1.5 bg-zinc-900/5 px-2.5 py-1.5 rounded-xl text-zinc-900">
                                  💅 {appt.service_name}
                                </span>
                              </div>
                            </div>
                          </div>
                          
                          <div className="flex items-center justify-between md:justify-end gap-3 pt-4 md:pt-0 border-t md:border-none border-zinc-50">
                            <span className={cn(
                              "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                              statusColors[appt.status]
                            )}>
                              {statusLabels[appt.status]}
                            </span>
                            
                            <div className="flex items-center gap-1">
                              <button 
                                onClick={() => {
                                  setRescheduleTarget(appt);
                                  setRescheduleData({ date: appt.appointment_date, time: appt.appointment_time });
                                }}
                                className="p-2.5 text-zinc-600 bg-zinc-50 md:bg-transparent hover:bg-zinc-100 md:hover:bg-zinc-50 rounded-xl transition-all"
                                title="Перенести"
                              >
                                <Calendar className="w-5 h-5" />
                              </button>
                              {appt.status === 'pending' && (
                                <>
                                  <button 
                                    onClick={() => setStatusUpdate({ id: appt.id, status: 'confirmed' })}
                                    className="p-2.5 text-emerald-600 bg-emerald-50 md:bg-transparent hover:bg-emerald-100 md:hover:bg-emerald-50 rounded-xl transition-all"
                                    title="Подтвердить"
                                  >
                                    <CheckCircle className="w-5 h-5" />
                                  </button>
                                  <button 
                                    onClick={() => setStatusUpdate({ id: appt.id, status: 'cancelled' })}
                                    className="p-2.5 text-red-600 bg-red-50 md:bg-transparent hover:bg-red-100 md:hover:bg-red-50 rounded-xl transition-all"
                                    title="Отменить"
                                  >
                                    <XCircle className="w-5 h-5" />
                                  </button>
                                </>
                              )}
                              {appt.status === 'confirmed' && (
                                <button 
                                  onClick={() => setStatusUpdate({ id: appt.id, status: 'completed' })}
                                  className="px-6 py-2.5 md:px-4 md:py-2 text-xs font-bold bg-zinc-900 text-white hover:bg-zinc-800 rounded-xl transition-all shadow-lg shadow-zinc-100 w-full md:w-auto"
                                >
                                  Завершить
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : viewMode === 'calendar' ? (
                <div className="bg-white border border-zinc-200 rounded-3xl shadow-sm overflow-hidden p-6">
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-xl font-bold text-zinc-900">
                      {format(currentMonth, 'LLLL yyyy', { locale: ru })}
                    </h3>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                        className="p-2 hover:bg-zinc-100 rounded-xl transition-colors"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => setCurrentMonth(new Date())}
                        className="px-3 py-1 text-xs font-bold text-zinc-500 hover:text-zinc-900"
                      >
                        Сегодня
                      </button>
                      <button 
                        onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                        className="p-2 hover:bg-zinc-100 rounded-xl transition-colors"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-px bg-zinc-100 rounded-2xl overflow-hidden border border-zinc-100">
                    {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => (
                      <div key={day} className="bg-zinc-50 py-3 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                        {day}
                      </div>
                    ))}
                    {calendarDays.map((day, idx) => {
                      const dateStr = format(day, 'yyyy-MM-dd');
                      const dayAppts = appointments.filter(a => a.appointment_date === dateStr);
                      const isCurrentMonth = isSameMonth(day, currentMonth);
                      const isToday = isSameDay(day, new Date());

                      return (
                        <div 
                          key={idx} 
                          className={cn(
                            "bg-white min-h-[120px] p-2 transition-colors hover:bg-zinc-50/50",
                            !isCurrentMonth && "bg-zinc-50/30 text-zinc-300"
                          )}
                        >
                          <div className="flex justify-between items-start">
                            <span className={cn(
                              "text-sm font-bold w-7 h-7 flex items-center justify-center rounded-full",
                              isToday ? "bg-zinc-900 text-white" : "text-zinc-900",
                              !isCurrentMonth && "text-zinc-300"
                            )}>
                              {format(day, 'd')}
                            </span>
                            {dayAppts.length > 0 && (
                              <span className="text-[10px] font-bold text-zinc-400 bg-zinc-100 px-1.5 py-0.5 rounded-md">
                                {dayAppts.length}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 space-y-1">
                            {dayAppts.slice(0, 3).map(appt => (
                              <div 
                                key={appt.id} 
                                className={cn(
                                  "text-[10px] p-1.5 rounded-lg border truncate font-medium",
                                  appt.status === 'confirmed' ? "bg-emerald-50 border-emerald-100 text-emerald-700" :
                                  appt.status === 'pending' ? "bg-amber-50 border-amber-100 text-amber-700" :
                                  "bg-zinc-50 border-zinc-100 text-zinc-500"
                                )}
                              >
                                {appt.appointment_time} {appt.first_name}
                              </div>
                            ))}
                            {dayAppts.length > 3 && (
                              <div className="text-[9px] text-zinc-400 text-center font-bold">
                                + еще {dayAppts.length - 3}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-zinc-200 rounded-3xl shadow-sm overflow-hidden p-6">
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-xl font-bold text-zinc-900">
                      Неделя {format(startOfWeek(currentMonth, { weekStartsOn: 1 }), 'd MMM')} — {format(endOfWeek(currentMonth, { weekStartsOn: 1 }), 'd MMM yyyy', { locale: ru })}
                    </h3>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => setCurrentMonth(addDays(currentMonth, -7))}
                        className="p-2 hover:bg-zinc-100 rounded-xl transition-colors"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => setCurrentMonth(new Date())}
                        className="px-3 py-1 text-xs font-bold text-zinc-500 hover:text-zinc-900"
                      >
                        Сегодня
                      </button>
                      <button 
                        onClick={() => setCurrentMonth(addDays(currentMonth, 7))}
                        className="p-2 hover:bg-zinc-100 rounded-xl transition-colors"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-4">
                    {eachDayOfInterval({
                      start: startOfWeek(currentMonth, { weekStartsOn: 1 }),
                      end: endOfWeek(currentMonth, { weekStartsOn: 1 })
                    }).map((day, idx) => {
                      const dateStr = format(day, 'yyyy-MM-dd');
                      const dayAppts = appointments.filter(a => a.appointment_date === dateStr);
                      const isToday = isSameDay(day, new Date());

                      return (
                        <div key={idx} className="space-y-4">
                          <div className="text-center">
                            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">
                              {format(day, 'EEEEEE', { locale: ru })}
                            </p>
                            <span className={cn(
                              "text-lg font-black w-10 h-10 flex items-center justify-center rounded-2xl mx-auto",
                              isToday ? "bg-zinc-900 text-white" : "text-zinc-900 bg-zinc-50"
                            )}>
                              {format(day, 'd')}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {dayAppts.map(appt => (
                              <div 
                                key={appt.id} 
                                className={cn(
                                  "p-3 rounded-2xl border text-xs font-medium shadow-sm transition-all hover:scale-[1.02]",
                                  appt.status === 'confirmed' ? "bg-emerald-50 border-emerald-100 text-emerald-700" :
                                  appt.status === 'pending' ? "bg-amber-50 border-amber-100 text-amber-700" :
                                  "bg-zinc-50 border-zinc-100 text-zinc-500"
                                )}
                              >
                                <div className="flex items-center justify-between mb-1">
                                  <span className="font-bold">{appt.appointment_time}</span>
                                  <div className={cn("w-1.5 h-1.5 rounded-full", 
                                    appt.status === 'confirmed' ? "bg-emerald-500" : 
                                    appt.status === 'pending' ? "bg-amber-500" : "bg-zinc-300"
                                  )} />
                                </div>
                                <p className="truncate">{appt.first_name}</p>
                                <p className="text-[10px] opacity-60 truncate">{appt.service_name}</p>
                              </div>
                            ))}
                            {dayAppts.length === 0 && (
                              <div className="h-20 border border-dashed border-zinc-100 rounded-2xl" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Status Update Confirmation Modal */}
              {statusUpdate && (
                <div className="fixed inset-0 bg-zinc-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200">
                  <div className="bg-white w-full max-w-sm rounded-[32px] shadow-2xl p-8 animate-in zoom-in-95 duration-200">
                    <div className="w-16 h-16 rounded-3xl bg-zinc-100 flex items-center justify-center mb-6">
                      <AlertCircle className="w-8 h-8 text-zinc-900" />
                    </div>
                    <h3 className="text-2xl font-black text-zinc-900 mb-2">Изменить статус?</h3>
                    <p className="text-zinc-500 text-sm leading-relaxed mb-8">
                      Вы собираетесь изменить статус записи на <span className="font-bold text-zinc-900">"{statusLabels[statusUpdate.status as keyof typeof statusLabels]}"</span>. Продолжить?
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <button 
                        onClick={() => setStatusUpdate(null)}
                        className="py-4 text-sm font-bold text-zinc-400 hover:text-zinc-900 transition-colors"
                      >
                        Отмена
                      </button>
                      <button 
                        onClick={() => updateStatus(statusUpdate.id, statusUpdate.status, notifyClient)}
                        className="py-4 bg-zinc-900 text-white text-sm font-bold rounded-2xl hover:bg-zinc-800 transition-all shadow-xl shadow-zinc-200"
                      >
                        Подтвердить
                      </button>
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      <input 
                        type="checkbox" 
                        id="notify-status"
                        checked={notifyClient}
                        onChange={(e) => setNotifyClient(e.target.checked)}
                        className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                      />
                      <label htmlFor="notify-status" className="text-xs text-zinc-500 cursor-pointer">
                        Уведомить клиента в Telegram
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Reschedule Modal */}
              {rescheduleTarget && (
                <div className="fixed inset-0 bg-zinc-900/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200">
                  <div className="bg-white w-full max-w-md rounded-[32px] shadow-2xl p-8 animate-in zoom-in-95 duration-200">
                    <div className="w-16 h-16 rounded-3xl bg-zinc-100 flex items-center justify-center mb-6">
                      <Calendar className="w-8 h-8 text-zinc-900" />
                    </div>
                    <h3 className="text-2xl font-black text-zinc-900 mb-2">Перенос записи</h3>
                    <p className="text-zinc-500 text-sm leading-relaxed mb-6">
                      Выберите новую дату и время для записи клиента <span className="font-bold text-zinc-900">{rescheduleTarget.first_name}</span>.
                    </p>
                    
                    <div className="space-y-4 mb-8">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-2">Дата</label>
                        <input 
                          type="date" 
                          value={rescheduleData.date}
                          onChange={(e) => setRescheduleData(prev => ({ ...prev, date: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-2">Время</label>
                        <select 
                          value={rescheduleData.time}
                          onChange={(e) => setRescheduleData(prev => ({ ...prev, time: e.target.value }))}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                        >
                          {['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'].map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <input 
                          type="checkbox" 
                          id="notify-reschedule"
                          checked={notifyClient}
                          onChange={(e) => setNotifyClient(e.target.checked)}
                          className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                        />
                        <label htmlFor="notify-reschedule" className="text-xs text-zinc-500 cursor-pointer">
                          Уведомить клиента в Telegram
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <button 
                        onClick={() => setRescheduleTarget(null)}
                        className="px-6 py-3 rounded-2xl border border-zinc-200 text-zinc-600 font-bold hover:bg-zinc-50 transition-colors"
                      >
                        Отмена
                      </button>
                      <button 
                        onClick={handleReschedule}
                        className="px-6 py-3 rounded-2xl bg-zinc-900 text-white font-bold hover:bg-zinc-800 transition-colors"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'clients' && (
            <div className="max-w-6xl mx-auto space-y-6">
              <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">База клиентов</h2>
                  <p className="text-sm text-zinc-500 mt-1">Всего зарегистрировано: {clients.length}</p>
                </div>
                
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                  <input 
                    type="text"
                    placeholder="Поиск по имени, телефону..."
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm focus:ring-2 focus:ring-zinc-900/5 outline-none transition-all"
                  />
                </div>
              </header>

              <div className="bg-transparent md:bg-white md:border md:border-zinc-200 md:rounded-3xl md:shadow-sm overflow-hidden">
                {filteredClients.length === 0 ? (
                  <div className="p-20 text-center bg-white border border-zinc-200 rounded-[40px] text-zinc-500 flex flex-col items-center">
                    <div className="w-16 h-16 rounded-full bg-zinc-50 flex items-center justify-center mb-4">
                      <Users className="w-8 h-8 text-zinc-300" />
                    </div>
                    <p className="text-lg font-bold text-zinc-900">Клиенты не найдены</p>
                    <p className="text-sm mt-1">Попробуйте изменить параметры поиска.</p>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-zinc-50/50 border-b border-zinc-100">
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Клиент</th>
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Username</th>
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Телефон</th>
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Telegram ID</th>
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest text-right">Баллы</th>
                            <th className="px-8 py-5 text-[10px] font-bold text-zinc-400 uppercase tracking-widest text-right">Записей</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-50">
                          {filteredClients.map((client) => {
                            const apptCount = appointments.filter(a => a.client_id === client.id).length;
                            return (
                              <tr key={client.id} className="hover:bg-zinc-50/50 transition-colors group">
                                <td className="px-8 py-4">
                                  <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-2xl bg-zinc-100 flex items-center justify-center text-sm font-bold text-zinc-600 group-hover:bg-zinc-900 group-hover:text-white transition-all">
                                      {client.first_name?.[0] || '👤'}
                                    </div>
                                    <span className="font-bold text-zinc-900">
                                      {client.first_name} {client.last_name}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-8 py-4 text-sm text-zinc-500">
                                  {client.username ? (
                                    <a href={`https://t.me/${client.username}`} target="_blank" rel="noreferrer" className="hover:text-zinc-900 underline decoration-zinc-200 underline-offset-4">
                                      @{client.username}
                                    </a>
                                  ) : '—'}
                                </td>
                                <td className="px-8 py-4 text-sm text-zinc-500 font-medium">
                                  {client.phone || '—'}
                                </td>
                                <td className="px-8 py-4 text-xs font-mono text-zinc-300">
                                  {client.telegram_id}
                                </td>
                                <td className="px-8 py-4 text-right">
                                  {editingLoyalty?.id === client.id ? (
                                    <div className="flex items-center justify-end gap-2">
                                      <input 
                                        type="number" 
                                        className="w-20 px-2 py-1 border border-zinc-200 rounded-lg text-sm text-right"
                                        value={editingLoyalty.points}
                                        onChange={(e) => setEditingLoyalty({ ...editingLoyalty, points: parseInt(e.target.value) || 0 })}
                                        autoFocus
                                      />
                                      <button 
                                        onClick={() => updateLoyalty(client.id, editingLoyalty.points)}
                                        className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                                      >
                                        <CheckCircle className="w-4 h-4" />
                                      </button>
                                      <button 
                                        onClick={() => setEditingLoyalty(null)}
                                        className="p-1 text-red-600 hover:bg-red-50 rounded-lg"
                                      >
                                        <XCircle className="w-4 h-4" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-end gap-2 group/points">
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-100">
                                        ✨ {client.loyalty_points || 0}
                                      </span>
                                      <button 
                                        onClick={() => setEditingLoyalty({ id: client.id, points: client.loyalty_points || 0 })}
                                        className="p-1 text-zinc-300 hover:text-zinc-900 opacity-0 group-hover/points:opacity-100 transition-all"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                                <td className="px-8 py-4 text-right">
                                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-zinc-50 text-xs font-bold text-zinc-900">
                                    {apptCount}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden grid grid-cols-1 gap-4">
                      {filteredClients.map((client) => {
                        const apptCount = appointments.filter(a => a.client_id === client.id).length;
                        return (
                          <div key={client.id} className="bg-white border border-zinc-200 rounded-[32px] p-6 shadow-sm space-y-4">
                            <div className="flex items-center gap-4">
                              <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center text-xl font-bold text-zinc-600">
                                {client.first_name?.[0] || '👤'}
                              </div>
                              <div className="flex-1 min-w-0">
                                <h3 className="font-bold text-zinc-900 truncate">
                                  {client.first_name} {client.last_name}
                                </h3>
                                {client.username && <p className="text-xs text-zinc-400 truncate">@{client.username}</p>}
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Баллы</span>
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-100">
                                  ✨ {client.loyalty_points || 0}
                                </span>
                              </div>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-zinc-50">
                              <div>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Телефон</p>
                                <p className="text-xs text-zinc-900 font-medium">{client.phone || '—'}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Записей</p>
                                <p className="text-xs text-zinc-900 font-bold">{apptCount}</p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-4 border-t border-zinc-50">
                              <p className="text-[10px] font-mono text-zinc-300">ID: {client.telegram_id}</p>
                              <button 
                                onClick={() => setEditingLoyalty({ id: client.id, points: client.loyalty_points || 0 })}
                                className="flex items-center gap-2 px-4 py-2 bg-zinc-50 text-zinc-600 text-xs font-bold rounded-xl hover:bg-zinc-100 transition-colors"
                              >
                                <Edit2 className="w-3 h-3" />
                                Баллы
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === 'analytics' && (
            <div className="max-w-6xl mx-auto space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Выручка</span>
                  </div>
                  <div className="text-3xl font-black text-zinc-900">{analyticsData.totalRevenue} <span className="text-sm font-bold text-zinc-400">₽</span></div>
                  <p className="text-xs text-zinc-400 mt-2">За все время (завершенные)</p>
                </div>
                
                <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Записи</span>
                  </div>
                  <div className="text-3xl font-black text-zinc-900">{analyticsData.totalAppointments}</div>
                  <p className="text-xs text-zinc-400 mt-2">Всего создано в системе</p>
                </div>

                <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-2xl bg-purple-50 flex items-center justify-center text-purple-600">
                      <Users className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Клиенты</span>
                  </div>
                  <div className="text-3xl font-black text-zinc-900">{analyticsData.totalClients}</div>
                  <p className="text-xs text-zinc-400 mt-2">Уникальных пользователей</p>
                </div>

                <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Retention</span>
                  </div>
                  <div className="text-3xl font-black text-zinc-900">{analyticsData.retentionRate}%</div>
                  <p className="text-xs text-zinc-400 mt-2">Вернувшиеся клиенты</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm">
                  <h3 className="text-lg font-bold text-zinc-900 mb-8 flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-zinc-400" />
                    Популярность услуг
                  </h3>
                  <div className="h-[300px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsData.serviceStats}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f4f4f5" />
                        <XAxis 
                          dataKey="name" 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 10, fontWeight: 600, fill: '#a1a1aa' }} 
                        />
                        <YAxis 
                          axisLine={false} 
                          tickLine={false} 
                          tick={{ fontSize: 10, fontWeight: 600, fill: '#a1a1aa' }} 
                        />
                        <Tooltip 
                          cursor={{ fill: '#f8fafc' }}
                          contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                        />
                        <Bar dataKey="count" fill="#18181b" radius={[6, 6, 0, 0]} barSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white p-8 rounded-3xl border border-zinc-200 shadow-sm">
                  <h3 className="text-lg font-bold text-zinc-900 mb-8 flex items-center gap-2">
                    <PieChartIcon className="w-5 h-5 text-zinc-400" />
                    Доля в выручке
                  </h3>
                  <div className="h-[300px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analyticsData.serviceStats}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={100}
                          paddingAngle={5}
                          dataKey="revenue"
                        >
                          {analyticsData.serviceStats.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip 
                          contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                        />
                        <Legend verticalAlign="bottom" height={36} iconType="circle" />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'broadcast' && (
            <div className="max-w-4xl mx-auto space-y-8 p-4 md:p-0">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl md:text-3xl font-bold text-zinc-900 tracking-tight">Рассылка акций</h2>
                  <p className="text-xs md:text-sm text-zinc-500 mt-1">Отправьте сообщение всем зарегистрированным клиентам в Telegram</p>
                </div>
                <div className="w-10 h-10 md:w-12 md:h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600">
                  <Megaphone className="w-5 h-5 md:w-6 md:h-6" />
                </div>
              </div>

              <div className="bg-white border border-zinc-200 rounded-3xl p-6 md:p-8 shadow-sm space-y-6">
                <div className="space-y-4">
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider">Текст сообщения</label>
                  <textarea 
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    className="w-full h-48 md:h-64 px-4 md:px-6 py-4 bg-zinc-50 border border-zinc-200 rounded-3xl text-sm focus:ring-4 focus:ring-zinc-900/5 focus:border-zinc-900 outline-none transition-all resize-none"
                    placeholder="Напишите текст акции здесь... Можно использовать HTML теги: <b>жирный</b>, <i>курсив</i>, <code>код</code>."
                  />
                  <div className="flex items-center gap-2 text-[10px] md:text-xs text-zinc-400">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Сообщение будет отправлено {clients.length} клиентам. Пожалуйста, проверьте текст перед отправкой.
                  </div>
                </div>

                {broadcastResult && (
                  <div className={cn(
                    "p-4 rounded-2xl border flex items-center gap-4",
                    broadcastResult.success ? "bg-emerald-50 border-emerald-100 text-emerald-800" : "bg-red-50 border-red-100 text-red-800"
                  )}>
                    {broadcastResult.success ? <CheckCircle className="w-6 h-6 shrink-0" /> : <XCircle className="w-6 h-6 shrink-0" />}
                    <div>
                      <p className="font-bold text-sm">
                        {broadcastResult.success ? 'Рассылка завершена успешно!' : 'Ошибка при выполнении рассылки'}
                      </p>
                      <p className="text-xs opacity-80">
                        Доставлено: {broadcastResult.successCount} | Ошибок: {broadcastResult.failCount}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button 
                    onClick={handleSendBroadcast}
                    disabled={isSendingBroadcast || !broadcastMessage.trim()}
                    className={cn(
                      "w-full md:w-auto px-10 py-4 rounded-2xl font-bold text-white transition-all flex items-center justify-center gap-3 shadow-lg",
                      isSendingBroadcast || !broadcastMessage.trim() 
                        ? "bg-zinc-300 cursor-not-allowed shadow-none" 
                        : "bg-zinc-900 hover:bg-zinc-800 active:scale-95 shadow-zinc-200"
                    )}
                  >
                    {isSendingBroadcast ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Отправка...
                      </>
                    ) : (
                      <>
                        <Megaphone className="w-5 h-5" />
                        Отправить всем
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="bg-zinc-900 rounded-3xl p-6 md:p-8 text-white space-y-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-emerald-400" />
                  Советы по рассылке
                </h3>
                <ul className="space-y-3 text-sm text-zinc-400 list-disc pl-5">
                  <li>Используйте <b>эмодзи</b>, чтобы привлечь внимание к важным частям текста.</li>
                  <li>Добавляйте <b>призыв к действию</b> (например: "Запишитесь прямо сейчас через меню бота!").</li>
                  <li>Не делайте рассылки слишком часто, чтобы клиенты не блокировали бота.</li>
                  <li>Проверьте, что все ссылки (если они есть) работают корректно.</li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
          <div className="max-w-4xl mx-auto space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-3xl font-bold text-zinc-900 tracking-tight">Настройки</h2>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-full text-xs font-semibold border border-emerald-100">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Система активна
              </div>
            </div>
            
            <section className="bg-white border border-zinc-200 rounded-3xl p-8 shadow-sm transition-all hover:shadow-md">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center text-zinc-600 shrink-0">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-semibold text-zinc-900">Telegram Бот</h3>
                  <p className="text-sm text-zinc-500">Конфигурация подключения к мессенджеру</p>
                </div>
              </div>
              
              <div className="space-y-4 max-w-xl">
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Токен доступа</label>
                  <div className="relative">
                    <input 
                      type="password" 
                      value={botStatus.active ? "••••••••••••••••••••••••••••" : ""}
                      disabled
                      className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-500 text-sm font-mono"
                      placeholder="Токен не задан"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {botStatus.active ? (
                        <CheckCircle className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <AlertCircle className="w-5 h-5 text-amber-500" />
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-400 mt-3 leading-relaxed">
                    Токен безопасности используется для авторизации бота в Telegram API. Изменение токена требует перезапуска сервера.
                  </p>
                </div>
              </div>
            </section>

            <section className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-2xl font-bold text-zinc-900 tracking-tight">Услуги и Прайс-лист</h3>
                  <p className="text-sm text-zinc-500 mt-1">Управляйте списком услуг, которые видят ваши клиенты в боте</p>
                </div>
                <button 
                  onClick={() => setIsAddingService(true)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-zinc-900 text-white text-sm font-bold rounded-2xl hover:bg-zinc-800 transition-all active:scale-95 shadow-lg shadow-zinc-200"
                >
                  <Plus className="w-4 h-4" />
                  Новая услуга
                </button>
              </div>

              {(isAddingService || editingService) && (
                <div className="p-8 border-2 border-zinc-900 rounded-3xl bg-white shadow-2xl space-y-6 relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-zinc-900" />
                  <div className="flex items-center justify-between">
                    <h4 className="text-lg font-bold text-zinc-900">
                      {isAddingService ? 'Создание новой услуги' : 'Редактирование услуги'}
                    </h4>
                    <button 
                      onClick={() => { setEditingService(null); setIsAddingService(false); }}
                      className="p-2 hover:bg-zinc-100 rounded-full transition-colors"
                    >
                      <X className="w-5 h-5 text-zinc-400" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Название услуги</label>
                      <input 
                        type="text"
                        value={editingService?.name || ''}
                        onChange={(e) => setEditingService({ ...(editingService || {}), name: e.target.value })}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 outline-none transition-all"
                        placeholder="Например: Маникюр + Гель-лак"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Стоимость (₽)</label>
                      <input 
                        type="number"
                        value={editingService?.price || ''}
                        onChange={(e) => setEditingService({ ...(editingService || {}), price: parseInt(e.target.value) })}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 outline-none transition-all"
                        placeholder="2000"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Длительность (мин)</label>
                      <div className="relative">
                        <input 
                          type="number"
                          min="1"
                          value={editingService?.duration_minutes || ''}
                          onChange={(e) => setEditingService({ ...(editingService || {}), duration_minutes: parseInt(e.target.value) })}
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 outline-none transition-all"
                          placeholder="90"
                        />
                        <Clock className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-300" />
                      </div>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Описание</label>
                      <input 
                        type="text"
                        value={editingService?.description || ''}
                        onChange={(e) => setEditingService({ ...(editingService || {}), description: e.target.value })}
                        className="w-full px-4 py-3 bg-zinc-50 border border-zinc-200 rounded-xl text-sm focus:ring-2 focus:ring-zinc-900/5 focus:border-zinc-900 outline-none transition-all"
                        placeholder="Краткое описание процедуры и материалов"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-4 border-t border-zinc-100">
                    <button 
                      onClick={() => { setEditingService(null); setIsAddingService(false); }}
                      className="px-6 py-2.5 text-sm font-bold text-zinc-500 hover:text-zinc-900 transition-colors"
                    >
                      Отмена
                    </button>
                    <button 
                      onClick={() => handleSaveService(editingService || {})}
                      className="px-8 py-2.5 bg-zinc-900 text-white text-sm font-bold rounded-xl hover:bg-zinc-800 transition-all shadow-lg shadow-zinc-200 flex items-center gap-2"
                    >
                      <Save className="w-4 h-4" />
                      Сохранить изменения
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {services.map((service) => (
                  <div 
                    key={service.id} 
                    className="group bg-white border border-zinc-200 rounded-3xl p-6 hover:border-zinc-900 transition-all hover:shadow-xl hover:shadow-zinc-100 relative overflow-hidden"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <div className="w-12 h-12 rounded-2xl bg-zinc-50 flex items-center justify-center text-2xl group-hover:bg-zinc-900 group-hover:text-white transition-colors">
                        💅
                      </div>
                      <div className="flex items-center gap-1">
                        <button 
                          onClick={() => setEditingService(service)}
                          className="p-2.5 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl transition-all"
                          title="Редактировать"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setServiceToDelete(service.id)}
                          className="p-2.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                          title="Удалить"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xl font-bold text-zinc-900 tracking-tight">{service.name}</h4>
                      <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2 min-h-[2.5rem]">
                        {service.description || 'Описание не заполнено'}
                      </p>
                    </div>

                    <div className="mt-6 pt-6 border-t border-zinc-50 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-400 uppercase tracking-widest">
                          <Clock className="w-3.5 h-3.5" />
                          {service.duration_minutes} мин
                        </div>
                      </div>
                      <div className="text-2xl font-black text-zinc-900 tracking-tighter">
                        {service.price} <span className="text-sm font-bold text-zinc-400">₽</span>
                      </div>
                    </div>

                    {/* Delete Confirmation Overlay */}
                    {serviceToDelete === service.id && (
                      <div className="absolute inset-0 bg-white/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in duration-200 z-10">
                        <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-600 mb-4">
                          <Trash2 className="w-6 h-6" />
                        </div>
                        <h5 className="font-bold text-zinc-900 mb-1">Удалить услугу?</h5>
                        <p className="text-xs text-zinc-500 mb-6 px-4">Это действие нельзя будет отменить. Вы уверены?</p>
                        <div className="flex gap-2 w-full">
                          <button 
                            onClick={() => setServiceToDelete(null)}
                            className="flex-1 py-2.5 text-sm font-bold text-zinc-500 hover:bg-zinc-100 rounded-xl transition-colors"
                          >
                            Отмена
                          </button>
                          <button 
                            onClick={() => handleDeleteService(service.id)}
                            className="flex-1 py-2.5 text-sm font-bold bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors shadow-lg shadow-red-100"
                          >
                            Удалить
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {services.length === 0 && (
                  <div className="md:col-span-2 p-12 border-2 border-dashed border-zinc-200 rounded-3xl text-center">
                    <div className="w-16 h-16 rounded-full bg-zinc-50 flex items-center justify-center mx-auto mb-4 text-zinc-300">
                      <Plus className="w-8 h-8" />
                    </div>
                    <h4 className="text-lg font-bold text-zinc-900">Список услуг пуст</h4>
                    <p className="text-sm text-zinc-500 mt-1">Добавьте свою первую услугу, чтобы клиенты могли записаться</p>
                    <button 
                      onClick={() => setIsAddingService(true)}
                      className="mt-6 px-6 py-2.5 bg-zinc-900 text-white text-sm font-bold rounded-xl hover:bg-zinc-800 transition-all"
                    >
                      Добавить услугу
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
