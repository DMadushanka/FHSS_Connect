import React, { useEffect, useState } from 'react';
import { bookingService, firestoreService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { useNavigate } from 'react-router-dom';
import { FaCalendarCheck, FaCalendarAlt, FaUsers, FaBuilding, FaImages, FaCheckCircle, FaTimesCircle, FaClock, FaTools, FaBook, FaUserTag, FaFileExcel, FaMoneyBillWave, FaBullhorn } from 'react-icons/fa';
import logo from '../../assets/logo.png';

/* ─────────────────────────────────────────
   Design Tokens
───────────────────────────────────────── */
const T = {
    maroon: '#9E1B32', // Rich academic crimson/maroon
    maroonLight: 'rgba(158, 27, 50, 0.15)',
    maroonBorder: 'rgba(158, 27, 50, 0.35)',
    gold: '#D4AF37', // Warm academic gold
    goldLight: 'rgba(212, 175, 55, 0.15)',
    goldBorder: 'rgba(212, 175, 55, 0.3)',
    surface: '#1b1b1f', // Solid dark surface for premium contrast
    surfaceHover: '#222227', // Hover state
    border: 'rgba(255, 255, 255, 0.1)', // High-contrast border
    borderMed: 'rgba(255, 255, 255, 0.15)',
    textMain: '#ffffff', // 100% white for readability
    textMuted: '#e4e4e7', // High-contrast secondary text
    textDim: '#a1a1aa', // Muted label text
    green: '#4ade80', // Brighter green for AA contrast on dark
    greenLight: 'rgba(74, 222, 128, 0.12)',
    greenBorder: 'rgba(74, 222, 128, 0.3)',
    amber: '#fbbf24', // Brighter amber
    amberLight: 'rgba(251, 191, 36, 0.12)',
    amberBorder: 'rgba(251, 191, 36, 0.3)',
    red: '#f87171', // Brighter red
    redLight: 'rgba(248, 113, 113, 0.12)',
    redBorder: 'rgba(248, 113, 113, 0.3)',
    blue: '#60a5fa', // Brighter blue
    blueLight: 'rgba(96, 165, 250, 0.12)',
    blueBorder: 'rgba(96, 165, 250, 0.3)'
};

/* ─────────────────────────────────────────
   Helper Key Press
───────────────────────────────────────── */
const handleKeyPress = (e, callback) => {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        callback();
    }
};

/* ─────────────────────────────────────────
   Stat Card
───────────────────────────────────────── */
const StatCard = ({ icon, label, value, accent }) => (
    <div
        role="group"
        tabIndex={0}
        aria-label={`${label}: ${value}`}
        style={{
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderRadius: 12,
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            outline: 'none',
            fontFamily: 'Outfit, sans-serif'
        }}
        className="admin-focusable"
    >
        <div style={{
            width: 38, height: 38, borderRadius: 8,
            background: `${accent}15`,
            border: `1px solid ${accent}30`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: accent, fontSize: 16, flexShrink: 0
        }}>
            {icon}
        </div>
        <div>
            <div style={{ fontSize: 10, color: T.textDim, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: T.textMain, lineHeight: 1.1 }}>{value}</div>
        </div>
    </div>
);

/* ─────────────────────────────────────────
   Admin Action Button / Category
───────────────────────────────────────── */
const AdminActionCategory = ({ title, children }) => (
    <div style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: 14,
        padding: 16,
    }}>
        <h3 style={{ margin: '0 0 12px 0', fontSize: 11, fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {title}
        </h3>
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8
        }}>
            {children}
        </div>
    </div>
);

const AdminActionBtn = ({ icon, label, onClick, accent = T.gold }) => (
    <button
        onClick={onClick}
        style={{
            background: 'rgba(255, 255, 255, 0.02)',
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'pointer',
            color: T.textMain,
            fontSize: 12,
            fontWeight: 600,
            transition: 'background 0.2s, border-color 0.2s, transform 0.15s, outline 0.15s',
            outline: 'none',
            fontFamily: 'Outfit, sans-serif',
            justifyContent: 'flex-start',
            width: '100%',
            textAlign: 'left'
        }}
        className="admin-focusable"
        onMouseEnter={e => {
            e.currentTarget.style.background = T.surfaceHover;
            e.currentTarget.style.borderColor = `${accent}50`;
        }}
        onMouseLeave={e => {
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)';
            e.currentTarget.style.borderColor = T.border;
        }}
    >
        <span style={{ fontSize: 13, color: accent, display: 'inline-flex', alignItems: 'center' }}>{icon}</span>
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
    </button>
);

/* ─────────────────────────────────────────
   Status Badge
───────────────────────────────────────── */
const StatusBadge = ({ status }) => {
    const map = {
        approved: { color: T.green, bg: T.greenLight, border: T.greenBorder, label: 'Approved' },
        pending: { color: T.amber, bg: T.amberLight, border: T.amberBorder, label: 'Pending' },
        rejected: { color: T.red, bg: T.redLight, border: T.redBorder, label: 'Rejected' },
    };
    const s = map[status] || map.pending;
    return (
        <span style={{
            padding: '3px 8px', borderRadius: 6,
            background: s.bg, color: s.color,
            border: `1px solid ${s.border}`,
            fontSize: 10, fontWeight: 700,
            letterSpacing: '0.04em', textTransform: 'uppercase',
            display: 'inline-block'
        }}>{s.label}</span>
    );
};

/* ─────────────────────────────────────────
   Main Component
───────────────────────────────────────── */
const AdminDashboard = () => {
    const navigate = useNavigate();
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState('all');
    const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
    const [userRole, setUserRole] = useState(null);
    const [permissions, setPermissions] = useState({});
    const [userDeptId, setUserDeptId] = useState(null);
    const [userDeptName, setUserDeptName] = useState(null);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);
        checkAdmin();
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const checkAdmin = async () => {
        const user = authService.auth.currentUser;
        if (!user) {
            navigate('/login');
            return;
        }

        try {
            const [perms, role] = await Promise.all([
                authService.getUserPermissions(user.uid),
                authService.getUserRole(user.uid)
            ]);

            const hasAdminAccess =
                perms.view_dashboard ||
                perms.manage_halls ||
                perms.manage_users ||
                perms.manage_bookings ||
                perms.manage_slider ||
                perms.manage_calendar ||
                perms.manage_roles ||
                role === 'admin' ||
                role === 'board';

            if (!hasAdminAccess) {
                navigate('/dashboard');
                return;
            }

            setPermissions(perms);
            setUserRole(role);

            let deptId = null;
            if (role === 'Department_Admin') {
                const fullUser = await firestoreService.getDoc('users', user.uid);
                deptId = fullUser?.departmentId;
                setUserDeptId(deptId);
                setUserDeptName(fullUser?.department || fullUser?.departmentName);
            }

            loadBookings(deptId);
        } catch (error) {
            console.error('Error checking admin access:', error);
            navigate('/login');
        }
    };

    const loadBookings = async (deptId = null) => {
        setLoading(true);
        let data = await bookingService.getAllBookings();

        if (deptId) {
            const allHalls = await firestoreService.getAllDocs('halls');
            const deptHallIds = allHalls
                .filter(h => h.departmentId === deptId)
                .map(h => h.id);

            data = data.filter(b => deptHallIds.includes(b.hallId));
        }

        data.sort((a, b) => new Date(b.createdAt?.toDate ? b.createdAt.toDate() : b.date) - new Date(a.createdAt?.toDate ? a.createdAt.toDate() : a.date));

        setBookings(data);
        calculateStats(data);
        setLoading(false);
    };

    const calculateStats = (data) => {
        const s = { pending: 0, approved: 0, rejected: 0, total: data.length };
        data.forEach(b => {
            if (s[b.status] !== undefined) s[b.status]++;
        });
        setStats(s);
    };

    const handleUpdateStatus = async (id, status) => {
        if (!window.confirm(`Are you sure you want to ${status} this booking?`)) return;
        await bookingService.updateBooking(id, { status });
        loadBookings(userDeptId);
    };

    const filteredBookings = bookings.filter(b => filter === 'all' ? true : b.status === filter);

    if (loading) {
        return (
            <div style={{
                display: 'flex', justifyContent: 'center', alignItems: 'center',
                height: '80vh', color: T.textMain, background: '#121214',
                fontSize: 16, fontWeight: 600, fontFamily: 'Outfit, sans-serif'
            }}>
                Loading Admin Dashboard...
            </div>
        );
    }

    const cols = (desktop, mobile) => isMobile ? mobile : desktop;

    return (
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: isMobile ? '12px' : '24px', fontFamily: 'Outfit, sans-serif' }}>
            <style>{`
                .admin-focusable:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: 2px !important;
                    background: ${T.surfaceHover} !important;
                }
                .table-row-focusable:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: -3px !important;
                    background: rgba(255, 255, 255, 0.05) !important;
                }
                .filter-button:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: 2px !important;
                }
                .action-btn:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: 2px !important;
                    background: rgba(255,255,255,0.08) !important;
                }
            `}</style>

            {/* Header Bar */}
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: `1px solid ${T.border}`,
                paddingBottom: 16,
                marginBottom: 24,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <img src={logo} alt="University Logo" style={{ width: 42, height: 42, objectFit: 'contain' }} />
                    <div>
                        <h1 style={{ margin: 0, fontSize: isMobile ? '1.3rem' : '1.7rem', fontWeight: 800, color: T.textMain, lineHeight: 1.15 }}>
                            Admin <span style={{ color: T.gold }}>Console</span>
                        </h1>
                        {userDeptName ? (
                            <div style={{ color: T.gold, fontSize: 12, fontWeight: 700, marginTop: 3 }}>
                                {userDeptName} Department
                            </div>
                        ) : (
                            <p style={{ margin: '3px 0 0', fontSize: 12, color: T.textDim }}>
                                University of Sri Jayewardenepura
                            </p>
                        )}
                    </div>
                </div>

                {userRole === 'Department_Admin' && (
                    <div style={{
                        background: T.goldLight,
                        padding: '4px 10px',
                        borderRadius: 15,
                        border: `1.5px solid ${T.goldBorder}`,
                        color: T.gold,
                        fontSize: 11,
                        fontWeight: 700
                    }}>
                        Restricted Access
                    </div>
                )}
            </div>

            {/* Stats Grid */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                gap: 12,
                marginBottom: 28,
            }}>
                <StatCard icon={<FaClock />} label="Pending" value={stats.pending} accent={T.amber} />
                <StatCard icon={<FaCheckCircle />} label="Approved" value={stats.approved} accent={T.green} />
                <StatCard icon={<FaTimesCircle />} label="Rejected" value={stats.rejected} accent={T.red} />
                <StatCard icon={<FaCalendarCheck />} label="Total Bookings" value={stats.total} accent={T.blue} />
            </div>

            {/* Main Action Hub Categorized */}
            <div style={{ marginBottom: 28 }}>
                <h2 style={{ margin: '0 0 16px 0', fontSize: 15, fontWeight: 800, color: T.textMain, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 4, height: 16, background: T.gold, borderRadius: 2 }} />
                    Management Controls
                </h2>

                <div style={{
                    display: 'grid',
                    gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                    gap: 12
                }}>
                    {/* Category 1: User Directories */}
                    <AdminActionCategory title="Directories & Roles">
                        {permissions.manage_users && (
                            <AdminActionBtn icon={<FaUsers />} label="Users Directory" onClick={() => navigate('/admin/users')} accent={T.blue} />
                        )}
                        {(permissions.manage_users || userRole === 'admin') && (
                            <AdminActionBtn icon={<FaUserTag />} label="Manage Lecturers" onClick={() => navigate('/admin/lecturers')} accent={T.gold} />
                        )}
                        {permissions.manage_roles && (
                            <AdminActionBtn icon={<FaUsers />} label="Access Roles" onClick={() => navigate('/admin/roles')} accent={T.purple} />
                        )}
                    </AdminActionCategory>

                    {/* Category 2: Venues & Facilities */}
                    <AdminActionCategory title="Venues & Facilities">
                        {permissions.manage_halls && (
                            <AdminActionBtn icon={<FaBuilding />} label="Manage Halls" onClick={() => navigate('/admin/halls')} accent={T.purple} />
                        )}
                        {(userRole === 'admin' || userRole === 'board' || permissions.manage_departments) && (
                            <AdminActionBtn icon={<FaBuilding />} label="Departments" onClick={() => navigate('/admin/departments')} accent={T.blue} />
                        )}
                        <AdminActionBtn icon={<FaMoneyBillWave />} label="Pricing Rates" onClick={() => navigate('/admin/pricing')} accent={T.gold} />
                        <AdminActionBtn icon={<FaTools />} label="Maintenance Issues" onClick={() => navigate('/admin/maintenance')} accent={T.red} />
                    </AdminActionCategory>

                    {/* Category 3: Academics & Schedules */}
                    <AdminActionCategory title="Academics & Schedules">
                        <AdminActionBtn icon={<FaBook />} label="Courses List" onClick={() => navigate('/admin/courses')} accent={T.blue} />
                        <AdminActionBtn icon={<FaBook />} label="Degree Programs" onClick={() => navigate('/admin/degrees')} accent={T.purple} />
                        {permissions.manage_halls && (
                            <AdminActionBtn icon={<FaClock />} label="Timetables" onClick={() => navigate('/admin/timetables')} accent={T.gold} />
                        )}
                        <AdminActionBtn icon={<FaFileExcel />} label="Attendance Reports" onClick={() => navigate('/admin/attendance')} accent={T.green} />
                    </AdminActionCategory>

                    {/* Category 4: System & Communication */}
                    <AdminActionCategory title="System & Messages">
                        <AdminActionBtn icon={<FaCalendarCheck />} label="Bookings Calendar" onClick={() => navigate('/admin/calendar')} accent={T.gold} />
                        <AdminActionBtn icon={<FaCalendarAlt />} label="Academic Holidays" onClick={() => navigate('/admin/holidays')} accent={T.green} />
                        {permissions.manage_slider && (
                            <AdminActionBtn icon={<FaImages />} label="Home Announcements" onClick={() => navigate('/admin/slider')} accent={T.purple} />
                        )}
                        <AdminActionBtn icon={<FaBullhorn />} label="Broadcast Alert" onClick={() => navigate('/admin/broadcast')} accent={T.maroon} />
                    </AdminActionCategory>
                </div>
            </div>

            {/* Booking Management Table */}
            {(userRole === 'admin' || permissions.manage_bookings) && (
                <div style={{
                    background: T.surface,
                    border: `1px solid ${T.border}`,
                    borderRadius: 18,
                    padding: isMobile ? 16 : 24,
                    marginTop: 24
                }}>
                    <div style={{
                        display: 'flex',
                        flexDirection: isMobile ? 'column' : 'row',
                        justifyContent: 'space-between',
                        alignItems: isMobile ? 'flex-start' : 'center',
                        gap: 12,
                        marginBottom: 20
                    }}>
                        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: T.textMain, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <FaCalendarCheck style={{ color: T.gold }} />
                            Recent Booking Requests
                        </h2>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {['all', 'pending', 'approved', 'rejected'].map(f => (
                                <button
                                    key={f}
                                    onClick={() => setFilter(f)}
                                    style={{
                                        padding: '5px 12px',
                                        borderRadius: 15,
                                        border: `1px solid ${filter === f ? T.maroonBorder : T.border}`,
                                        background: filter === f ? T.maroon : 'transparent',
                                        color: filter === f ? '#ffffff' : T.textMuted,
                                        cursor: 'pointer',
                                        textTransform: 'capitalize',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        transition: 'all 0.15s',
                                        outline: 'none'
                                    }}
                                    className="filter-button"
                                >
                                    {f}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '750px' }}>
                            <thead>
                                <tr style={{ borderBottom: `1.5px solid ${T.border}`, textAlign: 'left' }}>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Details</th>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em' }}>User</th>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date/Time</th>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Purpose</th>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                                    <th style={{ padding: '12px 10px', fontSize: 11, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredBookings.map(booking => {
                                    const detailsUrl = `/admin/booking/${booking.id}`;
                                    const rowLabel = `Booking at ${booking.hallName} by ${booking.userEmail} on ${booking.date} at ${booking.timeSlot}. Status: ${booking.status}. Click to view details.`;
                                    return (
                                        <tr
                                            key={booking.id}
                                            role="link"
                                            tabIndex={0}
                                            onClick={() => navigate(detailsUrl)}
                                            onKeyDown={e => handleKeyPress(e, () => navigate(detailsUrl))}
                                            aria-label={rowLabel}
                                            style={{
                                                borderBottom: `1px solid ${T.border}`,
                                                cursor: 'pointer',
                                                transition: 'background 0.15s, outline 0.15s',
                                                outline: 'none'
                                            }}
                                            className="table-row-focusable"
                                            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.025)'}
                                            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                                        >
                                            <td style={{ padding: '12px 10px' }}>
                                                <div style={{ fontWeight: 600, fontSize: 13, color: T.textMain }}>{booking.hallName}</div>
                                                {booking.charges > 0 && <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>Rs. {booking.charges.toLocaleString()}</div>}
                                            </td>
                                            <td style={{ padding: '12px 10px', fontSize: 13, color: T.textMuted }}>{booking.userEmail}</td>
                                            <td style={{ padding: '12px 10px' }}>
                                                <div style={{ fontSize: 13, color: T.textMain }}>{booking.date}</div>
                                                <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{booking.timeSlot}</div>
                                            </td>
                                            <td style={{ padding: '12px 10px', fontSize: 13, color: T.textMuted, maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {booking.purpose}
                                            </td>
                                            <td style={{ padding: '12px 10px' }}>
                                                <StatusBadge status={booking.status} />
                                            </td>
                                            <td style={{ padding: '12px 10px', textAlign: 'right' }}>
                                                {booking.status === 'pending' && (
                                                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleUpdateStatus(booking.id, 'approved');
                                                            }}
                                                            title="Approve"
                                                            aria-label="Approve booking request"
                                                            style={{
                                                                cursor: 'pointer',
                                                                background: 'transparent',
                                                                border: 'none',
                                                                color: T.green,
                                                                padding: 4,
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                outline: 'none',
                                                                borderRadius: 4
                                                            }}
                                                            className="action-btn"
                                                        >
                                                            <FaCheckCircle size={18} />
                                                        </button>
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleUpdateStatus(booking.id, 'rejected');
                                                            }}
                                                            title="Reject"
                                                            aria-label="Reject booking request"
                                                            style={{
                                                                cursor: 'pointer',
                                                                background: 'transparent',
                                                                border: 'none',
                                                                color: T.red,
                                                                padding: 4,
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                outline: 'none',
                                                                borderRadius: 4
                                                            }}
                                                            className="action-btn"
                                                        >
                                                            <FaTimesCircle size={18} />
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        {filteredBookings.length === 0 && (
                            <div style={{ padding: '40px 20px', textAlign: 'center', color: T.textDim, fontSize: 13 }}>
                                No bookings found
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminDashboard;
