
export const parseTimeToMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const cleanTime = timeStr.toUpperCase().replace(/\s+/g, '');
    const isPM = cleanTime.includes('PM');
    const isAM = cleanTime.includes('AM');
    let [h, m] = cleanTime.replace(/[AP]M/, '').split(':').map(Number);
    if (isPM && h < 12) h += 12;
    if (isAM && h === 12) h = 0;
    return h * 60 + (m || 0);
};

const normalizeDateStr = (dateStr) => {
    if (!dateStr) return '';
    let resolvedDate = dateStr;
    let d = null;
    if (typeof dateStr.toDate === 'function') {
        d = dateStr.toDate();
    } else if (dateStr instanceof Date) {
        d = dateStr;
    } else if (typeof dateStr === 'object' && dateStr.seconds !== undefined) {
        d = new Date(dateStr.seconds * 1000);
    } else if (typeof dateStr === 'string') {
        if (dateStr.includes('T') || dateStr.includes('Z')) {
            d = new Date(dateStr);
        }
    }
    if (d && !isNaN(d.getTime())) {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        resolvedDate = `${year}-${month}-${day}`;
    }
    const clean = String(resolvedDate).trim().replace(/\//g, '-');
    const parts = clean.split('-');
    if (parts.length === 3) {
        const y = parts[0];
        const m = String(parts[1]).padStart(2, '0');
        const d = String(parts[2]).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    return clean;
};

/**
 * Calculates the next upcoming lecture within a 14-day window.
 * 
 * @param {Array} lectures - The merged list of regular and rescheduled lectures.
 * @param {Date} now - The current time (default: new Date()).
 * @returns {Object|null} - The next lecture object with additional metadata for display.
 */
export const calculateNextLectureData = (lectures, now = new Date()) => {
    if (!lectures || lectures.length === 0) return null;

    const currentDayIdx = now.getDay();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    for (let i = 0; i < 14; i++) {
        const searchDayIdx = (currentDayIdx + i) % 7;
        const searchDayName = days[searchDayIdx];

        const targetDate = new Date(now);
        targetDate.setDate(now.getDate() + i);
        
        // Formatted dates to handle timezone/formatting variations safely
        const year = targetDate.getFullYear();
        const month = String(targetDate.getMonth() + 1).padStart(2, '0');
        const dateNum = String(targetDate.getDate()).padStart(2, '0');
        const targetDateStrLocal = `${year}-${month}-${dateNum}`;
        
        const targetDateStrUTC = targetDate.toISOString().split('T')[0];

        const dayLectures = lectures
            .filter(l => {
                const isResched = !!(l.isReschedule || l.isRescheduled);
                if (isResched) {
                    const lDate = normalizeDateStr(l.date);
                    return lDate === targetDateStrLocal || lDate === targetDateStrUTC;
                }
                if (!l.dayOfWeek) return false;
                return l.dayOfWeek.toLowerCase() === searchDayName.toLowerCase();
            })
            .map(l => ({ 
                ...l, 
                isReschedule: !!(l.isReschedule || l.isRescheduled),
                startMinutes: parseTimeToMinutes(l.startTime) 
            }))
            .sort((a, b) => a.startMinutes - b.startMinutes);

        const availableLectures = (i === 0)
            ? dayLectures.filter(l => l.startMinutes > currentMinutes)
            : dayLectures;

        const next = availableLectures.find(l => {
            // 1. Reschedule Date Check: If it's a reschedule, it must match the target date exactly.
            if (l.isReschedule) {
                const lDate = normalizeDateStr(l.date);
                if (lDate !== targetDateStrLocal && lDate !== targetDateStrUTC) return false;
            }

            // 2. Cancellation Check (Array-based): Check if this occurrence is cancelled.
            const isCancelledForDate = Array.isArray(l.cancelledDates) && l.cancelledDates.some(c => {
                if (!c || !c.date) return false;
                const cDate = normalizeDateStr(c.date);
                return cDate === targetDateStrLocal || cDate === targetDateStrUTC;
            });

            // 3. Status-based Cancellation Check: Global status check.
            const isStatusCancelled = l.status && String(l.status).toLowerCase() === 'cancelled';
            
            // 4. Special Case: If it's a reschedule/extra that was cancelled
            const isSpecificRescheduleCancelled = l.isReschedule && l.status === 'cancelled';

            return !isCancelledForDate && !isStatusCancelled && !isSpecificRescheduleCancelled;
        });

        if (next) {
            const onlineInfo = next.onlineDates && next.onlineDates.find(o => {
                const oDate = normalizeDateStr(o.date);
                return oDate === targetDateStrLocal || oDate === targetDateStrUTC;
            });
            const isOnline = !!onlineInfo || 
                             String(next.hallName || '').toLowerCase() === 'online' || 
                             String(next.location || '').toLowerCase() === 'online' || 
                             !!(next.isReschedule && next.isOnline);
            const zoomLink = onlineInfo?.zoomLink || next.zoomLink;
            const targetHall = next.hallName || next.location || (isOnline ? 'Online' : 'TBA');

            // Calculate dynamic label based on relative day
            let dateLabel = '';
            if (i === 0) dateLabel = 'TODAY';
            else if (i === 1) dateLabel = 'TOMORROW';
            else if (i < 7) dateLabel = `NEXT ${searchDayName.toUpperCase()}`;
            else {
                const d = new Date(targetDateStrLocal);
                const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
                dateLabel = `${months[d.getMonth()]} ${d.getDate()}`;
            }

            // Construct final status tags
            let statusTag = '';
            if (isOnline) statusTag = 'ONLINE';
            else if (next.isReschedule) statusTag = 'RESCHEDULED';

            const displayLabel = `${dateLabel}${statusTag ? ' • ' + statusTag : ''}${targetHall && !isOnline ? ' • ' + targetHall : ''}`.toUpperCase();

            // Calculate time left or display time
            let timeLeft = '';
            if (i === 0) {
                const diff = next.startMinutes - currentMinutes;
                if (diff >= 60) {
                    const h = Math.floor(diff / 60);
                    const m = diff % 60;
                    timeLeft = `${h}h ${m}m`;
                } else {
                    timeLeft = `${diff}m`;
                }
            } else {
                timeLeft = next.startTime;
            }

            return {
                ...next,
                relativeDay: i,
                isCancelled: false, // We already filtered out cancelled ones
                isOnline,
                zoomLink,
                displayLabel,
                hallName: targetHall,
                timeLeft,
                targetDateStr: targetDateStrLocal
            };
        }
    }
    return null;
};
