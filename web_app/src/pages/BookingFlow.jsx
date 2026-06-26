import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
    FaCalendarAlt, FaSchool, FaBuilding, FaFlask, 
    FaLayerGroup, FaSearch, FaChevronRight, FaChevronLeft,
    FaClock, FaMapMarkerAlt, FaCheckCircle, FaTrash, FaUser, FaInfoCircle, FaMoneyBillWave
} from 'react-icons/fa';
import { hallService, bookingService, holidayService, timetableService, miscService, courseService, settingsService, userService } from '../services/firestore';
import { authService } from '../services/auth';
import { db } from '../services/firebase';
import { doc, getDoc } from 'firebase/firestore';
import '../styles/BookingFlow.css';

const HALL_TYPES = [
    { key: 'lecture', label: 'Lecture Hall', icon: <FaSchool /> },
    { key: 'auditorium', label: 'Auditorium', icon: <FaSearch /> }, // Using search as placeholder or megaphone if available
    { key: 'exam', label: 'Exam Hall', icon: <FaLayerGroup /> },
    { key: 'lab', label: 'Lab', icon: <FaFlask /> },
];

const TIME_SLOTS = [
    '08:00-10:00', '10:00-12:00', '12:00-14:00',
    '14:00-16:00', '16:00-18:00', '18:00-20:00', '20:00-22:00'
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const timeToMins = (timeStr) => {
    if (!timeStr) return 0;
    const [hrs, mins] = timeStr.split(':').map(Number);
    return (hrs * 60) + (mins || 0);
};

export default function BookingFlow() {
    const navigate = useNavigate();
    const location = useLocation();
    const [currentStep, setCurrentStep] = useState(0); // 0: Date, 1: Venue, 2: Time, 3: Type, 4: Course/Details, 5: Form/Price, 6: Success
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);

    // Selection State
    const [selectedDate, setSelectedDate] = useState('');
    const [selectedHall, setSelectedHall] = useState(null);
    const [selectedSlot, setSelectedSlot] = useState('');
    const [pickerDate, setPickerDate] = useState(new Date());
    const [selectionStart, setSelectionStart] = useState(null);
    const [selectionEnd, setSelectionEnd] = useState(null);
    const [originalDate, setOriginalDate] = useState(null);

    // Form State
    const [purposeType, setPurposeType] = useState('other'); // 'lecture' or 'other'
    const [selectedCourse, setSelectedCourse] = useState(null);
    const [purpose, setPurpose] = useState('');
    const [organization, setOrganization] = useState('');
    const [responsiblePersons, setResponsiblePersons] = useState([]);
    const [personCode, setPersonCode] = useState('');
    const [loadingPerson, setLoadingPerson] = useState(false);
    const [showScanner, setShowScanner] = useState(false);
    const scannerRef = useRef(null);
    const processedStateRef = useRef(null);

    useEffect(() => {
        if (showScanner) {
            // Give the DOM a tiny moment to render the container
            const timer = setTimeout(() => {
                const scanner = new Html5QrcodeScanner(
                    "reader-flow",
                    { fps: 10, qrbox: { width: 250, height: 250 } },
                    /* verbose= */ false
                );
                
                scanner.render(onScanSuccess, onScanFailure);
                scannerRef.current = scanner;
            }, 100);

            return () => {
                clearTimeout(timer);
                if (scannerRef.current) {
                    scannerRef.current.clear().catch(e => console.error(e));
                    scannerRef.current = null;
                }
            };
        }
    }, [showScanner]);

    const onScanSuccess = async (decodedText) => {
        if (!decodedText) return;
        
        // Stop scanning
        if (scannerRef.current) {
            scannerRef.current.clear().catch(e => console.error(e));
            scannerRef.current = null;
        }
        setShowScanner(false);
        
        // Trigger lookup
        await handleAddPersonByCode(decodedText);
    };

    const onScanFailure = (error) => {
        // Normal scanning noisiness, ignore
    };

    const handleAddPersonByCode = async (code) => {
        const trimmedCode = code.trim();
        if (!trimmedCode) return;
        if (responsiblePersons.some(p => p.uid === trimmedCode)) {
            alert('This person has already been added.');
            return;
        }
        if (responsiblePersons.length >= 1) {
            alert('You can only add 1 responsible person.');
            return;
        }

        setLoadingPerson(true);
        try {
            const profile = await authService.getUserProfile(trimmedCode);
            if (profile) {
                setResponsiblePersons(prev => [...prev, {
                    uid: trimmedCode,
                    name: profile.name,
                    email: profile.email,
                    role: profile.role
                }]);
            } else {
                alert('User profile not found. Make sure the code is correct.');
            }
        } catch (error) {
            console.error(error);
            alert('Error looking up profile: ' + error.message);
        } finally {
            setLoadingPerson(false);
        }
    };

    const handleAddPerson = async (e) => {
        e.preventDefault();
        await handleAddPersonByCode(personCode);
        setPersonCode('');
    };

    const handleRemovePerson = (uid) => {
        setResponsiblePersons(prev => prev.filter(p => p.uid !== uid));
    };

    // Data State
    const [allHalls, setAllHalls] = useState([]);
    const [allBookings, setAllBookings] = useState([]);
    const [allTimetable, setAllTimetable] = useState([]);
    const [dbHolidays, setDbHolidays] = useState({});
    const [allCourses, setAllCourses] = useState([]);
    const [departments, setDepartments] = useState([]);
    
    // Filters
    const [typeFilter, setTypeFilter] = useState('all');
    const [deptFilter, setDeptFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [pricingSettings, setPricingSettings] = useState(null);
    const [bookingPackage, setBookingPackage] = useState('half_day'); // 'half_day', 'full_day', 'rehearsal', 'custom'
    const [calculatedCost, setCalculatedCost] = useState(0);
    const [userCategory, setUserCategory] = useState('external'); // 'internal' or 'external'
    const [userRole, setUserRole] = useState(null);
    const [assignedCourseIds, setAssignedCourseIds] = useState([]);

    useEffect(() => {
        // Check authentication
        const unsubscribe = authService.onAuthStateChanged((user) => {
            if (!user) {
                navigate('/login', { state: { from: '/booking' } });
            }
        });
        
        loadInitialData();
        return () => unsubscribe();
    }, []);

    const pickerYear = pickerDate.getFullYear();
    useEffect(() => {
        const loadHols = async () => {
            try {
                const holidays = await holidayService.getHolidaysByYear(pickerYear);
                setDbHolidays(holidays || {});
            } catch (err) {
                console.error('Error loading holidays:', err);
            }
        };
        loadHols();
    }, [pickerYear]);

    const loadInitialData = async () => {
        try {
            setLoading(true);
            const [halls, bookings, timetable, courses, depts] = await Promise.all([
                hallService.getAllHalls(),
                bookingService.getAllBookings(),
                timetableService.getAllTimetableEntries(),
                courseService.getAllCourses(),
                miscService.getDepartments()
            ]);

            setAllHalls(halls);
            setAllBookings(bookings);
            setAllTimetable(timetable);
            setAllCourses(courses);
            setDepartments(depts);

            // Fetch pricing settings
            const charges = await settingsService.getSettings('hall_charges');
            setPricingSettings(charges);

            // Determine user category
            const user = authService.auth.currentUser;
            if (user) {
                const role = await authService.getUserRole(user.uid);
                setUserRole(role);
                const isInternal = ['student', 'lecturer', 'staff', 'admin', 'board'].includes(role);
                setUserCategory(isInternal ? 'internal' : 'external');
                
                const userDoc = await getDoc(doc(db, 'users', user.uid));
                if (userDoc.exists()) {
                    const userData = userDoc.data();
                    if (userData.savedCourses) {
                        setAssignedCourseIds(userData.savedCourses);
                    }
                }
            }
        } catch (error) {
            console.error('Error loading initial data:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!loading && allHalls.length > 0 && allCourses.length > 0) {
            if (processedStateRef.current === location.state) {
                return;
            }
            processedStateRef.current = location.state;

            if (location.state) {
                const { hallId, rescheduleMode, courseId, courseCode, originalDate } = location.state;
                
                if (hallId) {
                    const hall = allHalls.find(h => h.id === hallId);
                    if (hall) setSelectedHall(hall);
                }

                if (rescheduleMode) {
                    setPurposeType('lecture');
                    if (courseId || courseCode) {
                        const course = allCourses.find(c => {
                            if (courseId && c.id === courseId) return true;
                            if (courseCode && c.code) {
                                const cleanC = c.code.replace(/\s+/g, '').toLowerCase();
                                const cleanReq = courseCode.replace(/\s+/g, '').toLowerCase();
                                return cleanC === cleanReq;
                            }
                            return false;
                        });
                        
                        if (course) {
                            console.log('Automatically selecting course:', course.name);
                            setSelectedCourse(course);
                            // Ensure it's in the assigned list for the current view
                            setAssignedCourseIds(prev => {
                                if (prev.includes(course.id)) return prev;
                                return [...prev, course.id];
                            });
                        }
                    }
                    if (originalDate) {
                        setOriginalDate(originalDate);
                    }
                }
            } else {
                setPurposeType('other');
                setSelectedCourse(null);
                setSelectedHall(null);
                setOriginalDate(null);
            }

            setCurrentStep(0);
            setSelectedDate('');
            setSelectedSlot('');
            setSelectionStart(null);
            setSelectionEnd(null);
        }
    }, [location.state, loading, allHalls, allCourses]);

    // Auto-update booking package based on selected time duration
    useEffect(() => {
        if (selectedSlot) {
            const [start, end] = selectedSlot.split('-');
            const duration = timeToMins(end) - timeToMins(start);
            
            if (duration <= 60) {
                setBookingPackage('rehearsal');
            } else if (duration <= 240) {
                setBookingPackage('half_day');
            } else {
                setBookingPackage('full_day');
            }
        }
    }, [selectedSlot]);

    const timeToMins = (timeStr) => {
        if (!timeStr) return 0;
        const [h, m] = timeStr.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    };

    const getHallAvailability = (hallId, dateStr) => {
        if (!dateStr) return { status: 'Select Date', color: '#666' };
        
        const dateObj = new Date(dateStr);
        const dayName = DAYS[dateObj.getDay()];

        const bookings = allBookings.filter(b => b.hallId === hallId && b.date === dateStr && b.status === 'approved');
        const lectures = allTimetable.filter(l => l.hallId === hallId && l.dayOfWeek === dayName);

        const activeLectures = lectures.filter(l => {
            const isCancelled = l.cancelledDates && l.cancelledDates.some(c => c.date === dateStr);
            return !isCancelled;
        });

        // Current time check if date is today
        const today = new Date().toISOString().split('T')[0];
        const isToday = dateStr === today;
        const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

        // Robust timeSlot parser for both "08:00 - 10:00" and "08:00-10:00"
        const parseTimeSlot = (slot) => {
            if (!slot) return [0, 0];
            if (slot.includes(' - ')) return slot.split(' - ').map(timeToMins);
            const match = slot.match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
            if (match) return [timeToMins(match[1]), timeToMins(match[2])];
            return slot.split('-').map(timeToMins);
        };

        const busyPeriods = [
            ...bookings.map(b => parseTimeSlot(b.timeSlot)),
            ...activeLectures.map(l => [timeToMins(l.startTime), timeToMins(l.endTime)])
        ].sort((a, b) => a[0] - b[0]);

        if (isToday && nowMinutes > 22 * 60) return { status: 'Closed', color: '#666' };

        const currentBusy = busyPeriods.find(p => (isToday ? nowMinutes : 480) >= p[0] && (isToday ? nowMinutes : 480) < p[1]);
        if (currentBusy) return { status: `Busy until ${formatMinutes(currentBusy[1])}`, color: '#e74c3c' };

        const nextBusy = busyPeriods.find(p => p[0] > (isToday ? nowMinutes : 480));
        if (nextBusy) return { status: `Available until ${formatMinutes(nextBusy[0])}`, color: '#2ecc71' };

        return { status: 'Available today', color: '#2ecc71' };
    };

    const formatMinutes = (mins) => {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    };

    const calculateBookingCost = () => {
        if (!selectedHall || !selectedHall.isCharged || !pricingSettings) return 0;

        const category = userCategory; // 'internal' or 'external'
        const rates = pricingSettings[category];

        if (!rates) return 0;

        let cost = 0;
        
        if (bookingPackage === 'half_day') {
            cost = rates.half_day?.full || 0;
        } else if (bookingPackage === 'full_day') {
            cost = rates.full_day?.full || 0;
        } else if (bookingPackage === 'rehearsal') {
            cost = rates.rehearsal_hour || 0;
        } else if (bookingPackage === 'custom') {
            // Default to additional hour rate if custom (this is a simple fallback)
            cost = rates.additional_hour || 0;
        }

        // Add weekend overtime if it's Saturday/Sunday
        const dateObj = new Date(selectedDate);
        const day = dateObj.getDay(); // 0 is Sunday, 6 is Saturday
        if (day === 0 || day === 6) {
            cost += rates.weekend_overtime || 0;
        }

        return cost;
    };

    useEffect(() => {
        if (selectedHall && selectedHall.isCharged) {
            setCalculatedCost(calculateBookingCost());
        } else {
            setCalculatedCost(0);
        }
    }, [selectedHall, bookingPackage, selectedDate, pricingSettings, userCategory]);

    const handleConfirmBooking = async () => {
        if (purposeType === 'other' && (!purpose || !organization || responsiblePersons.length === 0)) {
            alert('Please fill in all details including at least one responsible person.');
            return;
        }

        if (purposeType === 'lecture' && !selectedCourse) {
            alert('Please select a course for this extra lecture.');
            setCurrentStep(4); // Navigate back to details/course selection if missing
            return;
        }

        try {
            setSubmitting(true);
            const user = authService.auth.currentUser;
            const profile = await userService.getUserProfile(user.uid);

            const bookingData = {
                hallId: selectedHall.id,
                hallName: selectedHall.name,
                date: selectedDate,
                timeSlot: selectedSlot.replace(/\s+/g, ''),
                purpose: purposeType === 'lecture' ? `Rescheduled: ${selectedCourse?.name}` : purpose,
                organization: purposeType === 'lecture' ? 'Academic Department' : organization,
                responsiblePersons: purposeType === 'lecture' 
                    ? [{ name: profile?.name || user.displayName, email: user.email || '', role: 'Lecturer', uid: user.uid }] 
                    : responsiblePersons,
                userId: user.uid,
                status: 'pending',
                type: purposeType === 'lecture' ? 'reschedule' : 'other',
                courseId: selectedCourse?.id || null,
                courseCode: selectedCourse?.code || null,
                courseName: selectedCourse?.name || null,
                originalDate: originalDate,
                charges: calculatedCost,
                bookingPackage: selectedHall.isCharged ? bookingPackage : null,
                userCategory: userCategory
            };

            await bookingService.createBooking(bookingData);
            setCurrentStep(6);
        } catch (error) {
            console.error('Booking failed:', error);
            alert('Failed to create booking: ' + error.message);
        } finally {
            setSubmitting(false);
        }
    };

    const nextStep = () => setCurrentStep(prev => prev + 1);
    const prevStep = () => setCurrentStep(prev => prev - 1);

    if (loading) return <div className="booking-loading"><div className="loader"></div><p>Preparing Booking System...</p></div>;

    return (
        <div className="booking-flow-container">
            <div className="booking-header">
                <button className="back-btn" onClick={() => (currentStep === 0 ? navigate('/dashboard') : prevStep())}>
                    <FaChevronLeft /> <span>Back</span>
                </button>
                <h1>New Venue Booking</h1>
                <div className="step-indicator">
                    {[0, 1, 2, 3, 4, 5].map(i => (
                        <div key={i} className={`step-dot ${currentStep >= i ? 'active' : ''}`}>
                            <div className="dot-inner"></div>
                            <span>{['Date', 'Venue', 'Time', 'Type', 'Details', 'Confirm'][i]}</span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="booking-card glass-panel">
                {currentStep === 0 && (
                    <div className="step-content animate-in">
                        <h2 className="step-title" style={{ justifyContent: 'center', marginBottom: '10px' }}>
                            <FaCalendarAlt /> Select Date
                        </h2>
                        <p className="step-hint" style={{ textAlign: 'center', marginBottom: '30px' }}>
                            Choose the date you want to reserve the venue.
                        </p>
                        
                        <div className="date-picker-wrapper" style={{ margin: '0 0 40px 0' }}>
                            {(() => {
                                const year = pickerDate.getFullYear();
                                const month = pickerDate.getMonth();
                                const firstDay = new Date(year, month, 1).getDay();
                                const daysInMonth = new Date(year, month + 1, 0).getDate();
                                const daysInPrev = new Date(year, month, 0).getDate();
                                
                                const cells = [];
                                const formatDateKey = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

                                for (let i = firstDay - 1; i >= 0; i--) {
                                    cells.push({ day: daysInPrev - i, dateKey: formatDateKey(year, month - 1, daysInPrev - i), isCurrentMonth: false });
                                }
                                for (let d = 1; d <= daysInMonth; d++) {
                                    cells.push({ day: d, dateKey: formatDateKey(year, month, d), isCurrentMonth: true });
                                }
                                const remaining = 42 - cells.length;
                                for (let d = 1; d <= remaining; d++) {
                                    cells.push({ day: d, dateKey: formatDateKey(year, month + 1, d), isCurrentMonth: false });
                                }

                                const todayKey = new Date().toISOString().split('T')[0];
                                const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
                                const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

                                return (
                                    <div className="custom-calendar-picker" style={{ padding: '24px', borderRadius: '24px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--glass-border)', maxWidth: '420px', margin: '0 auto', boxShadow: '0 10px 30px rgba(0,0,0,0.3)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                                            <button onClick={() => setPickerDate(new Date(year, month - 1, 1))} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', width: '40px', height: '40px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }} onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,0.1)'} onMouseLeave={e => e.currentTarget.style.background='rgba(255,255,255,0.05)'}><FaChevronLeft /></button>
                                            <div style={{ fontSize: '1.3rem', fontWeight: 'bold', color: 'var(--accent-gold)' }}>{MONTHS[month]} {year}</div>
                                            <button onClick={() => setPickerDate(new Date(year, month + 1, 1))} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', width: '40px', height: '40px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }} onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,0.1)'} onMouseLeave={e => e.currentTarget.style.background='rgba(255,255,255,0.05)'}><FaChevronRight /></button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px', marginBottom: '12px' }}>
                                            {DAYS_OF_WEEK.map((d, i) => <div key={d} style={{ textAlign: 'center', fontSize: '0.8rem', color: i === 0 ? '#e74c3c' : i === 6 ? '#3498db' : 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>{d}</div>)}
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px' }}>
                                            {cells.map((cell, idx) => {
                                                const isPast = cell.dateKey < todayKey;
                                                const isToday = cell.dateKey === todayKey;
                                                const isSelected = cell.dateKey === selectedDate;
                                                const holiday = dbHolidays[cell.dateKey];
                                                
                                                // Get dots for bookings
                                                const dayBookings = allBookings.filter(b => b.date === cell.dateKey);
                                                const dots = [];
                                                if (dayBookings.some(b => b.status === 'approved')) dots.push('#3498db');
                                                if (dayBookings.some(b => b.status === 'pending')) dots.push('#e74c3c');
                                                
                                                let bg = 'transparent';
                                                let color = cell.isCurrentMonth ? 'var(--text-main)' : 'rgba(255,255,255,0.2)';
                                                let border = '1px solid transparent';
                                                
                                                if (holiday?.type === 'holiday') { bg = 'rgba(46,204,113,0.15)'; color = '#2ecc71'; }
                                                else if (holiday?.type === 'full-poya') { bg = 'rgba(230,126,34,0.15)'; color = '#e67e22'; }
                                                else if (holiday?.type === 'poya') { bg = 'rgba(253,216,53,0.15)'; color = '#f1c40f'; }
                                                
                                                if (isToday) {
                                                    border = '1px solid var(--accent-gold)';
                                                    if (!holiday) color = 'var(--accent-gold)';
                                                }
                                                if (isSelected) {
                                                    bg = 'var(--primary-maroon)';
                                                    color = 'white';
                                                    border = '1px solid var(--accent-gold)';
                                                }
                                                if (isPast && !isSelected) {
                                                    color = 'rgba(255,255,255,0.15)';
                                                    bg = 'transparent';
                                                }

                                                return (
                                                    <button 
                                                        key={idx}
                                                        disabled={isPast}
                                                        onClick={() => setSelectedDate(cell.dateKey)}
                                                        style={{
                                                            aspectRatio: '1',
                                                            borderRadius: '50%',
                                                            background: bg,
                                                            color: color,
                                                            border: border,
                                                            cursor: isPast ? 'not-allowed' : 'pointer',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            fontSize: '1rem',
                                                            fontWeight: isSelected || isToday || holiday ? 'bold' : 'normal',
                                                            transition: 'all 0.2s',
                                                            opacity: isPast ? 0.5 : 1,
                                                            padding: 0,
                                                            position: 'relative'
                                                        }}
                                                        onMouseEnter={e => { if (!isPast && !isSelected) e.currentTarget.style.background = 'rgba(255,255,255,0.08)' }}
                                                        onMouseLeave={e => { if (!isPast && !isSelected) e.currentTarget.style.background = bg }}
                                                    >
                                                        <span>{cell.day}</span>
                                                        {dots.length > 0 && !isPast && (
                                                            <div style={{ display: 'flex', gap: '2px', position: 'absolute', bottom: '6px' }}>
                                                                {dots.map((c, i) => <div key={i} style={{ width: '4px', height: '4px', borderRadius: '50%', background: c }} />)}
                                                            </div>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {selectedDate && (() => {
                                            const selHoliday = dbHolidays[selectedDate];
                                            const selBookings = allBookings.filter(b => b.date === selectedDate);
                                            return (
                                                <div style={{ marginTop: '20px', textAlign: 'left', color: 'var(--text-main)', fontSize: '0.9rem', padding: '16px', background: 'rgba(212,175,55,0.05)', borderRadius: '16px', border: '1px solid rgba(212,175,55,0.2)' }}>
                                                    <div style={{ textAlign: 'center', marginBottom: selHoliday || selBookings.length > 0 ? '16px' : '0' }}>
                                                        Selected Date: <strong style={{ color: 'var(--accent-gold)', fontSize: '1rem' }}>{new Date(selectedDate).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</strong>
                                                    </div>
                                                    
                                                    {selHoliday && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', background: 'rgba(46,204,113,0.1)', borderRadius: '8px', marginBottom: '12px', borderLeft: '3px solid #2ecc71' }}>
                                                            <strong style={{ color: '#2ecc71' }}>{selHoliday.name}</strong>
                                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>({selHoliday.type === 'holiday' ? 'University Holiday' : 'Poya Day'})</span>
                                                        </div>
                                                    )}
                                                    
                                                    {selBookings.length > 0 && (
                                                        <div>
                                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Current Bookings on this date</div>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto', paddingRight: '5px' }}>
                                                                {selBookings.map((b, i) => (
                                                                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', borderLeft: `3px solid ${b.status === 'approved' ? '#3498db' : '#e74c3c'}` }}>
                                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                            <strong style={{ color: 'white', fontSize: '0.9rem' }}>{b.hallName}</strong>
                                                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{b.purpose || 'Reserved'}</span>
                                                                        </div>
                                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                                                                            <span style={{ color: 'var(--accent-gold)', fontSize: '0.85rem', fontWeight: 'bold' }}>{b.timeSlot}</span>
                                                                            <span style={{ color: b.status === 'approved' ? '#3498db' : '#e74c3c', fontSize: '0.7rem', fontWeight: 'bold', textTransform: 'uppercase' }}>{b.status}</span>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                );
                            })()}
                        </div>
                        <button 
                            className="next-btn premium-btn" 
                            disabled={!selectedDate} 
                            onClick={nextStep}
                            style={{ margin: '0 auto', minWidth: '200px' }}
                        >
                            Next Step <FaChevronRight />
                        </button>
                    </div>
                )}

                {currentStep === 1 && (
                    <div className="step-content animate-in">
                        <h2 className="step-title"><FaMapMarkerAlt /> Choose Venue</h2>
                        
                        <div className="filter-bar">
                            <div className="search-wrap">
                                <FaSearch />
                                <input 
                                    type="text" 
                                    placeholder="Search halls..." 
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                <select value={typeFilter} onChange={(e) => {
                                    setTypeFilter(e.target.value);
                                    if (e.target.value !== 'lecture') setDeptFilter('all');
                                }}>
                                    <option value="all">All Types</option>
                                    {HALL_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                                </select>

                                {typeFilter === 'lecture' && (
                                    <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                                        <option value="all">All Departments</option>
                                        {departments.map(d => (
                                            <option key={d.id || d.name} value={d.id || d.name}>{d.name}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        </div>

                        <div className="venue-list">
                            {allHalls.length === 0 ? (
                                <div className="empty-list">No venues found in the system.</div>
                            ) : (
                                allHalls
                                    .filter(h => {
                                        const name = h.name || 'Unnamed Venue';
                                        const types = Array.isArray(h.types) ? h.types : (h.type ? [h.type] : []);
                                        const matchesSearch = name.toLowerCase().includes(searchQuery.toLowerCase());
                                        const matchesType = typeFilter === 'all' || types.includes(typeFilter);
                                        const matchesDept = deptFilter === 'all' || h.department === deptFilter || h.departmentId === deptFilter;
                                        return matchesSearch && matchesType && matchesDept;
                                    })
                                    .map(hall => {
                                        const types = Array.isArray(hall.types) ? hall.types : (hall.type ? [hall.type] : []);
                                        const avail = getHallAvailability(hall.id, selectedDate);
                                        const isSelected = selectedHall?.id === hall.id;
                                        return (
                                            <div 
                                                key={hall.id} 
                                                className={`venue-item ${isSelected ? 'selected' : ''}`}
                                                onClick={() => setSelectedHall(hall)}
                                            >
                                                <div className="venue-icon">
                                                    {HALL_TYPES.find(t => types.includes(t.key))?.icon || <FaBuilding />}
                                                </div>
                                                <div className="venue-info">
                                                    <h3>{hall.name || 'Unnamed Venue'}</h3>
                                                    <p>{hall.capacity || 0} Seats • {hall.type || (types[0]) || 'Venue'}</p>
                                                </div>
                                                <div className="venue-status" style={{ color: avail.color }}>
                                                    {avail.status}
                                                </div>
                                                {isSelected && <FaCheckCircle className="check-icon" />}
                                            </div>
                                        );
                                    })
                            )}
                        </div>

                        <button 
                            className="next-btn premium-btn" 
                            disabled={!selectedHall} 
                            onClick={nextStep}
                        >
                            Next: Select Slot <FaChevronRight />
                        </button>
                    </div>
                )}

                {currentStep === 2 && (() => {
                    const START_HOUR = 8;
                    const END_HOUR = 22;
                    const TOTAL_HOURS = END_HOUR - START_HOUR;
                    
                    const dateObj = new Date(selectedDate);
                    const dayName = DAYS[dateObj.getDay()];
                    
                    const relevantBookings = allBookings.filter(b => b.hallId === selectedHall.id && b.date === selectedDate && b.status !== 'rejected' && b.status !== 'cancelled');
                    const relevantLectures = allTimetable.filter(l => l.hallId === selectedHall.id && l.dayOfWeek === dayName);
                    const activeLectures = relevantLectures.filter(l => {
                        return !(l.cancelledDates && l.cancelledDates.some(c => c.date === selectedDate));
                    });

                    // Helper: parse "HH:MM - HH:MM" or "HH:MM-HH:MM" into [startMins, endMins]
                    const parseSlot = (slot) => {
                        if (!slot) return null;
                        let parts;
                        if (slot.includes(' - ')) {
                            parts = slot.split(' - ');
                        } else {
                            // Avoid splitting on colon by splitting only on the middle hyphen
                            // e.g., "08:00-10:00" → find the hyphen that's between two time segments
                            parts = slot.match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/)?.slice(1) || slot.split('-');
                        }
                        if (!parts || parts.length < 2) return null;
                        return parts.map(p => timeToMins(p.trim()));
                    };

                    const busyPeriods = [
                        ...relevantBookings.map(b => parseSlot(b.timeSlot)).filter(Boolean),
                        ...activeLectures.map(l => [timeToMins(l.startTime), timeToMins(l.endTime)])
                    ].sort((a, b) => a[0] - b[0]);

                    const handleTimelinePress = (mins) => {
                        const roundedMins = Math.round(mins / 15) * 15;
                        if (selectionStart === null || (selectionStart !== null && selectionEnd !== null)) {
                            setSelectionStart(roundedMins);
                            setSelectionEnd(null);
                            setSelectedSlot('');
                        } else {
                            if (roundedMins > selectionStart) {
                                const hasClash = busyPeriods.some(p => selectionStart < p[1] && roundedMins > p[0]);
                                if (hasClash) {
                                    alert('The selected range overlaps with an existing booking or lecture.');
                                    return;
                                }
                                setSelectionEnd(roundedMins);
                                setSelectedSlot(`${formatMinutes(selectionStart)}-${formatMinutes(roundedMins)}`);
                            } else {
                                setSelectionStart(roundedMins);
                            }
                        }
                    };

                    const handleReset = () => {
                        setSelectionStart(null);
                        setSelectionEnd(null);
                        setSelectedSlot('');
                    };

                    return (
                        <div className="step-content animate-in">
                            <h2 className="step-title"><FaClock /> Select Time Slot</h2>
                            <p className="step-hint" style={{ marginBottom: '10px' }}>
                                Click on the timeline to set your <strong>start time</strong>, then click again to set your <strong>end time</strong>.
                            </p>
                            
                            <div className="timeline-container glass-panel" style={{ padding: '30px 20px', borderRadius: '24px', position: 'relative', background: 'rgba(0,0,0,0.2)', marginBottom: '30px', overflowX: 'auto' }}>
                                <div style={{ display: 'flex', width: `${TOTAL_HOURS * 80}px`, height: '80px', position: 'relative', marginLeft: '20px' }}>
                                    
                                    {/* Hour Markers */}
                                    {Array.from({ length: TOTAL_HOURS + 1 }).map((_, i) => (
                                        <div key={i} style={{ position: 'absolute', left: `${(i / TOTAL_HOURS) * 100}%`, top: '-25px', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: 'translateX(-50%)' }}>
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 'bold' }}>{String(START_HOUR + i).padStart(2, '0')}:00</span>
                                            <div style={{ width: '2px', height: '105px', background: 'rgba(255,255,255,0.1)', marginTop: '5px' }}></div>
                                        </div>
                                    ))}

                                    {/* Base track */}
                                    <div style={{ position: 'absolute', top: '10px', bottom: '10px', left: 0, right: 0, background: 'rgba(255,255,255,0.05)', borderRadius: '12px', overflow: 'hidden' }}>
                                        
                                        {/* Busy Periods */}
                                        {busyPeriods.map((p, i) => {
                                            const startPx = Math.max(0, p[0] - START_HOUR * 60);
                                            const endPx = Math.min(TOTAL_HOURS * 60, p[1] - START_HOUR * 60);
                                            if (endPx <= 0 || startPx >= TOTAL_HOURS * 60) return null;
                                            
                                            const leftPct = (startPx / (TOTAL_HOURS * 60)) * 100;
                                            const widthPct = ((endPx - startPx) / (TOTAL_HOURS * 60)) * 100;
                                            
                                            return (
                                                <div key={`busy-${i}`} style={{ position: 'absolute', left: `${leftPct}%`, width: `${widthPct}%`, top: 0, bottom: 0, background: 'rgba(231, 76, 60, 0.5)', border: '1px solid #e74c3c' }}>
                                                    <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', color: 'white', fontSize: '0.7rem', fontWeight: 'bold' }}>Booked</div>
                                                </div>
                                            );
                                        })}

                                        {/* Selection highlight */}
                                        {selectionStart !== null && (
                                            <div style={{
                                                position: 'absolute',
                                                left: `${((Math.max(0, selectionStart - START_HOUR * 60)) / (TOTAL_HOURS * 60)) * 100}%`,
                                                width: selectionEnd !== null ? `${((selectionEnd - selectionStart) / (TOTAL_HOURS * 60)) * 100}%` : '4px',
                                                top: 0, bottom: 0,
                                                background: selectionEnd !== null ? 'rgba(46, 204, 113, 0.5)' : '#2ecc71',
                                                border: selectionEnd !== null ? '2px solid #2ecc71' : 'none',
                                                zIndex: 10,
                                                transition: 'all 0.2s'
                                            }} />
                                        )}
                                    </div>

                                    {/* Clickable Overlay */}
                                    {Array.from({ length: TOTAL_HOURS * 4 }).map((_, i) => {
                                        const slotMins = START_HOUR * 60 + i * 15;
                                        const isBusy = busyPeriods.some(p => slotMins >= p[0] && slotMins < p[1]);
                                        return (
                                            <div 
                                                key={`click-${i}`}
                                                style={{ position: 'absolute', left: `${(i / (TOTAL_HOURS * 4)) * 100}%`, width: `${100 / (TOTAL_HOURS * 4)}%`, top: 0, bottom: 0, cursor: isBusy ? 'not-allowed' : 'pointer', zIndex: 20 }}
                                                onClick={() => { 
                                                    if (!isBusy) {
                                                        if (selectionStart === null || selectionEnd !== null) {
                                                            handleTimelinePress(slotMins);
                                                        } else {
                                                            handleTimelinePress(slotMins + 15);
                                                        }
                                                    }
                                                }}
                                                onMouseEnter={e => { if (!isBusy && selectionStart !== null && selectionEnd === null && slotMins >= selectionStart) { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; } }}
                                                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                            
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                                <div style={{ fontSize: '1.2rem', color: 'var(--text-main)' }}>
                                    Selected: <strong style={{ color: 'var(--accent-gold)' }}>{selectedSlot || (selectionStart ? `${formatMinutes(selectionStart)} - Select end time` : 'None')}</strong>
                                </div>
                                <button onClick={handleReset} style={{ background: 'transparent', border: '1px solid var(--glass-border)', color: 'white', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer' }}>Reset Selection</button>
                            </div>

                            <button 
                                className="next-btn premium-btn" 
                                disabled={!selectedSlot} 
                                onClick={nextStep}
                                style={{ margin: '0 auto', minWidth: '200px' }}
                            >
                                Next Step <FaChevronRight />
                            </button>
                        </div>
                    );
                })()}

                {currentStep === 3 && (
                    <div className="step-content animate-in">
                        <h2 className="step-title"><FaInfoCircle /> Purpose Type</h2>
                        <p className="step-hint" style={{ textAlign: 'center', marginBottom: '30px' }}>
                            Is this for a regular lecture reschedule or another type of event?
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '30px' }}>
                            <div 
                                className={`glass-panel hub-card ${purposeType === 'lecture' ? 'selected' : ''}`}
                                onClick={() => setPurposeType('lecture')}
                                style={{ padding: '40px 20px', cursor: 'pointer', textAlign: 'center', border: purposeType === 'lecture' ? '2px solid var(--accent-gold)' : '1px solid var(--glass-border)' }}
                            >
                                <div style={{ fontSize: '3rem', marginBottom: '15px' }}>📚</div>
                                <div style={{ fontWeight: 'bold', fontSize: '1.2rem' }}>Extra Lecture</div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '5px' }}>Reschedule Session</div>
                            </div>
                            <div 
                                className={`glass-panel hub-card ${purposeType === 'other' ? 'selected' : ''}`}
                                onClick={() => setPurposeType('other')}
                                style={{ padding: '40px 20px', cursor: 'pointer', textAlign: 'center', border: purposeType === 'other' ? '2px solid var(--accent-gold)' : '1px solid var(--glass-border)' }}
                            >
                                <div style={{ fontSize: '3rem', marginBottom: '15px' }}>🎭</div>
                                <div style={{ fontWeight: 'bold', fontSize: '1.2rem' }}>Other Event</div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '5px' }}>Meeting / Workshop</div>
                            </div>
                        </div>
                        <button 
                            className="next-btn premium-btn" 
                            disabled={!purposeType} 
                            onClick={nextStep}
                            style={{ margin: '0 auto', minWidth: '200px' }}
                        >
                            Continue <FaChevronRight />
                        </button>
                    </div>
                )}

                {currentStep === 4 && (
                    <div className="step-content animate-in">
                        {purposeType === 'lecture' ? (
                            <>
                                <h2 className="step-title"><FaSchool /> Select Course</h2>
                                <p className="step-hint" style={{ textAlign: 'center', marginBottom: '20px' }}>
                                    Which course is this extra lecture for?
                                </p>
                                <div className="input-group">
                                    <input 
                                        type="text" 
                                        placeholder="Search by code or name..." 
                                        style={{ marginBottom: '15px' }}
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                    <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        {(() => {
                                            const filtered = allCourses.filter(c => {
                                                const matchesSearch = !searchQuery || c.name?.toLowerCase().includes(searchQuery.toLowerCase()) || c.code?.toLowerCase().includes(searchQuery.toLowerCase());
                                                const isAssigned = userRole === 'admin' || assignedCourseIds.includes(c.id);
                                                return matchesSearch && isAssigned;
                                            });

                                            if (filtered.length === 0) {
                                                return (
                                                    <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', borderRadius: '16px' }}>
                                                        <FaSearch size={40} style={{ marginBottom: '15px', opacity: 0.5 }} />
                                                        <p>{searchQuery ? 'No courses match your search' : 'No courses assigned to you. Please contact admin.'}</p>
                                                    </div>
                                                );
                                            }

                                            return filtered.map(c => (
                                                <div 
                                                    key={c.id} 
                                                    className={`glass-panel hub-card ${selectedCourse?.id === c.id ? 'selected' : ''}`}
                                                    onClick={() => setSelectedCourse(c)}
                                                    style={{ padding: '15px 20px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: selectedCourse?.id === c.id ? '1px solid var(--accent-gold)' : '1px solid var(--glass-border)' }}
                                                >
                                                    <div style={{ textAlign: 'left' }}>
                                                        <div style={{ fontWeight: 'bold', fontSize: '1rem' }}>{c.code}</div>
                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.name}</div>
                                                    </div>
                                                    {selectedCourse?.id === c.id && <FaCheckCircle color="var(--accent-gold)" />}
                                                </div>
                                            ));
                                        })()}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <h2 className="step-title"><FaInfoCircle /> Event Details</h2>
                                <div className="form-section">
                                    <div className="input-group">
                                        <label>Purpose</label>
                                        <input 
                                            type="text" 
                                            placeholder="e.g. Society Meeting, Guest Lecture" 
                                            value={purpose}
                                            onChange={(e) => setPurpose(e.target.value)}
                                        />
                                    </div>
                                    <div className="input-group">
                                        <label>Organization / Society</label>
                                        <input 
                                            type="text" 
                                            placeholder="e.g. IEEE Student Branch" 
                                            value={organization}
                                            onChange={(e) => setOrganization(e.target.value)}
                                        />
                                    </div>
                                    <div className="input-group">
                                        <label>Responsible Person (Max 1)</label>
                                        
                                        <div style={{ display: 'grid', gap: '10px', marginBottom: '15px' }}>
                                            {responsiblePersons.map(p => (
                                                <div key={p.uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.05)', padding: '10px 15px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)' }}>
                                                    <div style={{ textAlign: 'left' }}>
                                                        <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>{p.name}</div>
                                                        <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)' }}>{p.email} | {p.role}</div>
                                                    </div>
                                                    <button type="button" onClick={() => handleRemovePerson(p.uid)} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer', fontSize: '0.9rem' }}>
                                                        Remove
                                                    </button>
                                                </div>
                                            ))}
                                        </div>

                                        {responsiblePersons.length < 1 && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                                <div style={{ display: 'flex', gap: '10px' }}>
                                                    <input 
                                                        type="text" 
                                                        value={personCode} 
                                                        onChange={(e) => setPersonCode(e.target.value)} 
                                                        style={{ width: '100%', padding: '14px', borderRadius: '10px', border: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.08)', color: 'white', outline: 'none' }} 
                                                        placeholder="Paste User Profile Code..." 
                                                    />
                                                    <button 
                                                        type="button" 
                                                        onClick={handleAddPerson} 
                                                        disabled={loadingPerson}
                                                        style={{ background: 'var(--accent-gold)', border: 'none', color: 'var(--primary-maroon)', fontWeight: 'bold', padding: '0 20px', borderRadius: '10px', cursor: 'pointer', transition: 'opacity 0.2s' }}
                                                    >
                                                        {loadingPerson ? 'Adding...' : 'Add'}
                                                    </button>
                                                </div>
                                                
                                                <button 
                                                    type="button"
                                                    onClick={() => setShowScanner(true)}
                                                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'rgba(255, 255, 255, 0.05)', border: '1px dashed var(--accent-gold)', color: 'var(--accent-gold)', padding: '12px', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', transition: 'all 0.2s' }}
                                                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 175, 55, 0.1)'}
                                                    onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                                                >
                                                    Scan Member QR Code
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}
                        <button 
                            className="next-btn premium-btn" 
                            disabled={purposeType === 'lecture' ? !selectedCourse : (!purpose || !organization || responsiblePersons.length === 0)} 
                            onClick={nextStep}
                            style={{ margin: '20px auto 0', minWidth: '200px' }}
                        >
                            Next: Review <FaChevronRight />
                        </button>
                    </div>
                )}

                {currentStep === 5 && (
                    <div className="step-content animate-in">
                        <h2 className="step-title"><FaCheckCircle /> Confirm Booking</h2>
                        
                        <div className="booking-summary-mini" style={{ marginBottom: '25px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                            <div className="summary-card glass-panel" style={{ padding: '20px', background: 'rgba(255,255,255,0.03)' }}>
                                <h3 style={{ fontSize: '1rem', color: 'var(--accent-gold)', marginBottom: '15px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px' }}>Reservation Summary</h3>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                                    <div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>DATE</div>
                                        <div style={{ fontWeight: 'bold' }}>{selectedDate}</div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>TIME</div>
                                        <div style={{ fontWeight: 'bold' }}>{selectedSlot}</div>
                                    </div>
                                    <div style={{ gridColumn: '1 / -1' }}>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>VENUE</div>
                                        <div style={{ fontWeight: 'bold' }}>{selectedHall?.name}</div>
                                    </div>
                                </div>
                            </div>

                            <div className="summary-card glass-panel" style={{ padding: '20px', background: 'rgba(255,255,255,0.03)' }}>
                                <h3 style={{ fontSize: '1rem', color: 'var(--accent-gold)', marginBottom: '15px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '10px' }}>Purpose Details</h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    <div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>TYPE</div>
                                        <div style={{ fontWeight: 'bold', textTransform: 'uppercase' }}>{purposeType === 'lecture' ? 'Extra Lecture' : purposeType}</div>
                                    </div>
                                    {purposeType === 'lecture' ? (
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>COURSE</div>
                                            <div style={{ fontWeight: 'bold' }}>{selectedCourse?.code} - {selectedCourse?.name}</div>
                                        </div>
                                    ) : (
                                        <>
                                            <div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>PURPOSE</div>
                                                <div style={{ fontWeight: 'bold' }}>{purpose}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ORGANIZATION</div>
                                                <div style={{ fontWeight: 'bold' }}>{organization}</div>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>

                            {selectedHall?.isCharged && (
                                <div className="summary-card glass-panel" style={{ padding: '20px', background: 'rgba(212, 175, 55, 0.05)', border: '1px solid var(--accent-gold)' }}>
                                    <h3 style={{ fontSize: '1rem', color: 'var(--accent-gold)', marginBottom: '10px' }}>Payment Information</h3>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)' }}>ESTIMATED TOTAL</div>
                                            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: 'var(--accent-gold)' }}>Rs. {calculatedCost.toLocaleString()}</div>
                                        </div>
                                        <div style={{ textAlign: 'right', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                            Rate: {userCategory.toUpperCase()} <br />
                                            Package: {bookingPackage.replace('_', ' ').toUpperCase()}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="form-section" style={{ marginBottom: '30px' }}>
                            <label>Verify Booking Category</label>
                            <div className="type-toggle">
                                <button className={userCategory === 'internal' ? 'active' : ''} onClick={() => setUserCategory('internal')}>Internal</button>
                                <button className={userCategory === 'external' ? 'active' : ''} onClick={() => setUserCategory('external')}>External</button>
                            </div>
                        </div>

                        <button 
                            type="button"
                            className="submit-btn premium-btn" 
                            disabled={submitting}
                            onClick={handleConfirmBooking}
                        >
                            {submitting ? 'Processing...' : 'Submit Booking Request'}
                        </button>
                    </div>
                )}

                {currentStep === 6 && (
                    <div className="step-content animate-in success-step">
                        <FaCheckCircle className="success-icon" />
                        <h2>Request Submitted!</h2>
                        <p>
                            {purposeType === 'lecture' 
                                ? `Your reschedule request for ${selectedCourse?.code} has been sent for admin approval.` 
                                : `Your booking request for ${selectedHall?.name} has been sent for admin approval.`}
                        </p>
                        <div className="success-actions">
                            <button className="premium-btn" onClick={() => navigate('/my-bookings')}>
                                View My Bookings
                            </button>
                            <button className="ghost-btn" onClick={() => navigate('/dashboard')}>
                                Back to Dashboard
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {showScanner && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' }}>
                    <div style={{ background: '#1a1a1a', border: '1px solid var(--glass-border)', padding: '30px', borderRadius: '20px', width: '100%', maxWidth: '450px', position: 'relative' }}>
                        <h3 style={{ color: 'var(--accent-gold)', marginBottom: '10px', fontSize: '1.4rem' }}>Scan Profile QR</h3>
                        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem', marginBottom: '20px' }}>Align the member's profile QR code within the camera scanner frame.</p>
                        
                        <div style={{ borderRadius: '15px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: '#000', marginBottom: '20px' }}>
                            <div id="reader-flow"></div>
                        </div>

                        <button 
                            type="button"
                            onClick={() => setShowScanner(false)}
                            style={{ width: '100%', padding: '12px', borderRadius: '10px', background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: 'white', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

const packageBtnStyle = (isActive) => ({
    padding: '15px',
    borderRadius: '10px',
    border: `2px solid ${isActive ? 'var(--accent-gold)' : 'rgba(255,255,255,0.05)'}`,
    background: isActive ? 'rgba(212, 175, 55, 0.15)' : 'rgba(255,255,255,0.02)',
    color: isActive ? 'white' : 'rgba(255,255,255,0.3)',
    cursor: 'default',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '5px',
    transition: 'all 0.2s',
    outline: 'none',
    pointerEvents: 'none',
    opacity: isActive ? 1 : 0.5
});


