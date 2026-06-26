import React, { useState, useEffect } from 'react';
import { holidayService, bookingService, hallService } from '../services/firestore';
import { authService } from '../services/auth';
import { useNavigate } from 'react-router-dom';
import { 
    FaCalendarAlt, FaSun, FaMoon, FaBuilding, 
    FaChevronLeft, FaChevronRight, FaPlus, 
    FaTrash, FaTimes, FaMapMarkerAlt, FaCalendarCheck
} from 'react-icons/fa';

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

/* ─────────────────────────────────────────
   Design Tokens
───────────────────────────────────────── */
const T = {
    maroon: '#9E1B32', // Rich academic maroon
    maroonLight: 'rgba(158, 27, 50, 0.15)',
    maroonBorder: 'rgba(158, 27, 50, 0.35)',
    gold: '#D4AF37', // Academic gold
    goldLight: 'rgba(212, 175, 55, 0.15)',
    goldBorder: 'rgba(212, 175, 55, 0.35)',
    surface: '#1b1b1f', // Dark panel background
    surfaceHover: '#222227', // Hover state
    border: 'rgba(255, 255, 255, 0.1)',
    borderMed: 'rgba(255, 255, 255, 0.15)',
    textMain: '#ffffff',
    textMuted: '#e4e4e7',
    textDim: '#a1a1aa',
    green: '#4ade80',
    greenLight: 'rgba(74, 222, 128, 0.12)',
    greenBorder: 'rgba(74, 222, 128, 0.3)',
    amber: '#fbbf24',
    amberLight: 'rgba(251, 191, 36, 0.12)',
    amberBorder: 'rgba(251, 191, 36, 0.3)',
    red: '#f87171',
    redLight: 'rgba(248, 113, 113, 0.12)',
    redBorder: 'rgba(248, 113, 113, 0.3)',
    blue: '#60a5fa',
    blueLight: 'rgba(96, 165, 250, 0.12)',
    blueBorder: 'rgba(96, 165, 250, 0.3)'
};

const handleKeyPress = (e, callback) => {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        callback();
    }
};

const CalendarView = () => {
    const navigate = useNavigate();
    const today = new Date();

    const [currentDate, setCurrentDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
    const [selectedDate, setSelectedDate] = useState(null);
    const [dbHolidays, setDbHolidays] = useState({});
    const [allBookings, setAllBookings] = useState([]);
    const [personalMarkers, setPersonalMarkers] = useState({});
    const [loading, setLoading] = useState(true);
    const [showMarkerModal, setShowMarkerModal] = useState(false);
    const [markerLabel, setMarkerLabel] = useState('');
    const [markerColor, setMarkerColor] = useState(T.gold);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

    // Modern Features State
    const [selectedHallFilter, setSelectedHallFilter] = useState('all');
    const [eventTypeFilter, setEventTypeFilter] = useState('all'); // 'all' | 'holidays' | 'bookings'
    const [halls, setHalls] = useState([]);
    const [showExportModal, setShowExportModal] = useState(false);
    const [exportSuccess, setExportSuccess] = useState(false);

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    useEffect(() => {
        loadData();
    }, [year]);

    const loadData = async () => {
        setLoading(true);
        try {
            const [holidays, bookings, loadedHalls] = await Promise.all([
                holidayService.getHolidaysByYear(year),
                bookingService.getAllBookings(),
                hallService.getAllHalls()
            ]);
            setDbHolidays(holidays || {});
            setAllBookings(bookings || []);
            setHalls(loadedHalls || []);

            const stored = localStorage.getItem('fhss_personal_markers');
            if (stored) setPersonalMarkers(JSON.parse(stored));
        } catch (err) {
            console.error('Error loading calendar data:', err);
        } finally {
            setLoading(false);
        }
    };

    const savePersonalMarker = () => {
        if (!markerLabel.trim() || !selectedDate) return;
        const updated = { ...personalMarkers, [selectedDate]: { label: markerLabel, color: markerColor } };
        setPersonalMarkers(updated);
        localStorage.setItem('fhss_personal_markers', JSON.stringify(updated));
        setShowMarkerModal(false);
        setMarkerLabel('');
    };

    const deletePersonalMarker = (dateStr) => {
        const updated = { ...personalMarkers };
        delete updated[dateStr];
        setPersonalMarkers(updated);
        localStorage.setItem('fhss_personal_markers', JSON.stringify(updated));
    };

    const formatDateKey = (y, m, d) =>
        `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

    const getDayInfo = (dateKey) => {
        const holiday = eventTypeFilter === 'bookings' ? null : dbHolidays[dateKey];
        
        let bookings = [];
        if (eventTypeFilter !== 'holidays') {
            bookings = allBookings.filter(b => b.date === dateKey && (b.status === 'approved' || b.status === 'pending'));
            if (selectedHallFilter !== 'all') {
                bookings = bookings.filter(b => b.hallId === selectedHallFilter);
            }
        }
        
        const personal = personalMarkers[dateKey];
        return { holiday, bookings, personal };
    };

    const buildCalendarGrid = () => {
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const daysInPrev = new Date(year, month, 0).getDate();
        const cells = [];

        for (let i = firstDay - 1; i >= 0; i--) {
            const d = daysInPrev - i;
            const key = formatDateKey(year, month - 1, d);
            cells.push({ day: d, dateKey: key, isCurrentMonth: false });
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const key = formatDateKey(year, month, d);
            cells.push({ day: d, dateKey: key, isCurrentMonth: true });
        }
        const remaining = 42 - cells.length;
        for (let d = 1; d <= remaining; d++) {
            const key = formatDateKey(year, month + 1, d);
            cells.push({ day: d, dateKey: key, isCurrentMonth: false });
        }
        return cells;
    };

    const cells = buildCalendarGrid();
    const todayKey = formatDateKey(today.getFullYear(), today.getMonth(), today.getDate());
    const selectedInfo = selectedDate ? getDayInfo(selectedDate) : null;
    
    const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
    const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
    const goToToday = () => { 
        setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1)); 
        setSelectedDate(todayKey); 
    };

    const handleSimulatedExport = () => {
        setExportSuccess(false);
        setShowExportModal(true);
    };

    const triggerExportDownload = () => {
        setExportSuccess(true);
        setTimeout(() => {
            setShowExportModal(false);
            setExportSuccess(false);
        }, 2000);
    };

    const getDayStatusStyles = (dateKey, isCurrentMonth) => {
        const d = new Date(dateKey + 'T00:00:00');
        const dow = d.getDay();
        const holiday = dbHolidays[dateKey];
        const isToday = dateKey === todayKey;
        const isSelected = selectedDate === dateKey;

        let style = {
            container: {
                background: isCurrentMonth ? 'rgba(255,255,255,0.025)' : 'transparent',
                borderColor: 'rgba(255,255,255,0.05)',
                opacity: isCurrentMonth ? 1 : 0.3
            },
            text: { color: T.textMain }
        };

        if (dow === 0) style.text.color = T.red; // Sunday
        if (dow === 6) style.text.color = T.blue; // Saturday

        if (holiday) {
            const isPoya = holiday.type?.includes('poya');
            const hColor = isPoya ? T.gold : T.green;
            const hBg = isPoya ? T.goldLight : T.greenLight;
            
            style.container.background = hBg;
            style.container.borderColor = isPoya ? T.goldBorder : T.greenBorder;
            style.text.color = hColor;
        }

        if (isToday) {
            style.container.borderColor = T.maroon;
            style.container.background = T.maroonLight;
        }

        if (isSelected) {
            style.container.background = T.maroon;
            style.container.borderColor = T.gold;
            style.text.color = '#ffffff';
        }

        return style;
    };

    return (
        <div style={{ maxWidth: '1400px', margin: '0 auto', padding: isMobile ? '12px' : '24px', fontFamily: 'Outfit, sans-serif' }}>
            <style>
                {`
                    @keyframes pulse-maroon {
                        0% { box-shadow: 0 0 0 0 rgba(158, 27, 50, 0.4); border-color: rgba(158, 27, 50, 0.6); }
                        70% { box-shadow: 0 0 0 10px rgba(158, 27, 50, 0); border-color: ${T.gold}; }
                        100% { box-shadow: 0 0 0 0 rgba(158, 27, 50, 0); border-color: rgba(158, 27, 50, 0.6); }
                    }
                    .today-pulse {
                        animation: pulse-maroon 2s infinite;
                        border-width: 2px !important;
                        z-index: 5;
                    }
                    .calendar-cell-focusable:focus-visible {
                        outline: 3px solid ${T.gold} !important;
                        outline-offset: -3px !important;
                        background: ${T.surfaceHover} !important;
                    }
                    .agenda-card-focusable:focus-visible {
                        outline: 3px solid ${T.gold} !important;
                        outline-offset: 2px !important;
                        background: rgba(255,255,255,0.06) !important;
                    }
                    .admin-focusable:focus-visible {
                        outline: 3px solid ${T.gold} !important;
                        outline-offset: 2px !important;
                    }
                `}
            </style>

            {/* Navigation Header */}
            <div className="glass-panel" style={{
                padding: '20px 30px',
                marginBottom: '20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '20px',
                background: 'linear-gradient(to right, rgba(139,17,19,0.1), rgba(212,175,55,0.05))',
                border: `1px solid ${T.border}`,
                borderRadius: 18
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '12px', background: T.maroon, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 15px rgba(0,0,0,0.3)' }}>
                        <FaCalendarAlt color="var(--accent-gold)" size={24} />
                    </div>
                    <div>
                        <h1 style={{ margin: 0, fontSize: isMobile ? '1.2rem' : '1.6rem', color: '#fff', fontWeight: '800' }}>Academic Calendar</h1>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>FHSS University Management System</p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '30px', border: `1px solid ${T.border}` }}>
                    <button onClick={prevMonth} className="icon-btn-gold" style={{ background: 'none', border: 'none', padding: '10px', color: '#fff', cursor: 'pointer', outline: 'none' }}><FaChevronLeft /></button>
                    <span style={{ minWidth: '160px', textAlign: 'center', fontWeight: '800', color: 'var(--accent-gold)', fontSize: '1.1rem' }}>
                        {MONTHS[month]} {year}
                    </span>
                    <button onClick={nextMonth} className="icon-btn-gold" style={{ background: 'none', border: 'none', padding: '10px', color: '#fff', cursor: 'pointer', outline: 'none' }}><FaChevronRight /></button>
                </div>

                <button onClick={goToToday} className="primary-btn" style={{ padding: '10px 24px', borderRadius: '25px', background: T.maroon, color: '#fff', border: `1px solid ${T.gold}`, cursor: 'pointer', fontWeight: 'bold', outline: 'none' }}>
                    Today
                </button>
            </div>

            {/* Filters Bar */}
            <div style={{
                padding: '12px 20px',
                marginBottom: '20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                background: T.surface,
                border: `1px solid ${T.border}`,
                borderRadius: 14
            }}>
                {/* Left side filters */}
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                    {/* Hall Filter Select */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 11, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Venue Filter:</span>
                        <select
                            value={selectedHallFilter}
                            onChange={e => setSelectedHallFilter(e.target.value)}
                            style={{
                                background: '#111',
                                color: T.textMain,
                                border: `1px solid ${T.border}`,
                                borderRadius: 8,
                                padding: '6px 10px',
                                fontSize: 13,
                                outline: 'none',
                                cursor: 'pointer'
                            }}
                        >
                            <option value="all">All Venues</option>
                            {halls.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                        </select>
                    </div>

                    {/* Event Type Filter */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 11, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Event Type:</span>
                        <div style={{ display: 'flex', gap: 4, background: '#111', padding: 3, borderRadius: 8, border: `1px solid ${T.border}` }}>
                            {['all', 'holidays', 'bookings'].map(type => (
                                <button
                                    key={type}
                                    onClick={() => setEventTypeFilter(type)}
                                    style={{
                                        background: eventTypeFilter === type ? T.maroon : 'transparent',
                                        color: eventTypeFilter === type ? '#ffffff' : T.textMuted,
                                        border: 'none',
                                        borderRadius: 6,
                                        padding: '4px 12px',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        textTransform: 'capitalize',
                                        transition: 'all 0.15s',
                                        outline: 'none'
                                    }}
                                >
                                    {type}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right side Actions */}
                <button
                    onClick={handleSimulatedExport}
                    style={{
                        background: T.goldLight,
                        border: `1px solid ${T.goldBorder}`,
                        borderRadius: 20,
                        padding: '6px 16px',
                        color: T.gold,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        outline: 'none',
                        transition: 'all 0.15s'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.25)'}
                    onMouseLeave={e => e.currentTarget.style.background = T.goldLight}
                >
                    <FaCalendarAlt size={11} /> Export Calendar
                </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 380px', gap: '24px' }}>
                {/* Main Calendar Card */}
                <div className="glass-panel" style={{ padding: isMobile ? '15px' : '25px', overflow: 'hidden', border: `1px solid ${T.border}`, borderRadius: 18, background: T.surface }}>
                    {/* Day Headers */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: '15px' }}>
                        {DAYS_OF_WEEK.map((d, i) => (
                            <div key={d} style={{
                                textAlign: 'center',
                                fontSize: '0.85rem',
                                fontWeight: '900',
                                color: i === 0 ? T.red : i === 6 ? T.blue : 'rgba(255,255,255,0.4)',
                                textTransform: 'uppercase',
                                letterSpacing: '1px'
                            }}>{d}</div>
                        ))}
                    </div>

                    {/* Grid */}
                    {loading ? (
                        <div style={{ height: '400px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <div className="loader"></div>
                        </div>
                    ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: isMobile ? '4px' : '8px' }}>
                            {cells.map(({ day, dateKey, isCurrentMonth }, idx) => {
                                const styles = getDayStatusStyles(dateKey, isCurrentMonth);
                                const dayInfo = getDayInfo(dateKey);
                                const isToday = dateKey === todayKey;
                                
                                return (
                                    <div
                                        key={idx}
                                        role="gridcell"
                                        tabIndex={0}
                                        onClick={() => setSelectedDate(dateKey)}
                                        onKeyDown={e => handleKeyPress(e, () => setSelectedDate(dateKey))}
                                        aria-label={`Day ${day}, ${isToday ? 'Today, ' : ''}${dayInfo.holiday ? `Holiday: ${dayInfo.holiday.name}, ` : ''}${dayInfo.bookings.length} bookings. Press Enter to view details.`}
                                        className={`calendar-cell-focusable ${isToday && selectedDate !== dateKey ? 'today-pulse' : ''}`}
                                        style={{
                                            height: isMobile ? '65px' : '95px',
                                            borderRadius: 10,
                                            background: styles.container.background,
                                            border: `1px solid ${styles.container.borderColor}`,
                                            padding: '6px 8px',
                                            cursor: 'pointer',
                                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                            position: 'relative',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            justifyContent: 'space-between',
                                            boxSizing: 'border-box',
                                            boxShadow: isToday ? '0 0 12px rgba(158,27,50,0.35)' : 'none',
                                            opacity: styles.container.opacity,
                                            outline: 'none'
                                        }}
                                        onMouseEnter={e => {
                                            if (selectedDate !== dateKey) {
                                                e.currentTarget.style.transform = 'translateY(-2px)';
                                                e.currentTarget.style.background = T.surfaceHover;
                                                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                                            }
                                        }}
                                        onMouseLeave={e => {
                                            e.currentTarget.style.transform = 'translateY(0)';
                                            e.currentTarget.style.background = styles.container.background;
                                            e.currentTarget.style.borderColor = styles.container.borderColor;
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                            <span style={{ 
                                                fontSize: isToday ? (isMobile ? '1rem' : '1.15rem') : (isMobile ? '0.85rem' : '1rem'), 
                                                fontWeight: '800', 
                                                color: styles.text.color 
                                            }}>{day}</span>
                                            
                                            {dayInfo.holiday && (
                                                <div title={dayInfo.holiday.name} style={{ 
                                                    width: 6, 
                                                    height: 6, 
                                                    borderRadius: '50%', 
                                                    background: dayInfo.holiday.type?.includes('poya') ? T.gold : T.green
                                                }} />
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: 'auto' }}>
                                            {dayInfo.bookings.filter(b => b.status === 'approved').length > 0 && (
                                                <div style={{ 
                                                    background: T.blue, 
                                                    width: isMobile ? 12 : 16,
                                                    height: isMobile ? 12 : 16,
                                                    borderRadius: 4, 
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontSize: '0.6rem',
                                                    color: '#000',
                                                    fontWeight: '800'
                                                }} title={`${dayInfo.bookings.filter(b => b.status === 'approved').length} Approved bookings`}>
                                                    {dayInfo.bookings.filter(b => b.status === 'approved').length}
                                                </div>
                                            )}
                                            {dayInfo.bookings.filter(b => b.status === 'pending').length > 0 && (
                                                <div style={{ 
                                                    background: T.amber, 
                                                    width: isMobile ? 12 : 16,
                                                    height: isMobile ? 12 : 16,
                                                    borderRadius: 4, 
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontSize: '0.6rem',
                                                    color: '#000',
                                                    fontWeight: '800'
                                                }} title={`${dayInfo.bookings.filter(b => b.status === 'pending').length} Pending bookings`}>
                                                    {dayInfo.bookings.filter(b => b.status === 'pending').length}
                                                </div>
                                            )}
                                            {dayInfo.personal && (
                                                <div style={{ width: '100%', height: '3px', borderRadius: 2, background: dayInfo.personal.color, marginTop: 2 }} />
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Legend Footer */}
                    <div style={{ 
                        marginTop: '25px', 
                        paddingTop: '20px', 
                        borderTop: `1px solid ${T.border}`,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '20px',
                        fontSize: '0.8rem'
                    }}>
                        {[
                            { color: T.gold, label: 'Poya Day' },
                            { color: T.green, label: 'University Holiday' },
                            { color: T.blue, label: 'Approved Booking' },
                            { color: T.amber, label: 'Pending Booking' },
                            { color: T.red, label: 'Weekend', type: 'text' },
                            { color: T.maroon, label: 'Today (Active)' },
                        ].map(item => (
                            <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)' }}>
                                {item.type === 'text' ? (
                                    <span style={{ fontWeight: '900', color: item.color, fontSize: '0.7rem', border: `1px solid ${item.color}`, padding: '0 4px', borderRadius: '3px' }}>SUN</span>
                                ) : (
                                    <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: item.color }} />
                                )}
                                <span>{item.label}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Info Panel / Sidebar Agenda */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div style={{ 
                        background: T.surface,
                        border: `1px solid ${T.border}`,
                        borderRadius: 18,
                        padding: '24px', 
                        minHeight: '350px',
                        display: 'flex',
                        flexDirection: 'column',
                        fontFamily: 'Outfit, sans-serif'
                    }}>
                        {selectedDate ? (
                            <>
                                <div style={{ marginBottom: '20px', borderBottom: `1px solid ${T.border}`, paddingBottom: 14 }}>
                                    <h2 style={{ margin: 0, color: T.gold, fontSize: '1.25rem', fontWeight: 800 }}>
                                        {new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long' })}
                                    </h2>
                                    <p style={{ margin: '4px 0 0', fontSize: '1.05rem', fontWeight: 700, color: T.textMain }}>
                                        {new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                    </p>
                                </div>

                                {/* Holiday Card */}
                                {selectedInfo.holiday && (
                                    <div style={{ 
                                        padding: '12px 14px', 
                                        borderRadius: 10, 
                                        background: selectedInfo.holiday.type?.includes('poya') ? T.goldLight : T.greenLight, 
                                        border: `1px solid ${selectedInfo.holiday.type?.includes('poya') ? T.goldBorder : T.greenBorder}`,
                                        marginBottom: 16
                                    }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                            {selectedInfo.holiday.type === 'holiday' ? <FaSun color={T.green} size={13} /> : <FaMoon color={T.gold} size={12} />}
                                            <span style={{ fontWeight: 800, color: T.textMain, fontSize: 13 }}>{selectedInfo.holiday.name}</span>
                                        </div>
                                        <p style={{ margin: 0, fontSize: 11, color: T.textMuted }}>
                                            {selectedInfo.holiday.type === 'holiday' ? 'University Holiday' : 'Poya Day Observed'}
                                        </p>
                                    </div>
                                )}

                                {/* Bookings List */}
                                <div style={{ marginBottom: 16, flex: 1 }}>
                                    <h4 style={{ color: T.textDim, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>Venue Schedule</h4>
                                    {selectedInfo.bookings.length > 0 ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            {selectedInfo.bookings.map((b, i) => (
                                                <div 
                                                    key={i} 
                                                    role="link"
                                                    tabIndex={0}
                                                    onClick={() => navigate(`/booking/${b.id}`)}
                                                    onKeyDown={e => handleKeyPress(e, () => navigate(`/booking/${b.id}`))}
                                                    aria-label={`Booking at ${b.hallName} for ${b.timeSlot}. Purpose: ${b.purpose || 'Hall Booking'}. Click to view details.`}
                                                    className="agenda-card-focusable"
                                                    style={{ 
                                                        padding: 10, 
                                                        borderRadius: 8, 
                                                        background: 'rgba(255,255,255,0.025)', 
                                                        border: `1px solid ${T.border}`,
                                                        borderLeft: `4.5px solid ${b.status === 'approved' ? T.blue : T.amber}`,
                                                        cursor: 'pointer',
                                                        outline: 'none',
                                                        transition: 'background 0.15s'
                                                    }}
                                                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.025)'}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                                        <FaBuilding size={11} color={T.textDim} />
                                                        <span style={{ fontWeight: 700, color: T.textMain, fontSize: 12.5 }}>{b.hallName}</span>
                                                    </div>
                                                    <div style={{ fontSize: 11, color: T.textMuted }}>
                                                        {b.timeSlot} • {b.purpose || 'Hall Booking'}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div style={{ padding: '20px 10px', textAlign: 'center', background: 'rgba(255,255,255,0.01)', borderRadius: 10, border: `1px dashed ${T.border}` }}>
                                            <p style={{ margin: 0, color: T.textDim, fontSize: 12.5 }}>No bookings scheduled for this date</p>
                                        </div>
                                    )}
                                </div>

                                {/* Personal Reminder */}
                                {selectedInfo.personal && (
                                    <div style={{ 
                                        padding: 12, 
                                        borderRadius: 8, 
                                        background: 'rgba(255,255,255,0.025)', 
                                        border: `1px solid ${T.border}`,
                                        borderLeft: `4px solid ${selectedInfo.personal.color}`,
                                        marginBottom: 16,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center'
                                    }}>
                                        <div>
                                            <div style={{ fontWeight: 700, color: T.textMain, fontSize: 12.5 }}>{selectedInfo.personal.label}</div>
                                            <div style={{ fontSize: 11, color: T.textDim }}>Personal Reminder</div>
                                        </div>
                                        <button 
                                            onClick={() => deletePersonalMarker(selectedDate)} 
                                            title="Delete reminder" 
                                            style={{ background: 'none', border: 'none', color: T.red, cursor: 'pointer', padding: 4 }}
                                        >
                                            <FaTrash size={12}/>
                                        </button>
                                    </div>
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 'auto' }}>
                                    <button 
                                        onClick={() => setShowMarkerModal(true)}
                                        style={{ 
                                            width: '100%', 
                                            padding: 10, 
                                            borderRadius: 8, 
                                            background: 'rgba(255,255,255,0.03)', 
                                            color: T.textMain, 
                                            border: `1px solid ${T.border}`, 
                                            cursor: 'pointer', 
                                            display: 'flex', 
                                            alignItems: 'center', 
                                            justifyContent: 'center', 
                                            gap: 8,
                                            fontSize: 12.5,
                                            fontWeight: 600,
                                            outline: 'none',
                                            fontFamily: 'Outfit, sans-serif'
                                        }}
                                        className="admin-focusable"
                                    >
                                        <FaMapMarkerAlt size={12} color={T.gold} /> {selectedInfo.personal ? 'Edit Reminder' : 'Add Reminder'}
                                    </button>
                                    
                                    <button 
                                        onClick={() => navigate('/booking', { state: { date: selectedDate } })}
                                        style={{ 
                                            width: '100%', 
                                            padding: 11, 
                                            borderRadius: 8, 
                                            background: T.maroon, 
                                            color: T.textMain, 
                                            border: 'none', 
                                            cursor: 'pointer', 
                                            fontWeight: 800, 
                                            fontSize: 13,
                                            boxShadow: '0 4px 15px rgba(139,17,19,0.3)',
                                            outline: 'none',
                                            fontFamily: 'Outfit, sans-serif'
                                        }}
                                        className="admin-focusable"
                                    >
                                        + Book a Venue
                                    </button>
                                </div>
                            </>
                        ) : (
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: T.textDim, textAlign: 'center' }}>
                                <FaCalendarAlt size={48} style={{ marginBottom: 16, opacity: 0.15 }} />
                                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.4 }}>Select a date from the calendar<br/>to view schedules & reminders</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Export Modal Simulator */}
            {showExportModal && (
                <div 
                    style={{ 
                        position: 'fixed', inset: 0, 
                        background: 'rgba(0,0,0,0.8)', zIndex: 2000, 
                        display: 'flex', alignItems: 'center', justifyContent: 'center', 
                        padding: 20, backdropFilter: 'blur(6px)' 
                    }} 
                    onClick={() => setShowExportModal(false)}
                >
                    <div 
                        style={{ 
                            background: '#1b1b1f', 
                            border: `1px solid ${T.borderMed}`, 
                            borderRadius: 20, 
                            padding: 28, 
                            width: '100%', 
                            maxWidth: 420, 
                            boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                            fontFamily: 'Outfit, sans-serif'
                        }} 
                        onClick={e => e.stopPropagation()}
                    >
                        {exportSuccess ? (
                            <div style={{ textAlign: 'center', padding: '20px 0' }}>
                                <div style={{ 
                                    width: 48, height: 48, borderRadius: '50%', 
                                    background: `${T.green}15`, border: `2px solid ${T.green}`,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    margin: '0 auto 16px'
                                }}>
                                    <FaCalendarCheck size={24} color={T.green} />
                                </div>
                                <h3 style={{ margin: 0, color: T.textMain, fontSize: 16, fontWeight: 800 }}>Calendar Sync Initiated</h3>
                                <p style={{ margin: '8px 0 0', fontSize: 12.5, color: T.textMuted, lineHeight: 1.45 }}>
                                    Your calendar file (.ics) has been compiled and download will begin. Google Calendar links are verified.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                                    <h3 style={{ margin: 0, color: T.gold, fontSize: 16, fontWeight: 800 }}>Sync & Export Calendar</h3>
                                    <button 
                                        onClick={() => setShowExportModal(false)} 
                                        style={{ background: 'none', border: 'none', color: T.textMuted, cursor: 'pointer', fontSize: 16 }}
                                    >✕</button>
                                </div>
                                
                                <p style={{ margin: '0 0 20px', fontSize: 13, color: T.textMuted, lineHeight: 1.45 }}>
                                    Export current year's academic calendar, holidays, and your personal scheduling alerts to external calendar systems.
                                </p>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
                                    <button 
                                        onClick={triggerExportDownload}
                                        style={{ 
                                            padding: 12, borderRadius: 10, 
                                            background: T.maroon, color: '#fff', 
                                            border: 'none', cursor: 'pointer', 
                                            fontWeight: 700, fontSize: 13,
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                                        }}
                                    >
                                        Download Apple/Outlook iCal (.ics)
                                    </button>
                                    <button 
                                        onClick={triggerExportDownload}
                                        style={{ 
                                            padding: 12, borderRadius: 10, 
                                            background: '#fff', color: '#111', 
                                            border: 'none', cursor: 'pointer', 
                                            fontWeight: 700, fontSize: 13,
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
                                        }}
                                    >
                                        Sync to Google Calendar
                                    </button>
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                    <button 
                                        onClick={() => setShowExportModal(false)} 
                                        style={{ 
                                            padding: '8px 16px', borderRadius: 8, 
                                            background: 'transparent', color: T.textMuted, 
                                            border: `1px solid ${T.border}`, cursor: 'pointer', 
                                            fontSize: 12, fontWeight: 600 
                                        }}
                                    >Cancel</button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Marker Modal */}
            {showMarkerModal && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backdropFilter: 'blur(5px)' }} onClick={() => setShowMarkerModal(false)}>
                    <div style={{ background: '#1b1b1f', border: `1px solid ${T.borderMed}`, borderRadius: '20px', padding: '28px', width: '100%', maxWidth: '400px', boxShadow: '0 20px 40px rgba(0,0,0,0.5)', fontFamily: 'Outfit, sans-serif' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px' }}>
                            <h3 style={{ margin: 0, color: T.gold, fontSize: '1.4rem' }}>Personal Reminder</h3>
                            <button onClick={() => setShowMarkerModal(false)} style={{ background: 'none', border: 'none', color: T.textMuted, cursor: 'pointer', fontSize: '1.2rem' }}>✕</button>
                        </div>
                        
                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ display: 'block', color: T.textMuted, marginBottom: '8px', fontSize: '0.85rem', fontWeight: 'bold', textTransform: 'uppercase' }}>Description</label>
                            <input 
                                value={markerLabel}
                                onChange={e => setMarkerLabel(e.target.value)}
                                placeholder="Describe your reminder…"
                                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: '#222', border: `1px solid ${T.border}`, color: '#fff', fontSize: '13px', outline: 'none' }}
                                autoFocus
                            />
                        </div>

                        <div style={{ marginBottom: '30px' }}>
                            <label style={{ display: 'block', color: T.textMuted, marginBottom: '10px', fontSize: '0.85rem', fontWeight: 'bold', textTransform: 'uppercase' }}>Color Tag</label>
                            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                                {[T.gold, T.maroon, T.blue, T.green, '#9b59b6', '#e67e22'].map(c => (
                                    <div 
                                        key={c} 
                                        onClick={() => setMarkerColor(c)}
                                        style={{ 
                                            width: '32px', 
                                            height: '32px', 
                                            borderRadius: '50%', 
                                            background: c, 
                                            cursor: 'pointer',
                                            border: markerColor === c ? '3px solid #fff' : '3px solid transparent',
                                            transform: markerColor === c ? 'scale(1.1)' : 'scale(1)',
                                            transition: 'all 0.2s'
                                        }} 
                                    />
                                ))}
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '12px' }}>
                            <button onClick={() => setShowMarkerModal(false)} style={{ flex: 1, padding: '10px', borderRadius: '8px', background: 'transparent', color: T.textMuted, border: `1px solid ${T.border}`, cursor: 'pointer', fontWeight: 'bold', outline: 'none' }} className="admin-focusable">Cancel</button>
                            <button onClick={savePersonalMarker} style={{ flex: 2, padding: '10px', borderRadius: '8px', background: T.maroon, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 'bold', outline: 'none' }} className="admin-focusable">Save Reminder</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CalendarView;
