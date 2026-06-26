import React, { useEffect, useState } from 'react';
import { firestoreService, userService, bookingService, reportingService, hallService, timetableService, courseService } from '../services/firestore';
import { authService } from '../services/auth';
import { useNavigate } from 'react-router-dom';
import {
    FaCalendarAlt, FaClock, FaChevronRight, FaMapMarkerAlt,
    FaQrcode, FaSync, FaChartBar, FaCamera, FaPlusCircle,
    FaBuilding, FaExclamationTriangle, FaUserShield,
    FaLaptop, FaTimesCircle, FaSearch, FaBell, FaCheckCircle
} from 'react-icons/fa';

/* ─────────────────────────────────────────
   Design Tokens (mirroring your CSS vars)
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
    textDim: '#a1a1aa', // Muted label text (meets WCAG contrast easily)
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
    blueBorder: 'rgba(96, 165, 250, 0.3)',
    purple: '#c084fc', // Brighter purple
    purpleLight: 'rgba(192, 132, 252, 0.12)',
    purpleBorder: 'rgba(192, 132, 252, 0.3)'
};

/* ─────────────────────────────────────────
   Stat Card
───────────────────────────────────────── */
const handleKeyPress = (e, callback) => {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        callback();
    }
};

const StatCard = ({ icon, label, value, accent, sublabel }) => (
    <div 
        role="group"
        tabIndex={0}
        aria-label={`${label}: ${value}${sublabel ? `, ${sublabel}` : ''}`}
        style={{
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderRadius: 14,
            padding: '16px 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            transition: 'background 0.2s, outline 0.15s',
            outline: 'none'
        }}
        className="dashboard-focusable"
        onMouseEnter={e => e.currentTarget.style.background = T.surfaceHover}
        onMouseLeave={e => e.currentTarget.style.background = T.surface}
    >
        <div style={{
            width: 42, height: 42, borderRadius: 10,
            background: `${accent}20`,
            border: `1.5px solid ${accent}40`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: accent, fontSize: 18, flexShrink: 0,
        }}>
            {icon}
        </div>
        <div>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 3 }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: T.textMain, lineHeight: 1.1 }}>{value}</div>
            {sublabel && <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{sublabel}</div>}
        </div>
    </div>
);

/* ─────────────────────────────────────────
   Quick Action Tile
───────────────────────────────────────── */
const ActionTile = ({ icon, label, sublabel, accent, badge, onClick }) => (
    <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={e => handleKeyPress(e, onClick)}
        aria-label={`${label}${sublabel ? `, ${sublabel}` : ''}${badge ? `, ${badge} pending actions` : ''}`}
        style={{
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            padding: '8px 10px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            cursor: 'pointer',
            position: 'relative',
            transition: 'background 0.2s, border-color 0.2s, transform 0.15s, outline 0.15s',
            outline: 'none',
            textAlign: 'left'
        }}
        className="dashboard-focusable"
        onMouseEnter={e => {
            e.currentTarget.style.background = T.surfaceHover;
            e.currentTarget.style.borderColor = `${accent}60`;
            e.currentTarget.style.transform = 'translateY(-1px)';
        }}
        onMouseLeave={e => {
            e.currentTarget.style.background = T.surface;
            e.currentTarget.style.borderColor = T.border;
            e.currentTarget.style.transform = 'translateY(0)';
        }}
    >
        {badge > 0 && (
            <div style={{
                position: 'absolute', top: -5, right: -5,
                background: T.red, color: '#000',
                borderRadius: '50%', width: 16, height: 16,
                fontSize: 9, fontWeight: 800,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: 2
            }}>{badge}</div>
        )}
        <div style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            background: `${accent}15`,
            border: `1px solid ${accent}30`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: accent,
            fontSize: 14,
            flexShrink: 0
        }}>
            {icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: T.textMain, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
            {sublabel && <div style={{ fontSize: 9.5, color: T.textDim, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sublabel}</div>}
        </div>
    </div>
);

/* ─────────────────────────────────────────
   Status Badge
───────────────────────────────────────── */
const StatusBadge = ({ status, isReschedule }) => {
    const map = {
        approved: { color: T.green, bg: T.greenLight, border: T.greenBorder, label: 'Approved' },
        pending: { color: T.amber, bg: T.amberLight, border: T.amberBorder, label: 'Pending' },
        rejected: { color: T.red, bg: T.redLight, border: T.redBorder, label: 'Rejected' },
    };
    const s = isReschedule ? { color: T.blue, bg: T.blueLight, border: T.blueBorder, label: 'Rescheduled' } : (map[status] || map.pending);
    return (
        <span style={{
            padding: '3px 9px', borderRadius: 6,
            background: s.bg, color: s.color,
            border: `1px solid ${s.border}`,
            fontSize: 11, fontWeight: 700,
            letterSpacing: '0.04em', textTransform: 'uppercase',
        }}>{s.label}</span>
    );
};

/* ─────────────────────────────────────────
   Divider
───────────────────────────────────────── */
const Divider = ({ label }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '28px 0 20px' }}>
        <div style={{ flex: 1, height: '0.5px', background: T.border }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: T.textDim, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{label}</span>
        <div style={{ flex: 1, height: '0.5px', background: T.border }} />
    </div>
);

/* ─────────────────────────────────────────
   Main Dashboard
───────────────────────────────────────── */
const parseTimeToMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const cleanTime = timeStr.toUpperCase().replace(/\s+/g, '');
    const isPM = cleanTime.includes('PM');
    const isAM = cleanTime.includes('AM');
    let [h, m] = cleanTime.replace(/[AP]M/, '').split(':').map(Number);
    if (isPM && h < 12) h += 12;
    if (isAM && h === 12) h = 0;
    return h * 60 + (m || 0);
};

const Dashboard = () => {
    const navigate = useNavigate();
    const [userName, setUserName] = useState('Guest');
    const [userRole, setUserRole] = useState('student');
    const [isLecturerVerified, setIsLecturerVerified] = useState(false);
    const [upcomingBookings, setUpcomingBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const [nextLecture, setNextLecture] = useState(null);
    const [rescheduleData, setRescheduleData] = useState([]);
    const [sliderImages, setSliderImages] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);

    // Report modal state
    const [showReportModal, setShowReportModal] = useState(false);
    const [allHalls, setAllHalls] = useState([]);
    const [selectedHall, setSelectedHall] = useState('');
    const [reportCategory, setReportCategory] = useState('');
    const [reportDesc, setReportDesc] = useState('');
    const [reporting, setReporting] = useState(false);
    const [reportSuccess, setReportSuccess] = useState(false);

    const handleOpenReport = async () => {
        setShowReportModal(true);
        setReportSuccess(false);
        try {
            const halls = await hallService.getAllHalls();
            setAllHalls(halls);
        } catch (error) {
            console.error('Error fetching halls:', error);
        }
    };

    const submitReport = async () => {
        if (!selectedHall || !reportCategory || !reportDesc) {
            alert('Please fill in all fields.');
            return;
        }
        setReporting(true);
        try {
            const user = authService.auth.currentUser;
            const hall = allHalls.find(h => h.id === selectedHall);
            await reportingService.createReport({
                hallId: selectedHall,
                hallName: hall ? hall.name : 'Unknown',
                category: reportCategory,
                description: reportDesc,
                userId: user.uid,
                userEmail: user.email
            });
            setReportSuccess(true);
            setReportDesc('');
            setReportCategory('');
            setSelectedHall('');
            setTimeout(() => setShowReportModal(false), 2000);
        } catch (error) {
            console.error('Error submitting report:', error);
            alert('Failed to submit report.');
        } finally {
            setReporting(false);
        }
    };

    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth <= 768);
        window.addEventListener('resize', handleResize);

        const unsubscribe = authService.onAuthStateChanged(async (user) => {
            if (user) {
                setLoading(true);
                const profile = await userService.getUserProfile(user.uid);
                if (profile) {
                    const fullName = profile.name || user.displayName || (user.email ? user.email.split('@')[0] : 'Guest');
                    setUserName(fullName.split(' ')[0]);
                    const userRoleLower = (profile.role || 'student').toLowerCase();
                    setUserRole(userRoleLower);
                    const isVerifiedLecturer =
                        userRoleLower === 'lecturer' || userRoleLower === 'lecture' ||
                        userRoleLower === 'admin' || profile.isVerified === true ||
                        (profile.roles && profile.roles.includes('Lecturer'));
                    setIsLecturerVerified(isVerifiedLecturer);
                    await Promise.all([
                        loadUpcomingBookings(),
                        isVerifiedLecturer ? loadRescheduleData(profile) : Promise.resolve(),
                        calculateNextLecture(profile)
                    ]);
                }
                setLoading(false);
            } else {
                setUserName('Guest');
                setUserRole('guest');
                setIsLecturerVerified(false);
                setUpcomingBookings([]);
                setNextLecture(null);
                setLoading(false);
            }
        });

        return () => {
            window.removeEventListener('resize', handleResize);
            unsubscribe();
        };
    }, []);

    const loadSlider = async () => {
        try {
            const data = await firestoreService.getSliderImages();
            if (data && data.length > 0) {
                setSliderImages(data);
            } else {
                setSliderImages([
                    {
                        id: 'default-welcome',
                        title: 'Welcome to FHSS Connect',
                        subtitle: 'Faculty of Humanities & Social Sciences',
                        description: 'Your central hub for lecture scheduling, venue bookings, and real-time attendance tracking.',
                        imageUrl: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?q=80&w=600&auto=format&fit=crop',
                        linkType: 'none'
                    },
                    {
                        id: 'default-booking',
                        title: 'Easy Venue Bookings',
                        subtitle: 'Reserve Lecture Halls & Rooms',
                        description: 'Browse available halls, check layouts, and submit booking requests instantly online.',
                        imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=600&auto=format&fit=crop',
                        linkType: 'none'
                    }
                ]);
            }
        } catch (error) {
            console.error('Error loading slider:', error);
            setSliderImages([
                {
                    id: 'default-welcome',
                    title: 'Welcome to FHSS Connect',
                    subtitle: 'Faculty of Humanities & Social Sciences',
                    description: 'Your central hub for lecture scheduling, venue bookings, and real-time attendance tracking.',
                    imageUrl: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?q=80&w=600&auto=format&fit=crop',
                    linkType: 'none'
                }
            ]);
        }
    };

    useEffect(() => {
        loadSlider();
    }, []);

    useEffect(() => {
        if (sliderImages.length > 0) {
            const timer = setInterval(() => {
                setCurrentIndex(prev => (prev + 1) % sliderImages.length);
            }, 5000);
            return () => clearInterval(timer);
        }
    }, [sliderImages]);

    async function loadUpcomingBookings() {
        const user = authService.auth.currentUser;
        if (!user) return;
        return new Promise((resolve) => {
            const unsubscribe = bookingService.subscribeToBookingsByUser(user.uid, (bookings) => {
                const upcoming = bookings
                    .filter(b => b.status === 'approved' || b.status === 'pending')
                    .sort((a, b) => new Date(a.date) - new Date(b.date))
                    .map(b => ({ ...b, isReschedule: b.type === 'reschedule' }))
                    .slice(0, 5);
                setUpcomingBookings(upcoming);
                resolve();
                unsubscribe();
            });
        });
    };

    async function loadRescheduleData(profile) {
        try {
            const userCourseIds = profile.savedCourses || [];
            const todayStr = new Date().toISOString().split('T')[0];
            
            let allEntries = [];
            let allBookings = [];
            
            if (profile.role?.toLowerCase() === 'admin') {
                [allEntries, allBookings] = await Promise.all([
                    timetableService.getAllTimetableEntries(),
                    bookingService.getAllBookings()
                ]);
            } else {
                [allEntries, allBookings] = await Promise.all([
                    timetableService.getTimetableForCourses(userCourseIds),
                    bookingService.getFutureBookingsForCourses(userCourseIds, todayStr)
                ]);
            }

            // Gather all course IDs to resolve their codes and names
            const courseIdsToFetch = new Set(userCourseIds);
            allEntries.forEach(entry => {
                if (entry.courseId) courseIdsToFetch.add(entry.courseId);
                if (entry.courseIds && Array.isArray(entry.courseIds)) {
                    entry.courseIds.forEach(id => courseIdsToFetch.add(id));
                }
            });
            allBookings.forEach(booking => {
                if (booking.courseId) courseIdsToFetch.add(booking.courseId);
                if (booking.courseIds && Array.isArray(booking.courseIds)) {
                    booking.courseIds.forEach(id => courseIdsToFetch.add(id));
                }
            });

            // Fetch only the courses we need to resolve names/codes
            let allCourses = [];
            if (profile.role?.toLowerCase() === 'admin') {
                allCourses = await courseService.getAllCourses();
            } else {
                allCourses = await courseService.getCoursesByIds(Array.from(courseIdsToFetch));
            }

            const myCourses = allCourses.filter(c => userCourseIds.includes(c.id));
            const normalizeCode = (code) => String(code || '').toLowerCase().replace(/\s+/g, '');

            const myEntries = allEntries.filter(entry => {
                if (profile.role?.toLowerCase() === 'admin') return true;
                return myCourses.some(course => {
                    const courseIdMatch = entry.courseId === course.id;
                    const courseNameMatch = entry.courseName && course.name && entry.courseName === course.name;
                    const courseCodeMatch = (entry.courseCode && course.code && entry.courseCode.toLowerCase() === course.code.toLowerCase()) ||
                        (entry.courseName && course.code && entry.courseName.toLowerCase().includes(course.code.toLowerCase()));

                    return courseIdMatch || courseNameMatch || courseCodeMatch;
                });
            });
            const cancelledOnes = [];
            myEntries.forEach(entry => {
                const courseObj = allCourses.find(c => {
                    const matchId = entry.courseId === c.id;
                    const matchName = entry.courseName === c.name;
                    const matchCode = (entry.courseCode && c.code && entry.courseCode.toLowerCase() === c.code.toLowerCase()) ||
                                     (entry.courseName && c.code && entry.courseName.toLowerCase().includes(c.code.toLowerCase()));
                    return matchId || matchName || matchCode;
                });

                const effectiveCourseId = entry.courseId || courseObj?.id;
                const effectiveCourseCode = entry.courseCode || courseObj?.code || 'Unknown';
                const effectiveCourseName = entry.courseName || courseObj?.name || 'Unknown Course';
                
                // 1a. Physical Cancellations
                if (entry.cancelledDates?.length > 0) {
                    entry.cancelledDates.forEach(cd => {
                        const resBooking = allBookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected' || b.status === 'completed' || b.status === 'expired') return false;
                            if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return false;
                            if (b.originalDate !== cd.date) return false;
                            
                            const normBCode = b.courseCode ? normalizeCode(b.courseCode) : '';
                            const normBName = b.courseName ? b.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryName = entry.courseName ? entry.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryCode = entry.courseCode ? normalizeCode(entry.courseCode) : '';
                            
                            const matchId = (b.courseId && (b.courseId === effectiveCourseId || b.courseId === entry.courseId));
                            const matchCode = normBCode && (
                                (effectiveCourseCode && normBCode === normalizeCode(effectiveCourseCode)) ||
                                (normEntryCode && normEntryCode.includes(normBCode)) ||
                                (normEntryName && normEntryName.includes(normBCode))
                            );
                            const matchName = normBName && normEntryName && (normEntryName.includes(normBName) || normBName.includes(normEntryName));
                            
                            return matchId || matchCode || matchName;
                        });
                        cancelledOnes.push({
                            ...entry, id: `${entry.id}-${cd.date}`,
                            courseId: effectiveCourseId, courseCode: effectiveCourseCode,
                            courseName: effectiveCourseName, cancelledDate: cd.date,
                            cancelReason: cd.reason,
                            rescheduleStatus: resBooking ? resBooking.status : 'pending_action',
                            rescheduleBooking: resBooking, type: 'regular'
                        });
                    });
                }

                // 1b. Online Cancellations
                if (entry.onlineDates && entry.onlineDates.length > 0) {
                    entry.onlineDates.forEach(onlineInfo => {
                        if (onlineInfo.status !== 'cancelled') return;

                        const resBooking = allBookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected' || b.status === 'completed' || b.status === 'expired') return false;
                            if (b.type !== 'reschedule' && b.type !== 'extra' && b.type !== 'special') return false;
                            if (b.originalDate !== onlineInfo.date) return false;
                            
                            const normBCode = b.courseCode ? normalizeCode(b.courseCode) : '';
                            const normBName = b.courseName ? b.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryName = entry.courseName ? entry.courseName.toLowerCase().replace(/\s+/g, '') : '';
                            const normEntryCode = entry.courseCode ? normalizeCode(entry.courseCode) : '';
                            
                            const matchId = (b.courseId && (b.courseId === effectiveCourseId || b.courseId === entry.courseId));
                            const matchCode = normBCode && (
                                (effectiveCourseCode && normBCode === normalizeCode(effectiveCourseCode)) ||
                                (normEntryCode && normEntryCode.includes(normBCode)) ||
                                (normEntryName && normEntryName.includes(normBCode))
                            );
                            const matchName = normBName && normEntryName && (normEntryName.includes(normBName) || normBName.includes(normEntryName));
                            
                            return matchId || matchCode || matchName;
                        });

                        cancelledOnes.push({
                            ...entry,
                            id: `${entry.id}-online-${onlineInfo.date}`,
                            courseId: effectiveCourseId,
                            courseCode: effectiveCourseCode,
                            courseName: effectiveCourseName,
                            cancelledDate: onlineInfo.date,
                            cancelReason: onlineInfo.cancellationReason || 'Online session cancelled',
                            rescheduleStatus: resBooking ? resBooking.status : 'pending_action',
                            rescheduleBooking: resBooking,
                            type: 'online'
                        });
                    });
                }
            });
            const limitDate = new Date();
            limitDate.setDate(limitDate.getDate() - 30);
            const limitDateStr = limitDate.toISOString().split('T')[0];
            const filtered = cancelledOnes.filter(item => {
                if (item.cancelledDate < limitDateStr) return false;

                if (item.rescheduleBooking) {
                    const resDate = item.rescheduleBooking.date;
                    if (!resDate) return true;

                    if (resDate < todayStr) return false;
                    if (resDate === todayStr) {
                        const slotParts = (item.rescheduleBooking.timeSlot || '').split('-');
                        const endTimeStr = slotParts[1] || item.endTime;
                        const endMins = parseTimeToMinutes(endTimeStr);
                        
                        const now = new Date();
                        const currentMinutes = now.getHours() * 60 + now.getMinutes();
                        if (endMins <= currentMinutes) return false;
                    }
                    return true;
                } else {
                    if (item.cancelledDate < todayStr) return false;
                    if (item.cancelledDate === todayStr) {
                        const endMins = parseTimeToMinutes(item.endTime);
                        const now = new Date();
                        const currentMinutes = now.getHours() * 60 + now.getMinutes();
                        if (endMins <= currentMinutes) return false;
                    }
                    return true;
                }
            });
            filtered.sort((a, b) => b.cancelledDate.localeCompare(a.cancelledDate));
            setRescheduleData(filtered);
        } catch (error) {
            console.error('Error loading reschedule data:', error);
        }
    };

    async function calculateNextLecture(profile) {
        try {
            const savedCourseIds = profile.savedCourses || [];
            if (!savedCourseIds.length) return setNextLecture(null);
            
            let allEntries = [];
            let allCourses = [];
            
            if (profile.role?.toLowerCase() === 'admin') {
                [allEntries, allCourses] = await Promise.all([
                    timetableService.getAllTimetableEntries(),
                    courseService.getAllCourses()
                ]);
            } else {
                [allEntries, allCourses] = await Promise.all([
                    timetableService.getTimetableForCourses(savedCourseIds),
                    courseService.getCoursesByIds(savedCourseIds)
                ]);
            }
            
            const myCourses = allCourses.filter(c => savedCourseIds.includes(c.id));
            const savedCoursesMediums = profile.savedCoursesMediums || {};
            const myEntries = [];

            for (const entry of allEntries) {
                const matchedCourse = myCourses.find(course =>
                    entry.courseName === course.name || entry.courseName === course.code ||
                    `${course.code} - ${course.name}` === entry.courseName ||
                    (entry.courseId && entry.courseId === course.id)
                );
                if (!matchedCourse) continue;

                // Filter by selected medium
                const userSelectedMedium = savedCoursesMediums[matchedCourse.id];
                const entryMedium = entry.medium || 'EML';
                if (userSelectedMedium) {
                    const mediums = Array.isArray(userSelectedMedium)
                        ? userSelectedMedium
                        : (typeof userSelectedMedium === 'string' ? userSelectedMedium.split(',').map(m => m.trim()) : [userSelectedMedium]);
                    if (!mediums.some(m => m.toUpperCase() === entryMedium.toUpperCase())) {
                        continue;
                    }
                }

                myEntries.push({
                    ...entry,
                    courseCode: matchedCourse.code || entry.courseCode,
                    courseName: matchedCourse.name || entry.courseName,
                    medium: entryMedium
                });
            }

            const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const now = new Date();
            const currentDayIdx = now.getDay();
            const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
            for (let i = 0; i < 14; i++) {
                const searchDayIdx = (currentDayIdx + i) % 7;
                const searchDayName = days[searchDayIdx];
                const targetDate = new Date();
                targetDate.setDate(now.getDate() + i);
                const targetDateStr = targetDate.toISOString().split('T')[0];
                const dayLectures = myEntries.filter(e => e.dayOfWeek?.toLowerCase() === searchDayName.toLowerCase());
                const available = (i === 0 ? dayLectures.filter(e => e.startTime > currentTime) : dayLectures)
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));
                const next = available.find(l => {
                    const isCancelled = (l.cancelledDates || []).some(c =>
                        String(c.date || '').trim().replace(/\//g, '-') === targetDateStr
                    );
                    return !isCancelled;
                });
                if (next) {
                    const onlineInfo = (next.onlineDates || []).find(o =>
                        String(o.date || '').trim().replace(/\//g, '-') === targetDateStr
                    );
                    setNextLecture({ ...next, isOnline: !!onlineInfo, zoomLink: onlineInfo?.zoomLink, isCancelled: false, relativeDay: i });
                    return;
                }
            }
            setNextLecture(null);
        } catch (error) {
            console.error('Error calculating next lecture:', error);
            setNextLecture(null);
        }
    }

    const pendingCount = upcomingBookings.filter(b => b.status === 'pending').length;
    const cols = (desktop, mobile) => isMobile ? mobile : desktop;
    const relDayLabel = (relativeDay) => {
        if (relativeDay === 0) return 'Today';
        if (relativeDay === 1) return 'Tomorrow';
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() + relativeDay);
        return days[targetDate.getDay()];
    };
    const getTimeGreeting = () => {
        const hrs = new Date().getHours();
        if (hrs < 12) return 'Good Morning';
        if (hrs < 18) return 'Good Afternoon';
        return 'Good Evening';
    };

    if (loading) {
        return (
            <div style={{
                display: 'flex', justifyContent: 'center', alignItems: 'center',
                height: '80vh', color: T.textMain, background: '#121214',
                fontSize: 16, fontWeight: 600, fontFamily: 'Outfit, sans-serif'
            }}>
                Loading Dashboard...
            </div>
        );
    }

    return (
        <div style={{ padding: isMobile ? '12px' : '24px', maxWidth: 1200, margin: '0 auto' }}>
            <style>{`
                .dashboard-focusable:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: 2px !important;
                    background: ${T.surfaceHover} !important;
                }
                .booking-row-focusable:focus-visible {
                    outline: 3px solid ${T.gold} !important;
                    outline-offset: -3px !important;
                    background: rgba(255,255,255,0.06) !important;
                }
            `}</style>

            {/* ── Header Bar ── */}
            <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                marginBottom: 24,
            }}>
                <div>
                    <div style={{ fontSize: isMobile ? 11 : 12, color: T.textDim, fontWeight: 500, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
                        {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                    </div>
                    <h1 style={{ margin: 0, fontSize: isMobile ? '1.4rem' : '1.85rem', fontWeight: 800, color: T.textMain, lineHeight: 1.15 }}>
                        {getTimeGreeting()}, <span style={{ color: T.gold }}>{userName}</span>
                    </h1>
                    <p style={{ margin: '5px 0 0', fontSize: isMobile ? 12 : 13, color: T.textMuted }}>
                        University of Sri Jayewardenepura — Hall Booking Portal
                    </p>
                </div>

                {/* Notification Bell */}
                {(pendingCount > 0) && (
                    <button
                        onClick={() => navigate('/my-bookings')}
                        style={{
                            position: 'relative', background: T.surface,
                            border: `1px solid ${T.border}`, borderRadius: 12,
                            padding: '10px 14px', cursor: 'pointer', color: T.textMain,
                            display: 'flex', alignItems: 'center', gap: 8, fontSize: 13,
                            outline: 'none',
                        }}
                        className="dashboard-focusable"
                    >
                        <FaBell style={{ color: T.amber }} />
                        {!isMobile && <span style={{ color: T.textMuted }}>{pendingCount} pending</span>}
                        <div style={{
                            position: 'absolute', top: -6, right: -6,
                            background: T.amber, color: '#000',
                            borderRadius: '50%', width: 18, height: 18,
                            fontSize: 10, fontWeight: 800,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>{pendingCount}</div>
                    </button>
                )}
            </div>

            {/* ── Stats Row ── */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                gap: 12,
                marginBottom: 28,
            }}>
                <StatCard icon={<FaCalendarAlt />} label="Upcoming Bookings" value={upcomingBookings.length} accent={T.blue} sublabel="approved + pending" />
                <StatCard icon={<FaCheckCircle />} label="Approved" value={upcomingBookings.filter(b => b.status === 'approved').length} accent={T.green} sublabel="ready to use" />
                <StatCard icon={<FaClock />} label="Pending" value={upcomingBookings.filter(b => b.status === 'pending').length} accent={T.amber} sublabel="awaiting review" />
                {isLecturerVerified
                    ? <StatCard icon={<FaSync />} label="Reschedules" value={rescheduleData.length} accent={T.red} sublabel="need action" />
                    : <StatCard icon={<FaBuilding />} label="Available Halls" value="—" accent={T.purple} sublabel="check availability" />
                }
            </div>

            {/* ── Two-Column Layout ── */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: cols('1fr 380px', '1fr'),
                gap: 20,
                alignItems: 'start',
            }}>

                {/* LEFT ── Quick Actions + Bookings Table */}
                <div>
                    {/* Quick Actions Hub */}
                    <div style={{
                        background: T.surface,
                        border: `1px solid ${T.border}`,
                        borderRadius: 18, padding: 20, marginBottom: 20,
                    }}>
                        <h2 style={{ margin: '0 0 16px 0', fontSize: 16, fontWeight: 800, color: T.textMain, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 4, height: 16, background: T.gold, borderRadius: 2 }} />
                            Action Hub
                        </h2>

                        {/* Category 1: Facility Bookings */}
                        <div style={{ marginBottom: 20 }}>
                            <h3 style={{ margin: '0 0 8px 0', fontSize: 11, fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Facility & Venue Bookings
                            </h3>
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                                gap: 10,
                            }}>
                                <ActionTile icon={<FaPlusCircle />} label="New Booking" sublabel="Request hall" accent={T.gold}
                                    onClick={() => authService.auth.currentUser ? navigate('/booking') : navigate('/login', { state: { from: '/booking' } })} />
                                <ActionTile icon={<FaMapMarkerAlt />} label="Availability" sublabel="Check venues" accent={T.blue} onClick={() => navigate('/halls/availability')} />
                                <ActionTile icon={<FaBuilding />} label="Hall List" sublabel="Browse halls" accent={T.purple} onClick={() => navigate('/halls')} />
                                <ActionTile icon={<FaSearch />} label="My Bookings" sublabel="View history" accent="#c084fc" onClick={() => navigate('/my-bookings')} />
                            </div>
                        </div>

                        {/* Category 2: Academic & Attendance */}
                        <div style={{ marginBottom: 20 }}>
                            <h3 style={{ margin: '0 0 8px 0', fontSize: 11, fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Academic & Attendance
                            </h3>
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                                gap: 10,
                            }}>
                                <ActionTile icon={<FaCalendarAlt />} label="Timetable" sublabel="My schedule" accent={T.amber} onClick={() => navigate('/my-timetable')} />
                                
                                {userRole === 'student' && (
                                    <ActionTile icon={<FaCamera />} label="Scan QR" sublabel="Mark attendance" accent={T.green} onClick={() => navigate('/student/attendance')} />
                                )}

                                {isLecturerVerified && (
                                    <>
                                        <ActionTile icon={<FaQrcode />} label="Show QR" sublabel="Start session" accent={T.green} onClick={() => navigate('/lecturer/attendance')} />
                                        <ActionTile icon={<FaChartBar />} label="Att. Reports" sublabel="View analytics" accent="#4ade80" onClick={() => navigate('/admin/attendance')} />
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Category 3: System & Administration */}
                        <div>
                            <h3 style={{ margin: '0 0 8px 0', fontSize: 11, fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Support & Administration
                            </h3>
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: cols('repeat(4, 1fr)', 'repeat(2, 1fr)'),
                                gap: 10,
                            }}>
                                <ActionTile icon={<FaExclamationTriangle />} label="Report Issue" sublabel="Maintenance" accent={T.red}
                                    onClick={() => authService.auth.currentUser ? handleOpenReport() : navigate('/login', { state: { from: '/dashboard' } })} />
                                
                                {isLecturerVerified && (
                                    <ActionTile icon={<FaSync />} label="Reschedules" sublabel="Pending actions" accent={T.red} badge={rescheduleData.length} onClick={() => navigate('/lecturer/reschedule')} />
                                )}

                                {userRole === 'admin' && (
                                    <ActionTile icon={<FaUserShield />} label="Admin Panel" sublabel="System control" accent="#60a5fa" onClick={() => navigate('/admin')} />
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Upcoming Bookings Table */}
                    <div style={{
                        background: T.surface,
                        border: `1px solid ${T.border}`,
                        borderRadius: 18, padding: 20,
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: T.textMain, display: 'flex', alignItems: 'center', gap: 6 }}>
                                <FaClock style={{ color: T.gold }} />
                                Upcoming Bookings
                            </h2>
                            <button 
                                onClick={() => navigate('/my-bookings')} 
                                style={{
                                    background: 'none', border: 'none', color: T.gold, cursor: 'pointer',
                                    fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600,
                                    outline: 'none',
                                }}
                                className="dashboard-focusable"
                            >
                                View all <FaChevronRight size={10} />
                            </button>
                        </div>

                        {upcomingBookings.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {upcomingBookings.map(booking => {
                                    const detailsUrl = userRole === 'admin' ? `/admin/booking/${booking.id}` : `/booking/${booking.id}`;
                                    const rowLabel = `Booking at ${booking.hallName} on ${booking.date} from ${booking.timeSlot}, Status: ${booking.isReschedule ? 'Rescheduled' : booking.status}. Click to view details.`;
                                    return (
                                        <div 
                                            key={booking.id} 
                                            role="link"
                                            tabIndex={0}
                                            onClick={() => navigate(detailsUrl)}
                                            onKeyDown={e => handleKeyPress(e, () => navigate(detailsUrl))}
                                            aria-label={rowLabel}
                                            style={{
                                                display: 'flex', justifyContent: 'space-between',
                                                alignItems: 'center', padding: '11px 14px',
                                                background: 'rgba(255,255,255,0.025)',
                                                borderRadius: 10,
                                                borderLeft: `3.5px solid ${booking.isReschedule ? T.blue : (booking.status === 'approved' ? T.green : T.amber)}`,
                                                transition: 'background 0.15s, outline 0.15s',
                                                cursor: 'pointer',
                                                outline: 'none',
                                            }}
                                            className="booking-row-focusable"
                                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                                            onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.025)'}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                <FaBuilding style={{ color: T.textDim, flexShrink: 0 }} />
                                                <div>
                                                    <div style={{ fontWeight: 600, fontSize: 13, color: T.textMain }}>{booking.hallName}</div>
                                                    <div style={{ fontSize: 11, color: T.textMuted, marginTop: 2, display: 'flex', gap: 10 }}>
                                                        <span><FaCalendarAlt size={9} style={{ marginRight: 3 }} />{booking.date}</span>
                                                        <span><FaClock size={9} style={{ marginRight: 3 }} />{booking.timeSlot}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <StatusBadge status={booking.status} isReschedule={booking.isReschedule} />
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div style={{
                                padding: '30px 0', textAlign: 'center',
                                color: T.textDim, fontSize: 13,
                            }}>
                                <FaCalendarAlt style={{ fontSize: 28, marginBottom: 10, opacity: 0.4 }} />
                                <div>{authService.auth.currentUser ? 'No upcoming bookings.' : 'Sign in to view your bookings.'}</div>
                                {authService.auth.currentUser && (
                                    <button
                                        onClick={() => navigate('/booking')}
                                        style={{
                                            marginTop: 14, padding: '8px 20px',
                                            background: T.maroonLight, border: `0.5px solid ${T.maroonBorder}`,
                                            borderRadius: 8, color: T.gold, cursor: 'pointer',
                                            fontSize: 12, fontWeight: 600,
                                        }}
                                    >+ New Booking</button>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* RIGHT SIDEBAR ── Next Lecture + Reschedule Alerts */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

                    {/* Next Lecture Card */}
                    {nextLecture && (
                        <div 
                            style={{
                                background: nextLecture.isOnline
                                    ? `linear-gradient(135deg, rgba(251, 191, 36, 0.1), ${T.surface})`
                                    : `linear-gradient(135deg, rgba(212, 175, 55, 0.1), ${T.surface})`,
                                border: `1px solid ${nextLecture.isOnline ? 'rgba(251,191,36,0.3)' : T.goldBorder}`,
                                borderRadius: 18, padding: 20,
                            }}
                            role="region"
                            aria-label={`Next session info: ${nextLecture.courseName}`}
                        >
                            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: nextLecture.isOnline ? T.amber : T.gold, marginBottom: 12 }}>
                                {nextLecture.isOnline ? <><FaLaptop style={{ marginRight: 5 }} />Online Now</> : `Next Session — ${relDayLabel(nextLecture.relativeDay)}`}
                            </div>

                            <div style={{ fontSize: 17, fontWeight: 700, color: T.textMain, marginBottom: 10, lineHeight: 1.3 }}>
                                {nextLecture.courseCode ? `${nextLecture.courseCode} (${nextLecture.medium || 'EML'}): ` : ''}{nextLecture.courseName}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.textMuted }}>
                                    <FaClock size={11} />
                                    <span>{nextLecture.startTime} – {nextLecture.endTime}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.textMuted }}>
                                    <FaMapMarkerAlt size={11} />
                                    <span>{nextLecture.isOnline ? 'Virtual (Zoom)' : nextLecture.hallName}</span>
                                </div>
                            </div>

                            {nextLecture.isOnline && nextLecture.zoomLink && (
                                <button
                                    onClick={() => window.open(nextLecture.zoomLink, '_blank')}
                                    style={{
                                        width: '100%', padding: '10px 0',
                                        background: T.amber, border: 'none', borderRadius: 10,
                                        color: '#1a0e00', fontWeight: 700, fontSize: 13,
                                        cursor: 'pointer', display: 'flex', alignItems: 'center',
                                        justifyContent: 'center', gap: 6,
                                        outline: 'none',
                                    }}
                                    className="dashboard-focusable"
                                >
                                    <FaLaptop /> Join Now
                                </button>
                            )}

                            {!nextLecture.isOnline && (
                                <button
                                    onClick={() => navigate('/my-timetable')}
                                    style={{
                                        width: '100%', padding: '9px 0',
                                        background: 'rgba(255,255,255,0.05)', border: `1px solid ${T.border}`,
                                        borderRadius: 10, color: T.textMuted, fontWeight: 600,
                                        fontSize: 12, cursor: 'pointer',
                                        outline: 'none',
                                    }}
                                    className="dashboard-focusable"
                                >
                                    View Full Timetable
                                </button>
                            )}
                        </div>
                    )}

                    {/* Reschedule Alerts (Lecturers) */}
                    {isLecturerVerified && rescheduleData.length > 0 && (
                        <div style={{
                            background: T.redLight,
                            border: `0.5px solid rgba(231,76,60,0.25)`,
                            borderRadius: 18, padding: 20,
                        }}>
                            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: T.red, marginBottom: 12 }}>
                                <FaExclamationTriangle style={{ marginRight: 5 }} />
                                Reschedule Alerts
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {rescheduleData.slice(0, 3).map(item => (
                                    <div key={item.id} style={{
                                        background: 'rgba(231,76,60,0.06)', borderRadius: 10, padding: '10px 12px',
                                        borderLeft: '3px solid rgba(231,76,60,0.5)',
                                    }}>
                                        <div style={{ fontSize: 12, fontWeight: 600, color: T.textMain }}>{item.courseName}</div>
                                        <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>
                                            Cancelled: {item.cancelledDate}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            {rescheduleData.length > 3 && (
                                <button onClick={() => navigate('/lecturer/reschedule')} style={{
                                    marginTop: 12, width: '100%', padding: '8px 0',
                                    background: 'rgba(231,76,60,0.1)', border: `0.5px solid rgba(231,76,60,0.3)`,
                                    borderRadius: 8, color: T.red, cursor: 'pointer',
                                    fontSize: 12, fontWeight: 600,
                                }}>
                                    +{rescheduleData.length - 3} more — View all
                                </button>
                            )}
                        </div>
                    )}

                    {/* Booking CTA (if no bookings) */}
                    {upcomingBookings.length === 0 && authService.auth.currentUser && (
                        <div style={{
                            background: T.goldLight,
                            border: `0.5px solid ${T.goldBorder}`,
                            borderRadius: 18, padding: 24, textAlign: 'center',
                        }}>
                            <FaBuilding style={{ fontSize: 32, color: T.gold, marginBottom: 10, opacity: 0.8 }} />
                            <div style={{ fontSize: 14, fontWeight: 700, color: T.textMain, marginBottom: 6 }}>Book a Hall</div>
                            <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 16 }}>
                                Reserve lecture halls, seminar rooms, and event spaces quickly.
                            </div>
                            <button
                                onClick={() => navigate('/booking')}
                                style={{
                                    padding: '10px 24px',
                                    background: T.maroon, border: 'none',
                                    borderRadius: 10, color: T.gold,
                                    fontWeight: 700, fontSize: 13, cursor: 'pointer',
                                }}
                            >
                                + New Booking
                            </button>
                        </div>
                    )}

                    {/* ── Highlights / Announcements Slider ── */}
                    {sliderImages.length > 0 && (
                        <div style={{
                            position: 'relative',
                            height: 180,
                            borderRadius: 18,
                            overflow: 'hidden',
                            border: `0.5px solid ${T.border}`,
                            background: T.surface,
                            boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
                        }}>
                            {sliderImages.map((img, idx) => (
                                <div
                                    key={img.id}
                                    onClick={() => {
                                        if (img.linkType === 'detail') navigate(`/slider/${img.id}`);
                                        else if (img.linkType === 'external' && img.targetUrl) window.open(img.targetUrl, '_blank');
                                    }}
                                    style={{
                                        position: 'absolute',
                                        inset: 0,
                                        opacity: currentIndex === idx ? 1 : 0,
                                        visibility: currentIndex === idx ? 'visible' : 'hidden',
                                        transition: 'opacity 0.6s ease-in-out, visibility 0.6s ease-in-out',
                                        cursor: img.linkType !== 'none' ? 'pointer' : 'default',
                                    }}
                                >
                                    <img
                                        src={img.imageUrl}
                                        alt={img.title || 'Slide'}
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                    {/* Dark gradient overlay */}
                                    <div style={{
                                        position: 'absolute',
                                        inset: 0,
                                        background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        justifyContent: 'flex-end',
                                        padding: '16px 20px 20px 20px',
                                    }}>
                                        <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                            {img.title}
                                        </h4>
                                        {img.subtitle && (
                                            <div style={{ fontSize: 11, color: '#fff', fontWeight: 500, marginTop: 2 }}>
                                                {img.subtitle}
                                            </div>
                                        )}
                                        {img.description && (
                                            <p style={{
                                                margin: '4px 0 0 0',
                                                fontSize: 10,
                                                color: T.textMuted,
                                                lineHeight: 1.3,
                                                display: '-webkit-box',
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: 'vertical',
                                                overflow: 'hidden',
                                                maxWidth: '85%'
                                            }}>
                                                {img.description}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}

                            {/* Navigation Dot Indicators */}
                            <div style={{
                                position: 'absolute',
                                bottom: 12,
                                right: 16,
                                display: 'flex',
                                gap: 5,
                                zIndex: 10,
                            }}>
                                {sliderImages.map((_, i) => (
                                    <button
                                        key={i}
                                        onClick={() => setCurrentIndex(i)}
                                        style={{
                                            width: currentIndex === i ? 18 : 6,
                                            height: 6,
                                            borderRadius: 3,
                                            background: currentIndex === i ? T.gold : 'rgba(255,255,255,0.4)',
                                            border: 'none',
                                            cursor: 'pointer',
                                            transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                            padding: 0,
                                        }}
                                        aria-label={`Go to slide ${i + 1}`}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Report Issue Modal ── */}
            {showReportModal && (
                <div
                    style={{
                        position: 'fixed', inset: 0,
                        background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)',
                        zIndex: 1000, display: 'flex', justifyContent: 'center',
                        alignItems: 'center', padding: 20,
                    }}
                    onClick={() => setShowReportModal(false)}
                >
                    <div
                        style={{
                            background: '#1b1b1f', borderRadius: 20,
                            border: `1px solid ${T.borderMed}`,
                            padding: 28, width: '100%', maxWidth: 480,
                            maxHeight: '90vh', overflowY: 'auto',
                        }}
                        onClick={e => e.stopPropagation()}
                    >
                        {reportSuccess ? (
                            <div style={{ textAlign: 'center', padding: '30px 0' }}>
                                <FaCheckCircle style={{ fontSize: 48, color: T.green, marginBottom: 14 }} />
                                <div style={{ fontSize: 18, fontWeight: 700, color: T.textMain }}>Report Submitted</div>
                                <div style={{ fontSize: 13, color: T.textMuted, marginTop: 8 }}>The maintenance team will be notified.</div>
                            </div>
                        ) : (
                            <>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
                                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: T.textMain }}>Report a Problem</h2>
                                    <button onClick={() => setShowReportModal(false)} style={{ background: 'none', border: 'none', color: T.textMuted, cursor: 'pointer', fontSize: 18 }}>✕</button>
                                </div>

                                {/* Hall Select */}
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: T.textMuted, marginBottom: 7, letterSpacing: '0.05em', textTransform: 'uppercase' }}>Hall</label>
                                <select
                                    value={selectedHall}
                                    onChange={e => setSelectedHall(e.target.value)}
                                    style={{
                                        width: '100%', padding: '10px 12px', borderRadius: 10,
                                        background: '#222', color: T.textMain,
                                        border: `1px solid ${T.border}`, fontSize: 13, marginBottom: 18,
                                    }}
                                >
                                    <option value="">Select a hall…</option>
                                    {allHalls.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                                </select>

                                {/* Category */}
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: T.textMuted, marginBottom: 10, letterSpacing: '0.05em', textTransform: 'uppercase' }}>Category</label>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
                                    {['Fan', 'AC', 'Multimedia', 'Furniture', 'Electrical', 'Other'].map(cat => (
                                        <button
                                            key={cat}
                                            onClick={() => setReportCategory(cat)}
                                            style={{
                                                padding: '7px 16px', borderRadius: 8,
                                                background: reportCategory === cat ? T.gold : '#222',
                                                color: reportCategory === cat ? '#1a1000' : T.textMuted,
                                                border: reportCategory === cat ? 'none' : `1px solid ${T.border}`,
                                                cursor: 'pointer', fontSize: 12, fontWeight: reportCategory === cat ? 700 : 500,
                                                transition: 'all 0.15s',
                                                outline: 'none',
                                            }}
                                            className="dashboard-focusable"
                                        >{cat}</button>
                                    ))}
                                </div>

                                {/* Description */}
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: T.textMuted, marginBottom: 7, letterSpacing: '0.05em', textTransform: 'uppercase' }}>Description</label>
                                <textarea
                                    value={reportDesc}
                                    onChange={e => setReportDesc(e.target.value)}
                                    placeholder="Describe the issue in detail…"
                                    rows={4}
                                    style={{
                                        width: '100%', padding: '10px 12px', borderRadius: 10,
                                        background: '#222', color: T.textMain,
                                        border: `1px solid ${T.border}`, fontSize: 13,
                                        resize: 'vertical', marginBottom: 22, boxSizing: 'border-box',
                                    }}
                                />

                                <div style={{ display: 'flex', gap: 10 }}>
                                    <button
                                        onClick={() => setShowReportModal(false)}
                                        style={{
                                            flex: 1, padding: '11px 0', borderRadius: 10,
                                            background: 'transparent', color: T.textMuted,
                                            border: `1px solid ${T.border}`, cursor: 'pointer', fontSize: 13,
                                            outline: 'none',
                                        }}
                                        className="dashboard-focusable"
                                    >Cancel</button>
                                    <button
                                        onClick={submitReport}
                                        disabled={reporting}
                                        style={{
                                            flex: 2, padding: '11px 0', borderRadius: 10,
                                            background: T.maroon, border: 'none',
                                            color: T.gold, fontWeight: 700, fontSize: 13,
                                            cursor: reporting ? 'not-allowed' : 'pointer',
                                            opacity: reporting ? 0.7 : 1,
                                            outline: 'none',
                                        }}
                                        className="dashboard-focusable"
                                    >{reporting ? 'Submitting…' : 'Submit Report'}</button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ── FAB (mobile only) ── */}
            {isMobile && (
                <button
                    className="fab-booking"
                    onClick={() => authService.auth.currentUser ? navigate('/booking') : navigate('/login', { state: { from: '/booking' } })}
                    title="New Booking"
                    style={{ outline: 'none' }}
                >
                    <div className="plus-icon">+</div>
                </button>
            )}
        </div>
    );
};

export default Dashboard;
