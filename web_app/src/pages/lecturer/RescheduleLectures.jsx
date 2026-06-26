import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { timetableService, courseService, bookingService, userService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { FaCalendarAlt, FaClock, FaChevronLeft } from 'react-icons/fa';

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

const normalizeCode = (code) => String(code || '').toLowerCase().replace(/\s+/g, '');

const RescheduleLectures = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [rescheduleData, setRescheduleData] = useState([]);

    async function loadRescheduleData(profile) {
        try {
            const [allEntries, allCourses, allBookings] = await Promise.all([
                timetableService.getAllTimetableEntries(),
                courseService.getAllCourses(),
                bookingService.getAllBookingsRaw()
            ]);
            
            const userCourseIds = profile.savedCourses || [];
            const myCourses = allCourses.filter(c => userCourseIds.includes(c.id));
            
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
            
            // 1. Regular Timetable Cancellations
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
                if (entry.cancelledDates && entry.cancelledDates.length > 0) {
                    entry.cancelledDates.forEach(cd => {
                        const resBooking = allBookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected') return false;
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
                            ...entry,
                            id: `${entry.id}-${cd.date}`,
                            courseId: effectiveCourseId,
                            courseCode: effectiveCourseCode,
                            courseName: effectiveCourseName,
                            cancelledDate: cd.date,
                            cancelReason: cd.reason,
                            rescheduleStatus: resBooking ? resBooking.status : 'pending_action',
                            rescheduleBooking: resBooking,
                            type: 'regular'
                        });
                    });
                }

                // 1b. Online Cancellations (Lectures moved online then cancelled)
                if (entry.onlineDates && entry.onlineDates.length > 0) {
                    entry.onlineDates.forEach(onlineInfo => {
                        if (onlineInfo.status !== 'cancelled') return;

                        const resBooking = allBookings.find(b => {
                            if (b.status === 'cancelled' || b.status === 'rejected') return false;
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

            // 2. Cancelled Reschedule Cancellations (Re-reschedule)
            allBookings.forEach(booking => {
                if ((booking.type === 'extra' || booking.type === 'special') && booking.status === 'cancelled') {
                    // Only if it belongs to lecturer's courses
                    const isMyCourse = profile.role?.toLowerCase() === 'admin' || myCourses.some(c => c.id === booking.courseId || c.code === booking.courseCode);
                    if (!isMyCourse) return;

                    const resBooking = allBookings.find(b => 
                        (b.originalDate === booking.date || b.originalDate === booking.originalDate) && 
                        b.status !== 'cancelled' && b.status !== 'rejected' &&
                        b.status !== 'completed' && b.status !== 'expired' &&
                        b.id !== booking.id &&
                        ((b.courseId && b.courseId === booking.courseId) ||
                         (b.courseCode && booking.courseCode && normalizeCode(b.courseCode) === normalizeCode(booking.courseCode)))
                    );

                    cancelledOnes.push({
                        ...booking,
                        id: booking.id,
                        courseId: booking.courseId,
                        courseCode: booking.courseCode,
                        courseName: booking.courseName,
                        cancelledDate: booking.date,
                        cancelReason: booking.cancellationReason || 'Rescheduled session cancelled',
                        rescheduleStatus: resBooking ? resBooking.status : 'pending_action',
                        rescheduleBooking: resBooking,
                        isBookingCancellation: true,
                        startTime: booking.timeSlot?.split('-')[0] || '',
                        endTime: booking.timeSlot?.split('-')[1] || '',
                        hallName: booking.hallName,
                        type: 'reschedule'
                    });
                }
            });

            // 3. Filtering & Sorting
            const todayStr = new Date().toISOString().split('T')[0];
            const limitDate = new Date();
            limitDate.setDate(limitDate.getDate() - 30);
            const limitDateStr = limitDate.toISOString().split('T')[0];

            const filteredData = cancelledOnes.filter(item => {
                // Hide items older than 30 days
                if (item.cancelledDate < limitDateStr) return false;

                if (item.rescheduleBooking) {
                    // Hide if completed/expired or if the rescheduled lecture has finished
                    if (item.rescheduleBooking.status === 'completed' || item.rescheduleBooking.status === 'expired') return false;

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
                    // Not rescheduled. Hide if the original cancellation date is in the past or original time has passed.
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

            filteredData.sort((a, b) => b.cancelledDate.localeCompare(a.cancelledDate));
            setRescheduleData(filteredData);
        } catch (error) {
            console.error('Error loading reschedule data:', error);
        }
    }

    useEffect(() => {
        const unsubscribe = authService.onAuthStateChanged(async (user) => {
            if (user) {
                setLoading(true);
                const profile = await userService.getUserProfile(user.uid);
                if (profile) {
                    const role = (profile.role || 'student').toLowerCase();
                    if (role === 'lecturer' || role === 'lecture' || role === 'admin') {
                        await loadRescheduleData(profile);
                    } else {
                        navigate('/dashboard');
                    }
                }
                setLoading(false);
            } else {
                navigate('/login');
            }
        });

        return () => unsubscribe();
    }, [navigate]);

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: 'var(--bg-main)' }}>
                <div className="loader"></div>
            </div>
        );
    }

    return (
        <div style={{ padding: '40px 20px', maxWidth: '1200px', margin: '0 auto', minHeight: '100vh' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '40px' }}>
                <button 
                    onClick={() => navigate('/dashboard')}
                    className="btn-glass"
                    style={{ 
                        padding: '12px', 
                        borderRadius: '15px', 
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '45px',
                        height: '45px'
                    }}
                >
                    <FaChevronLeft />
                </button>
                <div>
                    <h2 style={{ margin: 0, color: 'white', fontSize: '2.2rem', fontWeight: 800 }}>
                        Lecture <span style={{ color: 'var(--accent-gold)' }}>Rescheduling</span>
                    </h2>
                    <p style={{ color: 'var(--text-muted)', marginTop: '5px' }}>
                        Manage your cancelled sessions and coordinate makeup classes.
                    </p>
                </div>
            </div>

            {rescheduleData.length > 0 ? (
                <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', 
                    gap: '25px' 
                }}>
                    {rescheduleData.map((item, idx) => {
                        const isResolved = item.rescheduleStatus === 'approved';
                        const isWaiting = item.rescheduleStatus === 'pending';
                        
                        let statusColor = item.isBookingCancellation ? '#8E44AD' : '#e74c3c';
                        let statusText = item.isBookingCancellation ? 'RE-RESCHEDULE REQ' : 'PENDING ACTION';
                        
                        if (isResolved) {
                            statusColor = '#2ecc71';
                            statusText = 'RESCHEDULED';
                        } else if (isWaiting) {
                            statusColor = '#FF9800';
                            statusText = 'WAITING FOR ADMIN CONFIRM';
                        }

                        return (
                            <div key={idx} className="glass-panel" style={{
                                padding: '0',
                                borderRadius: '24px',
                                overflow: 'hidden',
                                border: `1px solid ${statusColor}33`,
                                transition: 'transform 0.3s ease',
                                display: 'flex',
                                flexDirection: 'column'
                            }}>
                                {/* Card Header */}
                                <div style={{ 
                                    padding: '20px 25px', 
                                    background: `${statusColor}11`,
                                    borderBottom: `1px solid ${statusColor}22`,
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start'
                                }}>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ color: 'var(--accent-gold)', fontSize: '0.85rem', fontWeight: 800, letterSpacing: '1px', marginBottom: '4px' }}>
                                            {item.courseCode} {item.isBookingCancellation ? '• MAKEUP SESSION' : ''}
                                        </div>
                                        <div style={{ color: 'white', fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.3 }}>
                                            {item.courseName}
                                        </div>
                                    </div>
                                    <div style={{
                                        padding: '5px 12px',
                                        borderRadius: '10px',
                                        fontSize: '0.7rem',
                                        fontWeight: 900,
                                        backgroundColor: `${statusColor}22`,
                                        color: statusColor,
                                        border: `1px solid ${statusColor}44`,
                                        whiteSpace: 'nowrap'
                                    }}>
                                        {statusText}
                                    </div>
                                </div>

                                {/* Card Body */}
                                <div style={{ padding: '25px', flex: 1 }}>
                                    <div style={{ display: 'grid', gap: '15px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(231, 76, 60, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e74c3c' }}>
                                                <FaCalendarAlt size={16} />
                                            </div>
                                            <div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{item.isBookingCancellation ? 'Cancelled Makeup' : 'Cancelled Session'}</div>
                                                <div style={{ fontSize: '1rem', color: 'white', fontWeight: 600 }}>{item.cancelledDate}</div>
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-gold)' }}>
                                                <FaClock size={16} />
                                            </div>
                                            <div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>{item.isBookingCancellation ? 'Makeup Schedule' : 'Original Schedule'}</div>
                                                <div style={{ fontSize: '1rem', color: 'white', fontWeight: 600 }}>{item.startTime} - {item.endTime}</div>
                                            </div>
                                        </div>
                                    </div>


                                    {item.cancelReason && (
                                        <div style={{ 
                                            marginTop: '20px', 
                                            padding: '15px', 
                                            background: 'rgba(0,0,0,0.2)', 
                                            borderRadius: '15px',
                                            borderLeft: '4px solid #e74c3c'
                                        }}>
                                            <div style={{ fontSize: '0.7rem', color: '#e74c3c', fontWeight: 800, textTransform: 'uppercase', marginBottom: '5px' }}>Reason for Cancellation</div>
                                            <div style={{ fontSize: '0.9rem', color: 'rgba(255,255,255,0.8)', fontStyle: 'italic', lineHeight: 1.5 }}>
                                                "{item.cancelReason}"
                                            </div>
                                        </div>
                                    )}

                                    {item.rescheduleBooking && (
                                        <div style={{ 
                                            marginTop: '20px', 
                                            padding: '15px', 
                                            background: isResolved ? 'rgba(76, 175, 80, 0.08)' : 'rgba(255, 152, 0, 0.08)', 
                                            borderRadius: '15px',
                                            border: `1px dashed ${isResolved ? '#4CAF50' : '#FF9800'}44`
                                        }}>
                                            <div style={{ fontSize: '0.7rem', color: isResolved ? '#4CAF50' : '#FF9800', fontWeight: 800, textTransform: 'uppercase', marginBottom: '8px' }}>
                                                {isResolved ? 'Confirmed Makeup Class' : 'Proposed Makeup Class'}
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <div style={{ color: 'white', fontSize: '0.9rem' }}>
                                                    <strong>Date:</strong> {item.rescheduleBooking.date}
                                                </div>
                                                <div style={{ color: 'white', fontSize: '0.9rem' }}>
                                                    <strong>Time:</strong> {item.rescheduleBooking.timeSlot}
                                                </div>
                                            </div>
                                            <div style={{ color: 'white', fontSize: '0.9rem', marginTop: '5px' }}>
                                                <strong>Venue:</strong> {item.rescheduleBooking.hallName || 'Online'}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Card Footer / Action */}
                                {!isResolved && !isWaiting && (
                                    <div style={{ padding: '0 25px 25px 25px' }}>
                                        <button 
                                            className="btn-pulse"
                                            onClick={() => navigate('/booking', {
                                                state: {
                                                    rescheduleMode: true,
                                                    hallId: item.hallId,
                                                    courseId: item.courseId,
                                                    courseCode: item.courseCode,
                                                    originalDate: item.cancelledDate
                                                }
                                            })}
                                            style={{
                                                width: '100%',
                                                padding: '14px',
                                                fontSize: '0.95rem',
                                                border: 'none',
                                                color: '#1a0203',
                                                background: 'linear-gradient(135deg, var(--accent-gold), #b8860b)',
                                                fontWeight: 'bold',
                                                borderRadius: '14px',
                                                cursor: 'pointer',
                                                boxShadow: '0 4px 15px rgba(212, 175, 55, 0.2)'
                                            }}
                                        >
                                            Schedule Makeup Now
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="glass-panel" style={{ 
                    padding: '80px 20px', 
                    textAlign: 'center', 
                    borderRadius: '32px',
                    background: 'rgba(255,255,255,0.02)'
                }}>
                    <div style={{ fontSize: '4rem', marginBottom: '20px' }}>🌟</div>
                    <h3 style={{ color: 'white', fontSize: '1.8rem', marginBottom: '10px' }}>All Clear!</h3>
                    <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>No lectures require rescheduling at the moment.</p>
                </div>
            )}
        </div>
    );
};

export default RescheduleLectures;
