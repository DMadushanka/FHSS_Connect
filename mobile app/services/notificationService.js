import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase';
import { collection, getDocs, query, where, getDoc } from 'firebase/firestore';
import { personalMarkerService } from './personalMarkerService';
import { filterTimetableEntries } from './firestoreService';


/**
 * Helper: Matches a lecture entry to a course object using various fields
 */
const matchesCourse = (entry, course) => {
    if (!entry || !course) return false;
    
    const entryId = entry.courseId;
    const courseId = course.id;
    const entryCode = (entry.courseCode || entry.code || '').toLowerCase().trim();
    const courseCode = (course.code || course.courseCode || '').toLowerCase().trim();
    const entryName = (entry.courseName || entry.name || '').toLowerCase().trim();
    const courseName = (course.name || course.courseName || '').toLowerCase().trim();

    return (
        (entryId && courseId && entryId === courseId) ||
        (entryCode && courseCode && entryCode === courseCode) ||
        (entryName && courseName && entryName === courseName) ||
        (entryName && courseCode && entryName.includes(courseCode)) ||
        (courseName && entryCode && courseName.includes(entryCode))
    );
};


export const notificationService = {
    /**
     * Request permissions and retrieve both Expo and Native FCM tokens.
     * Then save them to the user's document in Firestore.
     */
    registerForPushNotificationsAsync: async (userId) => {
        let expoToken;
        let fcmToken;

        if (!Device.isDevice) {
            console.log('Must use physical device for Push Notifications');
            return null;
        }

        try {
            // 1. Check/Request Permissions
            const { status: existingStatus } = await Notifications.getPermissionsAsync();
            let finalStatus = existingStatus;

            if (existingStatus !== 'granted') {
                const { status } = await Notifications.requestPermissionsAsync();
                finalStatus = status;
            }

            if (finalStatus !== 'granted') {
                return null;
            }

            // 2. Get Expo Push Token 
            try {
                const tokenData = await Notifications.getExpoPushTokenAsync({
                    projectId: 'ac65c3e8-5ca6-4d50-927f-dce0b4507a28'
                });
                expoToken = tokenData.data;
                console.log('Successfully generated Expo Push Token:', expoToken);
            } catch (e) {
                console.error('Failed to get Expo Push Token. Check your EAS project configuration:', e);
            }

            // 3. Get Native FCM Token
            try {
                fcmToken = (await Notifications.getDevicePushTokenAsync()).data;
                console.log('Successfully generated Native FCM Token:', fcmToken);
            } catch (e) {
                console.error('Failed to get Native FCM Token:', e);
            }

            // 4. Save to Firestore
            if (userId && (expoToken || fcmToken)) {
                console.log('Saving tokens to Firestore for user:', userId);
                const userRef = doc(db, 'users', userId);
                const updateData = {
                  updatedAt: serverTimestamp()
                };
                if (expoToken) {
                    updateData.expoPushToken = expoToken;
                    updateData.pushToken = expoToken; // Backwards compatibility generic field
                }
                if (fcmToken) updateData.fcmToken = fcmToken;
                
                // Retry helper to survive auth sync race conditions on Firestore updates
                const updateTokenWithRetry = async (attempt = 1) => {
                    try {
                        await updateDoc(userRef, updateData);
                        console.log('Tokens successfully updated in Firestore');
                    } catch (err) {
                        if (err.code === 'permission-denied' && attempt < 3) {
                            console.warn(`Transient permission error during token save, retrying in 1s (attempt ${attempt})...`);
                            await new Promise(res => setTimeout(res, 1000));
                            return updateTokenWithRetry(attempt + 1);
                        }
                        throw err;
                    }
                };
                await updateTokenWithRetry();
            }

            // 5. Configure Android Channel
            if (Platform.OS === 'android') {
                await Notifications.setNotificationChannelAsync('default', {
                    name: 'default',
                    importance: Notifications.AndroidImportance.MAX,
                    vibrationPattern: [0, 250, 250, 250],
                    lightColor: '#FF231F7C',
                });
            }

            return { expoToken, fcmToken };
        } catch (error) {
            console.error('Error during notification registration:', error);
            return null;
        }
    },

    /**
     * Checks if notification permissions are granted.
     */
    checkPermissionStatus: async () => {
        const { status } = await Notifications.getPermissionsAsync();
        return status === 'granted';
    },

    // Send push notification via Expo API
    sendPushNotification: async (expoPushTokens, title, body, data = {}, imageUrl = null, badge = null) => {
        if (!expoPushTokens) return;

        const allTokens = Array.isArray(expoPushTokens) ? expoPushTokens : [expoPushTokens];

        // IMPORTANT: Expo's API only accepts tokens starting with 'ExponentPushToken' or 'ExpoPushToken'
        // Sending raw FCM tokens to Expo will cause the request to fail or return errors.
        const validTokens = allTokens.filter(token =>
            typeof token === 'string' &&
            (token.startsWith('ExponentPushToken') || token.startsWith('ExpoPushToken'))
        );

        if (validTokens.length === 0) {
            console.warn('No valid Expo Push Tokens found. Tokens received:', allTokens);
            return;
        }

        console.log(`Sending push to ${validTokens.length} valid tokens.`);

        const messages = validTokens.map(token => ({
            to: token,
            sound: 'default',
            title: title,
            body: body,
            data: data,
            ...(badge !== null && typeof badge === 'number' ? { badge } : {}),
            ...(imageUrl ? { image: imageUrl } : {})
        }));

        try {
            const response = await fetch('https://exp.host/--/api/v2/push/send', {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Accept-encoding': 'gzip, deflate',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(messages),
            });
            const resData = await response.json();
            console.log('Expo Push Response:', JSON.stringify(resData));
        } catch (error) {
            console.error('Error sending push notification via Expo:', error);
        }
    },

    /**
     * UNIFIED REMINDER SYSTEM
     * Schedules local notifications for:
     * 1. Lectures (Weekly / Pre-start)
     * 2. Daily Summary (Morning briefing)
     * 3. Holidays (Date specific)
     * 4. Personal Markers (Date specific)
     */
    syncAllReminders: async (lecturesByDay = [], holidays = {}, personalMarkers = {}, settings = {}, approvedBookings = []) => {
        try {
    // 0. Filter out lectures that fall on holidays
    const filteredLectures = (lecturesByDay || []).filter(l => {
        if (!l.date) return true;
        return !(holidays && holidays[l.date]);
    });

    // 1. Clear ALL scheduled notifications
    await Notifications.cancelAllScheduledNotificationsAsync();

    const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    // Helper for local timezone ISO-like date string (avoiding UTC offset day shifts)
    const getLocalDateString = (date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };
            


            
            // 2. Schedule Daily Schedule Summary (Morning Briefing)
            if (settings.dailyScheduleReminder !== false) {
                const briefingTime = settings.dailyScheduleTime || '07:00 AM';
                const { hour, minute } = parseTime(briefingTime);

                for (let i = 0; i < 7; i++) {
                    const dayName = daysOfWeek[i];
                    const lecturesForDay = (filteredLectures || []).filter(l => l.dayOfWeek === dayName);

                    if (lecturesForDay.length > 0) {
                        const lectureCount = lecturesForDay.length;
                        const firstLecture = lecturesForDay[0];
                        try {
                            await Notifications.scheduleNotificationAsync({
                                content: {
                                    title: "🎓 Today's Schedule Briefing",
                                    body: `Good morning! You have ${lectureCount} lecture(s) today starting with ${firstLecture.courseCode || firstLecture.courseName} at ${firstLecture.startTime}.`,
                                    data: { screen: 'Timetable' },
                                    channelId: 'default',
                                    ...(firstLecture.hallImage ? { 
                                        image: firstLecture.hallImage,
                                        attachments: [{ url: firstLecture.hallImage }] 
                                    } : {}),
                                },
                                trigger: {
                                    type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                                    hour: hour,
                                    minute: minute,
                                    weekday: i + 1,
                                    repeats: true,
                                },
                            });
                        } catch (briefingError) {
                            console.warn(`Failed to schedule morning briefing for ${dayName}:`, briefingError);
                        }
                    }
                }
            }

            // 3. Schedule Pre-Lecture Reminders
            if (settings.lectureReminders !== false) {
                const leadMinutes = settings.lectureReminderTime ?? 5;
                
                // Group by unique weekly session to avoid duplicate scheduling
                const uniqueSessions = [];
                const seen = new Set();
                
                                (filteredLectures || []).forEach(l => {
                    const key = `${l.dayOfWeek}-${l.startTime}-${l.courseCode || l.courseId}`;
                    if (!seen.has(key)) {
                        seen.add(key);
                        uniqueSessions.push(l);
                    }
                });


                for (const lecture of uniqueSessions) {
                    const { hour: startHour, minute: startMin } = parseTime(lecture.startTime);
                    
                    // Calculate reminder time
                    let reminderHour = startHour;
                    let reminderMin = startMin - leadMinutes;
                    
                    if (reminderMin < 0) {
                        reminderMin += 60;
                        reminderHour -= 1;
                    }
                    if (reminderHour < 0) {
                        // Skip if it pushes to previous day (unlikely for student lectures)
                        continue;
                    }

                    const dayIdx = daysOfWeek.indexOf(lecture.dayOfWeek);
                    if (dayIdx === -1) continue;

                    try {
                        await Notifications.scheduleNotificationAsync({
                            content: {
                                title: "📚 Lecture Starting Soon",
                                body: `${lecture.courseCode || lecture.courseName} begins in ${leadMinutes} minutes at ${lecture.hallName}.`,
                                data: { screen: 'Timetable', lectureId: lecture.id },
                                channelId: 'default',
                                ...(lecture.hallImage ? { 
                                    image: lecture.hallImage,
                                    attachments: [{ url: lecture.hallImage }] 
                                } : {}),
                            },
                            trigger: {
                                type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
                                hour: reminderHour,
                                minute: reminderMin,
                                weekday: dayIdx + 1,
                                repeats: true,
                            },
                        });
                    } catch (lectureError) {
                        console.warn(`Failed to schedule lecture reminder for ${lecture.courseCode}:`, lectureError);
                    }
                }
            }

            // 4. Schedule Date-Specific Reminders (Holidays & Markers)
            if (settings.holidayReminders !== false || Object.keys(personalMarkers).length > 0) {
                const today = new Date();
                const next30Days = [];
                for (let i = 0; i < 30; i++) {
                    const d = new Date(today);
                    d.setDate(today.getDate() + i);
                    next30Days.push(getLocalDateString(d));
                }

                for (const dateStr of next30Days) {
                    const holiday = settings.holidayReminders !== false ? holidays[dateStr] : null;
                    const marker = personalMarkers[dateStr];

                    if (holiday || marker) {
                        // 1. Schedule Holiday Reminder (one day before at 7:00 AM)
                        if (holiday) {
                            const isPoya = (holiday.type === 'poya' || holiday.type === 'full-poya');
                            if (!isPoya || settings.poyaReminders !== false) {
                                const [y, m, d] = dateStr.split('-').map(Number);
                                const holidayDate = new Date(y, m - 1, d);
                                const remindDateObj = new Date(holidayDate);
                                remindDateObj.setDate(holidayDate.getDate() - 1);
                                remindDateObj.setHours(7, 0, 0, 0); // 7:00 AM local time the day before

                                const now = new Date();
                                if (remindDateObj.getTime() > now.getTime()) {
                                    const title = isPoya ? "🌕 Poya Day Reminder" : "🎊 Holiday Reminder";
                                    const body = `Tomorrow is ${holiday.name}. Enjoy your holiday!`;

                                    try {
                                        await Notifications.scheduleNotificationAsync({
                                            content: {
                                                title,
                                                body,
                                                data: { screen: 'Calendar', date: dateStr },
                                                channelId: 'default',
                                            },
                                            trigger: { date: remindDateObj.getTime() },
                                        });
                                    } catch (holidayError) {
                                        console.warn(`Failed to schedule holiday reminder for ${dateStr}:`, holidayError);
                                    }
                                } else {
                                    console.log(`Skipping past holiday reminder for: ${dateStr}`);
                                }
                            }
                        }

                        // 2. Schedule Calendar Marker (on the day of at 7:00 AM)
                        if (marker) {
                            const [y, m, d] = dateStr.split('-').map(Number);
                            const dateObj = new Date(y, m - 1, d);
                            dateObj.setHours(7, 0, 0, 0); // 7:00 AM local time the day of

                            const now = new Date();
                            if (dateObj.getTime() > now.getTime()) {
                                const title = "📌 Calendar Marker";
                                const body = `Reminder: ${marker.label}`;

                                try {
                                    await Notifications.scheduleNotificationAsync({
                                        content: {
                                            title,
                                            body,
                                            data: { screen: 'Calendar', date: dateStr },
                                            channelId: 'default',
                                        },
                                        trigger: { date: dateObj.getTime() },
                                    });
                                } catch (markerError) {
                                    console.warn(`Failed to schedule marker reminder for ${dateStr}:`, markerError);
                                }
                            } else {
                                console.log(`Skipping past marker reminder for: ${dateStr}`);
                            }
                        }
                    }
                }
            }

            // 5. Schedule Booking Reminders (for one-off events)
            if (settings.bookingReminders !== false && approvedBookings.length > 0) {
                const leadMinutes = 30; // Remind 30 mins before for one-off bookings
                
                for (const booking of approvedBookings) {
                    if (!booking.date || !booking.timeSlot) continue;
                    
                    // Only schedule for future bookings (next 7 days)
                    const bookingDateParts = booking.date.split('-');
                    if (bookingDateParts.length !== 3) continue;
                    
                    const bookingDate = new Date(
                        parseInt(bookingDateParts[0]), 
                        parseInt(bookingDateParts[1]) - 1, 
                        parseInt(bookingDateParts[2])
                    );
                    
                    const now = new Date();
                    const diffDays = (bookingDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
                    if (diffDays < -1 || diffDays > 7) continue;

                    // Parse start time from "08:00 AM - 10:00 AM" or similar
                    const startTimeStr = booking.timeSlot.split(' - ')[0];
                    const { hour: startHour, minute: startMin } = parseTime(startTimeStr);
                    
                    const notifyDate = new Date(bookingDate);
                    notifyDate.setHours(startHour, startMin - leadMinutes, 0, 0);

                    // If reminder time is in the past, skip
                    if (notifyDate.getTime() < now.getTime()) continue;

                    try {
                        await Notifications.scheduleNotificationAsync({
                            content: {
                                title: "📅 Upcoming Hall Booking",
                                body: `Your booking for ${booking.hallName || 'the hall'} starts in ${leadMinutes} minutes at ${startTimeStr}.`,
                                data: { screen: 'MyBookings', bookingId: booking.id },
                                channelId: 'default',
                            },
                            trigger: { date: notifyDate.getTime() },
                        });
                    } catch (bookingError) {
                        console.warn(`Failed to schedule booking reminder for ${booking.id}:`, bookingError);
                    }
                }
            }
            
            const scheduledCount = await Notifications.getAllScheduledNotificationsAsync();
            console.log(`Successfully synced ${scheduledCount.length} local reminders with user settings.`);
        } catch (error) {
            console.error('Error syncing reminders:', error);
        }
    },

    cancelAllReminders: async () => {
        await Notifications.cancelAllScheduledNotificationsAsync();
    },

    scheduleTestHolidayReminder: async () => {
        try {
            const now = new Date();
            const triggerDate = new Date(now.getTime() + 5000); // 5 seconds from now
            
            await Notifications.scheduleNotificationAsync({
                content: {
                    title: "🎊 Holiday Reminder",
                    body: "Tomorrow is a holiday. Enjoy your day!",
                    data: { screen: 'Calendar', date: '2026-06-29' },
                    channelId: 'default',
                },
                trigger: { date: triggerDate.getTime() },
            });
            console.log("Scheduled a test holiday notification for 5 seconds from now.");
            return true;
        } catch (error) {
            console.error('Error scheduling test notification:', error);
            return false;
        }
    },

    /**
     * Unified helper to fetch user data and sync reminders in one go.
     * Prevents code duplication across screens.
     */
    syncRemindersForUser: async (userId, retryCount = 0) => {
        if (!userId) return;
        try {
            console.log('Starting full reminder sync for user:', userId);
            
            // 1. Fetch User Profile with instant offline fallback
            const { authService } = require('./authService');
            let profile = null;
            try {
                const serverPromise = authService.getUserProfile(userId);
                const timeoutPromise = new Promise((_, reject) => 
                    setTimeout(() => reject(new Error('timeout')), 2500)
                );
                profile = await Promise.race([serverPromise, timeoutPromise]);
            } catch (e) {
                console.log('Online user profile fetch failed/timed out, trying local cache...');
                try {
                    const { getDocFromCache, doc } = require('firebase/firestore');
                    const userDoc = await getDocFromCache(doc(db, 'users', userId));
                    if (userDoc.exists()) {
                        profile = { id: userDoc.id, ...userDoc.data() };
                    }
                } catch (cacheErr) {
                    console.error('Failed to get user profile from local cache:', cacheErr);
                }
            }

            if (!profile) {
                console.log('No user profile found locally or online, skipping reminder sync.');
                return;
            }
            
            const savedCourseIds = profile.savedCourses || [];
            const settings = profile.notificationSettings || {};

            // 2. Offline-First safe query wrapper
            const getDocsWithFallback = async (collectionQuery) => {
                try {
                    const serverPromise = getDocs(collectionQuery);
                    const timeoutPromise = new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('timeout')), 2500)
                    );
                    return await Promise.race([serverPromise, timeoutPromise]);
                } catch (e) {
                    console.log('Online getDocs failed/timed out, attempting persistent local cache...');
                    try {
                        const { getDocsFromCache } = require('firebase/firestore');
                        return await getDocsFromCache(collectionQuery);
                    } catch (cacheErr) {
                        console.error('Failed to query from local persistent cache:', cacheErr);
                        throw e;
                    }
                }
            };

            // 3. Fetch required data (Holidays, Markers, Bookings, Timetable) with resilient fallback
            let markers = {};
            try {
                markers = await personalMarkerService.getMarkers();
            } catch (err) {
                console.warn('Failed to fetch personal markers:', err);
            }
            
            const currentYear = new Date().getFullYear();

            let timetableSnap = { docs: [] };
            let coursesSnap = { docs: [] };
            let hallsSnap = { docs: [] };
            let holidaysSnap = { docs: [] };
            let holidaysNextYearSnap = { docs: [] };
            let bookingsSnap = { docs: [] };

            try {
                timetableSnap = await getDocsWithFallback(collection(db, 'hall_timetable'));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch hall_timetable collection', err);
            }

            try {
                coursesSnap = await getDocsWithFallback(collection(db, 'courses'));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch courses collection', err);
            }

            try {
                hallsSnap = await getDocsWithFallback(collection(db, 'halls'));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch halls collection', err);
            }

            try {
                holidaysSnap = await getDocsWithFallback(query(collection(db, 'holidays'), where('year', '==', currentYear)));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch holidays for current year', err);
            }

            try {
                holidaysNextYearSnap = await getDocsWithFallback(query(collection(db, 'holidays'), where('year', '==', currentYear + 1)));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch holidays for next year', err);
            }

            try {
                bookingsSnap = await getDocsWithFallback(query(collection(db, 'bookings'), where('userId', '==', userId), where('status', '==', 'approved')));
            } catch (err) {
                console.warn('Resilient fallback active: Failed to fetch user bookings', err);
            }

            // 4. Map snapshots to arrays safely checking docs existence
            const allEntries = (timetableSnap && timetableSnap.docs ? timetableSnap.docs : []).map(d => ({ id: d.id, ...d.data() }));
            const allCourses = (coursesSnap && coursesSnap.docs ? coursesSnap.docs : []).map(d => ({ id: d.id, ...d.data() }));
            const allHalls = (hallsSnap && hallsSnap.docs ? hallsSnap.docs : []).map(d => ({ id: d.id, ...d.data() }));
            const approvedBookings = (bookingsSnap && bookingsSnap.docs ? bookingsSnap.docs : []).map(d => ({ id: d.id, ...d.data() }));
            
            // Highly robust, category-aware holiday mapping (matching getHolidaysByYear's design)
            const holidays = {};
            const parseHolidayDoc = doc => {
                const data = doc.data();
                if (data && data.date) {
                    const isPoya = data.categories?.toLowerCase().includes('poya');
                    const isFullMoon = data.summary?.toLowerCase().includes('full moon') || data.categories?.toLowerCase().includes('full-poya');
                    holidays[data.date] = {
                        name: data.summary || data.name,
                        categories: data.categories || '',
                        type: isFullMoon ? 'full-poya' : (isPoya ? 'poya' : 'holiday')
                    };
                }
            };
            if (holidaysSnap && holidaysSnap.docs) holidaysSnap.docs.forEach(parseHolidayDoc);
            if (holidaysNextYearSnap && holidaysNextYearSnap.docs) holidaysNextYearSnap.docs.forEach(parseHolidayDoc);

            // 5. Filter lectures based on saved courses and attach hall images
            const savedCoursesInfo = allCourses.filter(c => savedCourseIds.includes(c.id));
            const filteredLectures = allEntries.filter(entry => 
                savedCoursesInfo.some(course => matchesCourse(entry, course))
            ).map(entry => {
                const hall = allHalls.find(h => h.id === entry.hallId || h.name === entry.hallName);
                const hallImage = hall ? (hall.image || (hall.images && hall.images[0]) || hall.imageUrl) : null;
                return { ...entry, hallImage };
            });

            // 6. Call the core sync logic
            await notificationService.syncAllReminders(filteredLectures, holidays, markers, settings, approvedBookings);
            
            // 7. Update App Icon Badge Count (for unread notifications)
            try {
                const unreadNotifs = await getDocsWithFallback(query(
                    collection(db, 'notifications'),
                    where('recipientId', '==', userId),
                    where('read', '==', false)
                ));
                await Notifications.setBadgeCountAsync(unreadNotifs.size);
            } catch (badgeErr) { }

            return true;
        } catch (error) {
            if (error.code === 'permission-denied' && retryCount < 3) {
                console.warn(`Transient permission error in syncRemindersForUser, retrying in 1s (attempt ${retryCount + 1})...`);
                await new Promise(resolve => setTimeout(resolve, 1000));
                return notificationService.syncRemindersForUser(userId, retryCount + 1);
            }
            console.error('Error in syncRemindersForUser:', error);
            return false;
        }
    },

    /**
     * BADGE MANAGEMENT
     * Sets the application icon badge count (the small red number on the app icon)
     */
    setBadgeCount: async (count) => {
        try {
            const finalCount = Math.max(0, count);
            await Notifications.setBadgeCountAsync(finalCount);
            return true;
        } catch (e) {
            console.warn('Failed to set badge count:', e);
            return false;
        }
    },

    getBadgeCount: async () => {
        try {
            return await Notifications.getBadgeCountAsync();
        } catch (e) {
            return 0;
        }
    },

    clearBadge: async () => {
        return await notificationService.setBadgeCount(0);
    },

    incrementBadge: async () => {
        const current = await notificationService.getBadgeCount();
        return await notificationService.setBadgeCount(current + 1);
    }
};

/**
 * HELPER: Parse time strings like "08:00 AM", "1:30 PM", "14:00", or "07:00AM"
 */
function parseTime(timeStr) {
    if (!timeStr) return { hour: 0, minute: 0 };
    
    // Normalize and handle formats like "07:00AM" (no space)
    const normalizedTime = timeStr.trim().toUpperCase();
    const isAMPM = normalizedTime.includes('AM') || normalizedTime.includes('PM');
    
    let hour, minute;
    if (isAMPM) {
        // Extract time parts even if space is missing
        const match = normalizedTime.match(/(\d{1,2}):(\d{2})\s?([AP]M)/);
        if (match) {
            let h = parseInt(match[1]);
            const m = parseInt(match[2]);
            const modifier = match[3];
            
            if (modifier === 'PM' && h < 12) h += 12;
            if (modifier === 'AM' && h === 12) h = 0;
            hour = h;
            minute = m;
        } else {
            // Fallback for simple "HH AM" if needed
            hour = 0;
            minute = 0;
        }
    } else {
        [hour, minute] = normalizedTime.split(':').map(Number);
    }
    
    return { hour: hour || 0, minute: minute || 0 };
}
