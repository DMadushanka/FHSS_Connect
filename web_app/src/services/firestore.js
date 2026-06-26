import { db, auth } from './firebase';
import {
    collection,
    getDocs,
    doc,
    getDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    onSnapshot,
    serverTimestamp,
    writeBatch
} from 'firebase/firestore';

export const firestoreService = {
    // Get Slider Images
    // dashboard: status == 'approved'
    // user: createdBy == userId
    // admin: all
    getSliderImages: async (options = {}) => {
        try {
            const { status, createdBy, isAdmin } = options;
            const q = query(collection(db, 'slider_images'), orderBy('order'), orderBy('createdAt', 'desc'));
            const snapshot = await getDocs(q);
            let images = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            // Apply filters client-side to handle legacy data (missing status)
            if (!isAdmin) {
                if (status) {
                    images = images.filter(img => img.status === status);
                } else if (createdBy) {
                    images = images.filter(img => img.createdBy === createdBy);
                } else {
                    // Default dashboard: approved OR legacy (no status)
                    images = images.filter(img => img.status === 'approved' || !img.status);
                }
            } else if (status) {
                images = images.filter(img => img.status === status);
            }

            return images;
        } catch (error) {
            console.error('Error fetching slider images:', error);
            return [];
        }
    },

    getSliderImage: async (id) => {
        try {
            const docRef = doc(db, 'slider_images', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() };
            }
            return null;
        } catch (error) {
            console.error('Error fetching slider image:', error);
            return null;
        }
    },

    createSliderImage: async (data) => {
        const payload = {
            ...data,
            status: data.status || 'pending',
            createdAt: serverTimestamp()
        };
        const docRef = await addDoc(collection(db, 'slider_images'), payload);

        // Notify admins if pending
        if (payload.status === 'pending') {
            try {
                await bookingService.createNotification({
                    forRole: 'admin',
                    title: 'New Slider Submission',
                    body: `${payload.creatorName || 'A user'} submitted a new slide: ${payload.title}`,
                    image: payload.imageUrl,
                    createdBy: payload.createdBy
                });
            } catch (err) {
                console.warn('Failed to notify admin of slider submission', err);
            }
        }
        return docRef;
    },

    updateSliderImage: async (id, data) => {
        try {
            // If status is being updated, we need to notify the creator
            if (data.status) {
                const slideSnap = await getDoc(doc(db, 'slider_images', id));
                if (slideSnap.exists()) {
                    const slideData = slideSnap.data();
                    const creatorId = slideData.createdBy;
                    
                    if (creatorId) {
                        const statusColor = data.status === 'approved' ? '✅' : '❌';
                        await bookingService.createNotification({
                            userId: creatorId,
                            title: `Slider ${data.status.toUpperCase()}`,
                            body: `${statusColor} Your slide "${slideData.title}" has been ${data.status} by the administrator.`,
                            image: slideData.imageUrl,
                            type: 'slider_status'
                        });
                    }
                }
            }

            return updateDoc(doc(db, 'slider_images', id), {
                ...data,
                updatedAt: serverTimestamp()
            });
        } catch (error) {
            console.error('Error updating slider image:', error);
            throw error;
        }
    },

    deleteSliderImage: async (id) => {
        return deleteDoc(doc(db, 'slider_images', id));
    },

    // Bridge for components using firestoreService for halls
    getAllHalls: async () => hallService.getAllHalls(),
    getHall: async (id) => hallService.getHall(id),
    getDoc: async (coll, id) => {
        try {
            const snap = await getDoc(doc(db, coll, id));
            return snap.exists() ? { id: snap.id, ...snap.data() } : null;
        } catch (error) {
            console.error(`Error fetching ${coll}/${id}:`, error);
            return null;
        }
    }
};

export const hallService = {
    // Get All Halls
    getAllHalls: async () => {
        try {
            const snapshot = await getDocs(collection(db, 'halls'));
            return snapshot.docs
                .map(doc => ({ id: doc.id, ...doc.data() }))
                .filter(h => h.name && h.id !== '_metadata');
        } catch (error) {
            console.error('Error fetching halls:', error);
            return [];
        }
    },

    // Get Hall Details
    getHall: async (id) => {
        try {
            const docRef = doc(db, 'halls', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() };
            }
            return null;
        } catch (error) {
            console.error('Error fetching hall:', error);
            return null;
        }
    },

    createHall: async (hallData) => {
        return addDoc(collection(db, 'halls'), {
            ...hallData,
            createdAt: serverTimestamp()
        });
    },

    updateHall: async (id, data) => {
        return updateDoc(doc(db, 'halls', id), {
            ...data,
            updatedAt: serverTimestamp()
        });
    },

    deleteHall: async (id) => {
        return deleteDoc(doc(db, 'halls', id));
    }
};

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

const cleanupCompletedReschedules = async (bookings) => {
    try {
        const now = new Date();
        const offset = now.getTimezoneOffset();
        const localTime = new Date(now.getTime() - offset * 60 * 1000);
        const todayStr = localTime.toISOString().split('T')[0];
        const currentMinutes = now.getHours() * 60 + now.getMinutes();

        const currentUser = auth.currentUser;
        if (!currentUser) return;

        for (const b of bookings) {
            if (b && (b.type === 'reschedule' || b.type === 'extra' || b.type === 'special')) {
                const bDate = b.date;
                if (!bDate) continue;

                let endTimeStr = '';
                if (b.timeSlot) {
                    const parts = b.timeSlot.split('-');
                    if (parts.length > 1) {
                        endTimeStr = parts[1].trim();
                    }
                }

                const endMinutes = parseTimeToMinutes(endTimeStr);
                if (bDate < todayStr || (bDate === todayStr && endMinutes <= currentMinutes)) {
                    if (b.status === 'approved') {
                        console.log(`[reschedule cleanup] Updating booking ${b.id} status to 'completed' in Firestore`);
                        try {
                            await updateDoc(doc(db, 'bookings', b.id), {
                                status: 'completed',
                                updatedAt: serverTimestamp()
                            });

                            // Remove completed reschedule's original cancelled date from timetable entries
                            if (b.originalDate) {
                                // 1. Clean up hall_timetable entry
                                try {
                                    const timetableRef = collection(db, 'hall_timetable');
                                    const q = query(timetableRef);
                                    const ttSnap = await getDocs(q);
                                    for (const docSnap of ttSnap.docs) {
                                        const data = docSnap.data();
                                        const isCourseMatch = data.courseId === b.courseId || 
                                            (data.courseCode && b.courseCode && data.courseCode.toLowerCase().replace(/\s+/g, '') === b.courseCode.toLowerCase().replace(/\s+/g, ''));
                                        
                                        if (isCourseMatch) {
                                            let needsUpdate = false;
                                            const updatePayload = {};
                                            
                                            if (data.cancelledDates && Array.isArray(data.cancelledDates)) {
                                                const newCancelled = data.cancelledDates.filter(c => c.date !== b.originalDate);
                                                if (newCancelled.length !== data.cancelledDates.length) {
                                                    updatePayload.cancelledDates = newCancelled;
                                                    needsUpdate = true;
                                                }
                                            }
                                            
                                            if (data.onlineDates && Array.isArray(data.onlineDates)) {
                                                const newOnline = data.onlineDates.filter(o => !(o.date === b.originalDate && o.status === 'cancelled'));
                                                if (newOnline.length !== data.onlineDates.length) {
                                                    updatePayload.onlineDates = newOnline;
                                                    needsUpdate = true;
                                                }
                                            }
                                            
                                            if (needsUpdate) {
                                                console.log(`[reschedule cleanup] Removing cancellation for date ${b.originalDate} from timetable entry ${docSnap.id}`);
                                                await updateDoc(doc(db, 'hall_timetable', docSnap.id), {
                                                    ...updatePayload,
                                                    updatedAt: serverTimestamp()
                                                });
                                            }
                                        }
                                    }
                                } catch (ttErr) {
                                    console.warn('[reschedule cleanup] Failed to clean up timetable cancellation:', ttErr);
                                }

                                // 2. Clean up any cancelled bookings that this reschedule resolved (type extra/special/reschedule)
                                try {
                                    const bookingsRef = collection(db, 'bookings');
                                    const q = query(
                                        bookingsRef, 
                                        where('date', '==', b.originalDate), 
                                        where('status', '==', 'cancelled')
                                    );
                                    const bSnap = await getDocs(q);
                                    for (const docSnap of bSnap.docs) {
                                        const data = docSnap.data();
                                        const isCourseMatch = data.courseId === b.courseId || 
                                            (data.courseCode && b.courseCode && data.courseCode.toLowerCase().replace(/\s+/g, '') === b.courseCode.toLowerCase().replace(/\s+/g, ''));
                                        if (isCourseMatch) {
                                            console.log(`[reschedule cleanup] Updating cancelled booking ${docSnap.id} to completed`);
                                            await updateDoc(doc(db, 'bookings', docSnap.id), {
                                                status: 'completed',
                                                updatedAt: serverTimestamp()
                                            });
                                        }
                                    }
                                } catch (bErr) {
                                    console.warn('[reschedule cleanup] Failed to clean up cancelled booking:', bErr);
                                }
                            }
                        } catch (err) {
                            if (err.code !== 'permission-denied') {
                                console.warn(`[reschedule cleanup] Failed to update booking ${b.id} status:`, err.message);
                            }
                        }
                    } else if (b.status === 'pending') {
                        console.log(`[reschedule cleanup] Updating booking ${b.id} status to 'expired' in Firestore`);
                        try {
                            await updateDoc(doc(db, 'bookings', b.id), {
                                status: 'expired',
                                updatedAt: serverTimestamp()
                            });
                        } catch (err) {
                            if (err.code !== 'permission-denied') {
                                console.warn(`[reschedule cleanup] Failed to update booking ${b.id} status:`, err.message);
                            }
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.warn('[reschedule cleanup] Failed during completed reschedules check:', err);
    }
};

const filterCompletedReschedules = (bookings) => {
    try {
        const now = new Date();
        const offset = now.getTimezoneOffset();
        const localTime = new Date(now.getTime() - offset * 60 * 1000);
        const todayStr = localTime.toISOString().split('T')[0];
        const currentMinutes = now.getHours() * 60 + now.getMinutes();

        return bookings.filter((b) => {
            if (b && (b.type === 'reschedule' || b.type === 'extra' || b.type === 'special')) {
                if (b.status === 'completed' || b.status === 'expired') {
                    return false;
                }

                const bDate = b.date;
                if (!bDate) return true;

                let endTimeStr = '';
                if (b.timeSlot) {
                    const parts = b.timeSlot.split('-');
                    if (parts.length > 1) {
                        endTimeStr = parts[1].trim();
                    }
                }

                const endMinutes = parseTimeToMinutes(endTimeStr);
                if (bDate < todayStr || (bDate === todayStr && endMinutes <= currentMinutes)) {
                    return false;
                }
            }
            return true;
        });
    } catch (err) {
        return bookings;
    }
};

export const bookingService = {
    // Create Booking
    createBooking: async (bookingData) => {
        // [NEW] Check for conflicts before creating
        const [startTime, endTime] = bookingData.timeSlot.includes(' - ') 
            ? bookingData.timeSlot.split(' - ') 
            : bookingData.timeSlot.split('-');

        const isAvailable = await timetableService.checkAvailability(
            bookingData.hallId,
            bookingData.date,
            startTime,
            endTime
        );

        if (!isAvailable.available) {
            throw new Error(isAvailable.reason);
        }

        const docRef = await addDoc(collection(db, 'bookings'), {
            ...bookingData,
            createdAt: serverTimestamp(),
            status: 'pending'
        });

        // Notify Admins
        await bookingService.createNotification({
            forRole: 'admin',
            title: 'New Booking Request',
            body: `New request for ${bookingData.hallName} on ${bookingData.date}`,
            bookingId: docRef.id
        });

        // Notify Booking Managers
        await bookingService.createNotification({
            forRole: 'Booking_Manager',
            title: 'New Booking Request',
            body: `New request for ${bookingData.hallName} on ${bookingData.date}`,
            bookingId: docRef.id
        });

        return docRef;
    },

    // Get Bookings for a user (real-time)
    subscribeToBookingsByUser: (userId, callback) => {
        const q = query(collection(db, 'bookings'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
        return onSnapshot(q, (snapshot) => {
            callback(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        });
    },

    // Get All Bookings (Admin)
    getAllBookings: async () => {
        try {
            const snapshot = await getDocs(collection(db, 'bookings'));
            const bookings = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            await cleanupCompletedReschedules(bookings);
            return filterCompletedReschedules(bookings);
        } catch (error) {
            console.error('Error fetching all bookings:', error);
            return [];
        }
    },

    // Get All Bookings without filtering out completed/expired reschedules
    // Used by RescheduleLectures to detect finished reschedule bookings
    getAllBookingsRaw: async () => {
        try {
            const snapshot = await getDocs(collection(db, 'bookings'));
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching all bookings (raw):', error);
            return [];
        }
    },

    // Get future bookings specifically for multiple courses (with cleanup & filtering)
    getFutureBookingsForCourses: async (courseIds, startDate, departmentId = null) => {
        try {
            if (!courseIds || courseIds.length === 0) return [];

            const chunks = [];
            for (let i = 0; i < courseIds.length; i += 30) {
                chunks.push(courseIds.slice(i, i + 30));
            }

            let results = [];
            const promises = chunks.map(chunk => {
                let q = query(
                    collection(db, 'bookings'),
                    where('courseId', 'in', chunk),
                    where('date', '>=', startDate)
                );
                if (departmentId) {
                    q = query(q, where('departmentId', '==', departmentId));
                }
                return getDocs(q);
            });

            const snapshots = await Promise.all(promises);
            snapshots.forEach(snapshot => {
                snapshot.forEach(doc => results.push({ ...doc.data(), id: doc.id }));
            });

            await cleanupCompletedReschedules(results);
            return filterCompletedReschedules(results);
        } catch (error) {
            console.error('Error getting future bookings for courses:', error);
            return [];
        }
    },

    // Get Single Booking
    getBooking: async (id) => {
        try {
            const docRef = doc(db, 'bookings', id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() };
            }
            return null;
        } catch (error) {
            console.error('Error fetching booking:', error);
            return null;
        }
    },

    // Update Booking Status
    updateBooking: async (id, data) => {
        const bookingRef = doc(db, 'bookings', id);

        // Get existing data to find userId if not provided
        if (data.status) {
            const snap = await getDoc(bookingRef);
            const bookingData = snap.data();

            if (bookingData && bookingData.userId) {
                // Notify User
                const isApproved = data.status === 'approved';
                const isRejected = data.status === 'rejected';

                let body = isApproved
                    ? `Great news! Your booking for ${bookingData.hallName} on ${bookingData.date} has been approved.`
                    : `We regret to inform you that your booking request for ${bookingData.hallName} on ${bookingData.date} could not be approved at this time.`;

                if (isRejected && data.rejectionReason) {
                    body += `\n\nReason: ${data.rejectionReason}`;
                }

                await bookingService.createNotification({
                    recipientId: bookingData.userId,
                    title: isApproved ? 'Booking Confirmed! 🎉' : 'Booking Request Update',
                    body: body,
                    bookingId: id,
                    type: isApproved ? 'booking_approved' : 'booking_rejected',
                    status: data.status
                });

                // Also notify responsible person(s) if approved!
                if (isApproved && bookingData.responsiblePersons && Array.isArray(bookingData.responsiblePersons)) {
                    for (const person of bookingData.responsiblePersons) {
                        if (person.uid) {
                            try {
                                await bookingService.createNotification({
                                    recipientId: person.uid,
                                    title: 'Responsible Person Assignment 🏛️',
                                    body: `You are assigned as the responsible person for the event: "${bookingData.purpose || 'Hall Event'}" at ${bookingData.hallName} on ${bookingData.date} from ${bookingData.timeSlot}.`,
                                    bookingId: id,
                                    type: 'booking_assigned',
                                    status: 'approved'
                                });
                            } catch (e) {
                                console.warn('Failed to notify responsible person:', person.uid, e);
                            }
                        }
                    }
                }
            }
        }

        return updateDoc(bookingRef, {
            ...data,
            updatedAt: serverTimestamp()
        });
    },

    // Get bookings for a hall
    getBookingsByHall: async (hallId) => {
        const q = query(collection(db, 'bookings'), where('hallId', '==', hallId));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },

    // Get bookings for a specific day/date
    getBookingsByDay: async (day, date) => {
        try {
            const q = query(
                collection(db, 'bookings'),
                where('date', '==', date)
            );
            const querySnapshot = await getDocs(q);
            return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting bookings by day:', error);
            return [];
        }
    },

    // Notifications
    createNotification: async (data) => {
        return addDoc(collection(db, 'notifications'), {
            ...data,
            read: false,
            createdAt: serverTimestamp()
        });
    },

    subscribeToNotificationsForUser: (userId, callback) => {
        const q = query(collection(db, 'notifications'), where('recipientId', '==', userId), orderBy('createdAt', 'desc'));
        return onSnapshot(q, (snapshot) => {
            callback(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        });
    },

    subscribeToNotificationsByRole: (role, callback) => {
        const q = query(collection(db, 'notifications'), where('forRole', '==', role), orderBy('createdAt', 'desc'));
        return onSnapshot(q, (snapshot) => {
            callback(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        });
    },

    subscribeToNotificationsForAdmin: (callback) => {
        return bookingService.subscribeToNotificationsByRole('admin', callback);
    },

    markNotificationRead: async (id) => {
        return updateDoc(doc(db, 'notifications', id), { read: true });
    },

    deleteNotification: async (id) => {
        return deleteDoc(doc(db, 'notifications', id));
    }
};

export const courseService = {
    getAllCourses: async () => {
        try {
            const q = query(collection(db, 'courses'), orderBy('code'));
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching courses:', error);
            return [];
        }
    },

    // Get only courses corresponding to the provided array of IDs
    getCoursesByIds: async (courseIds) => {
        try {
            if (!courseIds || courseIds.length === 0) return [];
            
            const docPromises = courseIds.map(id => getDoc(doc(db, 'courses', id)));
            const snaps = await Promise.all(docPromises);
            
            const results = [];
            snaps.forEach(snap => {
                if (snap.exists()) {
                    results.push({ ...snap.data(), id: snap.id });
                }
            });
            return results;
        } catch (error) {
            console.error('Error fetching courses by IDs:', error);
            return [];
        }
    },

    addCourse: async (courseData) => {
        // Check for duplicates based on code
        const q = query(collection(db, 'courses'), where('code', '==', courseData.code));
        const snapshot = await getDocs(q);
        
        if (!snapshot.empty) {
            // Update existing course
            const docId = snapshot.docs[0].id;
            const docRef = doc(db, 'courses', docId);
            return updateDoc(docRef, {
                ...courseData,
                updatedAt: serverTimestamp()
            });
        }

        return addDoc(collection(db, 'courses'), {
            ...courseData,
            createdAt: serverTimestamp()
        });
    },

    updateCourse: async (id, data) => {
        return updateDoc(doc(db, 'courses', id), {
            ...data,
            updatedAt: serverTimestamp()
        });
    },

    deleteCourse: async (id) => {
        return deleteDoc(doc(db, 'courses', id));
    },

    // Batch add courses (for CSV upload)
    addCoursesBatch: async (courses) => {
        const batch = writeBatch(db);
        const coursesRef = collection(db, 'courses');

        // Firestore batches are limited to 500 writes. 
        // Our file is < 400 lines, so one batch is fine.
        // But to be safe, we should loop chunks if it grows.
        // For now, simple implementation.

        let operationCount = 0;

        for (const course of courses) {
            // Create a ref with auto-ID
            const newDocRef = doc(coursesRef);
            batch.set(newDocRef, {
                ...course,
                createdAt: serverTimestamp()
            });
            operationCount++;
        }

        if (operationCount > 0) {
            await batch.commit();
        }
        return operationCount;
    }
};

export const timetableService = {
    // Add a single timetable entry
    addTimetableEntry: async (entry) => {
        // Validation: Check if entry overlaps with existing timetable entries
        const conflicts = await timetableService.checkTimetableConflict(
            entry.hallId,
            entry.dayOfWeek, // "Monday", "Tuesday", etc.
            entry.startTime,
            entry.endTime
        );

        if (conflicts) {
            throw new Error(`Conflict with existing lecture: ${conflicts.courseName} (${conflicts.startTime} - ${conflicts.endTime})`);
        }

        return addDoc(collection(db, 'hall_timetable'), {
            ...entry,
            createdAt: serverTimestamp()
        });
    },

    // Get all timetable entries for a specific hall
    getTimetableForHall: async (hallId) => {
        try {
            const q = query(collection(db, 'hall_timetable'), where('hallId', '==', hallId));
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching timetable:', error);
            return [];
        }
    },

    // Get ALL timetable entries for all halls
    getAllTimetableEntries: async () => {
        try {
            const snapshot = await getDocs(collection(db, 'hall_timetable'));
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching all timetable entries:', error);
            return [];
        }
    },

    // Get timetable entries for multiple courses (Optimized)
    getTimetableForCourses: async (courseIds) => {
        try {
            if (!courseIds || courseIds.length === 0) return [];
            
            // 1. Fetch all entries (cached or fresh depending on implementation)
            const allEntries = await timetableService.getAllTimetableEntries();
            
            // 2. Fetch course documents corresponding to target IDs to resolve their codes & names
            const courses = await courseService.getCoursesByIds(courseIds);
            
            // 3. Filter entries in memory
            const results = allEntries.filter(entry => {
                return courses.some(course => {
                    const courseId = course.id;
                    const courseCodeClean = (course.code || '').toLowerCase().replace(/\s+/g, '');
                    const courseNameClean = (course.name || '').toLowerCase().replace(/\s+/g, '');
                    
                    const entryCourseId = entry.courseId;
                    const entryCourseIds = entry.courseIds || [];
                    const entryCodeClean = (entry.courseCode || '').toLowerCase().replace(/\s+/g, '');
                    const entryNameClean = (entry.courseName || '').toLowerCase().replace(/\s+/g, '');
                    
                    // Match by ID
                    if (entryCourseId === courseId) return true;
                    if (entryCourseIds.includes(courseId)) return true;
                    
                    // Match by Code/Name substring (essential for Excel-uploaded template slots)
                    if (courseCodeClean && (entryCodeClean.includes(courseCodeClean) || entryNameClean.includes(courseCodeClean))) return true;
                    if (courseNameClean && entryNameClean.includes(courseNameClean)) return true;
                    
                    return false;
                });
            });
            
            return results;
        } catch (error) {
            console.error('Error fetching timetable by courses:', error);
            return [];
        }
    },

    // Update a single timetable entry
    updateTimetableEntry: async (id, entry) => {
        const payload = { ...entry };
        delete payload.id;
        delete payload.createdAt;
        return updateDoc(doc(db, 'hall_timetable', id), {
            ...payload,
            updatedAt: serverTimestamp()
        });
    },

    // Delete an entry
    deleteTimetableEntry: async (id) => {
        return deleteDoc(doc(db, 'hall_timetable', id));
    },

    // Check if a new timetable entry conflicts with EXISTING timetable entries
    checkTimetableConflict: async (hallId, dayOfWeek, newStart, newEnd, excludeId = null) => {
        // Get all entries for this hall on this day
        const q = query(
            collection(db, 'hall_timetable'),
            where('hallId', '==', hallId),
            where('dayOfWeek', '==', dayOfWeek)
        );
        const snapshot = await getDocs(q);
        const entries = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));

        // Simple time overlap check
        // Time format: "HH:MM"
        // Overlap logic: (StartA < EndB) and (EndA > StartB)

        for (const entry of entries) {
            if (excludeId && entry.id === excludeId) continue;
            if (newStart < entry.endTime && newEnd > entry.startTime) {
                return entry; // Return conflicting entry
            }
        }
        return null;
    },

    // Core availability check for BOOKINGS (reschedules, extra lectures, events)
    checkAvailability: async (hallId, dateString, startTime, endTime) => {
        const date = new Date(dateString);
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const dayName = days[date.getDay()];

        // Helper: convert HH:MM to comparable minutes
        const toMins = (t) => {
            if (!t) return 0;
            const [h, m] = t.split(':').map(Number);
            return (h || 0) * 60 + (m || 0);
        };
        const newStart = toMins(startTime);
        const newEnd = toMins(endTime);
        const overlaps = (s1, e1, s2, e2) => s1 < e2 && e1 > s2;

        // 1. Check Fixed Timetable — but SKIP lectures cancelled on this date
        const ttQuery = query(
            collection(db, 'hall_timetable'),
            where('hallId', '==', hallId),
            where('dayOfWeek', '==', dayName)
        );
        const ttSnapshot = await getDocs(ttQuery);
        const ttEntries = ttSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));

        for (const entry of ttEntries) {
            // Skip if this lecture is cancelled on the specific date
            const isCancelled = entry.cancelledDates && 
                Array.isArray(entry.cancelledDates) &&
                entry.cancelledDates.some(c => c.date === dateString);
            if (isCancelled) continue;

            // [NEW] Skip if this lecture is online AND hall is NOT kept reserved
            const onlineInfo = entry.onlineDates && 
                Array.isArray(entry.onlineDates) &&
                entry.onlineDates.find(o => o.date === dateString);
            if (onlineInfo && onlineInfo.keepHall === false) continue;

            if (overlaps(newStart, newEnd, toMins(entry.startTime), toMins(entry.endTime))) {
                return {
                    available: false,
                    reason: `Unavailable: Lecture scheduled for this hall (${entry.courseName || 'Unknown Course'}) at ${entry.startTime}–${entry.endTime}`
                };
            }
        }

        // 2. Check existing approved bookings (including approved reschedules) on the same date
        const bQuery = query(
            collection(db, 'bookings'),
            where('hallId', '==', hallId),
            where('date', '==', dateString),
            where('status', '==', 'approved')
        );
        const bSnapshot = await getDocs(bQuery);
        const bookings = bSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));

        for (const booking of bookings) {
            if (!booking.timeSlot) continue;
            
            // [NEW] Skip if this booking is online AND hall is NOT kept reserved
            if (booking.isOnline && booking.keepHall === false) continue;
            // Handle both "HH:MM - HH:MM" and "HH:MM-HH:MM" formats
            let bStart, bEnd;
            if (booking.timeSlot.includes(' - ')) {
                [bStart, bEnd] = booking.timeSlot.split(' - ');
            } else {
                [bStart, bEnd] = booking.timeSlot.split('-');
            }
            if (bStart && bEnd && overlaps(newStart, newEnd, toMins(bStart.trim()), toMins(bEnd.trim()))) {
                return {
                    available: false,
                    reason: `Unavailable: Hall already booked (${booking.purpose || 'Existing booking'}) at ${bStart}–${bEnd}`
                };
            }
        }

        return { available: true };
    },
    
    // Save user's selected courses
    saveUserTimetable: async (userId, courseIds, courseMediums = {}) => {
        try {
            const userRef = doc(db, 'users', userId);
            await updateDoc(userRef, {
                savedCourses: courseIds,
                savedCoursesMediums: courseMediums,
                updatedAt: serverTimestamp()
            });
            return true;
        } catch (error) {
            console.error('Error saving user timetable:', error);
            throw error;
        }
    },

    // Helper to notify students by course
    notifyUsersByCourse: async (courseId, title, body, data = {}) => {
        if (!courseId) return;
        try {
            const q = query(collection(db, 'users'), where('savedCourses', 'array-contains', courseId));
            const snap = await getDocs(q);
            const batch = writeBatch(db);

            snap.forEach(userDoc => {
                const notifRef = doc(collection(db, 'notifications'));
                batch.set(notifRef, {
                    recipientId: userDoc.id,
                    title,
                    body,
                    ...data,
                    read: false,
                    createdAt: serverTimestamp()
                });
            });

            await batch.commit();
            return true;
        } catch (error) {
            console.warn('notifyUsersByCourse error:', error);
            return false;
        }
    },

    // Cancel a specific lecture instance
    cancelLecture: async (entryId, date, reason, courseId, isReschedule = false) => {
        try {
            const collectionName = isReschedule ? 'bookings' : 'hall_timetable';
            const entryRef = doc(db, collectionName, entryId);
            let entrySnap = await getDoc(entryRef);

            if (!entrySnap.exists()) {
                // Try fallback
                const otherColl = isReschedule ? 'hall_timetable' : 'bookings';
                const fallbackRef = doc(db, otherColl, entryId);
                const fallbackSnap = await getDoc(fallbackRef);
                if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
                return timetableService.cancelLecture(entryId, date, reason, courseId, !isReschedule);
            }

            const data = entrySnap.data();
            const resolvedCourseId = courseId || data.courseId || (data.courseIds && data.courseIds[0]);

            if (isReschedule) {
                // For reschedules (bookings), we just mark it cancelled
                await updateDoc(entryRef, {
                    status: 'cancelled',
                    cancellationReason: reason,
                    updatedAt: serverTimestamp()
                });
                // Notify — fire and forget, don't let notification failure break the cancel
                timetableService.notifyUsersByCourse(resolvedCourseId, 'Rescheduled Lecture Cancelled ⚠️', 
                    `The rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date || date} has been cancelled.`,
                    { type: 'lecture_cancelled', bookingId: entryId, date, reason }
                ).catch(e => console.warn('Notify error (non-fatal):', e));
                return true;
            }

            const cancelledDates = data.cancelledDates || [];

            if (cancelledDates.some(c => c.date === date)) {
                throw new Error('Lecture is already cancelled for this date');
            }

            const newCancelledDates = [...cancelledDates, {
                date,
                reason,
                cancelledAt: new Date().toISOString()
            }];

            await updateDoc(entryRef, {
                cancelledDates: newCancelledDates,
                updatedAt: serverTimestamp()
            });

            // Notify — fire and forget, don't let notification failure break the cancel
            timetableService.notifyUsersByCourse(resolvedCourseId, 'Lecture Cancelled ⚠️', 
                `The lecture for ${data.courseCode || data.courseName} on ${date} has been cancelled. Reason: ${reason}`,
                { type: 'lecture_cancelled', date, reason }
            ).catch(e => console.warn('Notify error (non-fatal):', e));

            return true;
        } catch (error) {
            console.error('Error cancelling lecture:', error);
            throw error;
        }
    },

    // Mark a specific lecture instance as online
    setLectureOnline: async (entryId, date, zoomLink, courseId, isReschedule = false, keepHall = false) => {
        try {
            const collectionName = isReschedule ? 'bookings' : 'hall_timetable';
            const entryRef = doc(db, collectionName, entryId);
            let entrySnap = await getDoc(entryRef);

            if (!entrySnap.exists()) {
                // Try fallback
                const otherColl = isReschedule ? 'hall_timetable' : 'bookings';
                const fallbackRef = doc(db, otherColl, entryId);
                const fallbackSnap = await getDoc(fallbackRef);
                if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
                return timetableService.setLectureOnline(entryId, date, zoomLink, courseId, !isReschedule, keepHall);
            }

            const data = entrySnap.data();
            const resolvedCourseId = courseId || data.courseId || (data.courseIds && data.courseIds[0]);

            if (isReschedule) {
                // For reschedules (bookings), we update the booking doc itself
                await updateDoc(entryRef, {
                    isOnline: true,
                    zoomLink,
                    keepHall,
                    updatedAt: serverTimestamp()
                });
                // Notify — fire and forget
                timetableService.notifyUsersByCourse(resolvedCourseId, 'Rescheduled Lecture Moved Online 💻', 
                    `The rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date || date} will be conducted online. ${keepHall ? 'The hall will still be available for students.' : 'The hall will NOT be occupied.'} Join via provided link.`,
                    { type: 'lecture_online', bookingId: entryId, lectureId: entryId, courseId: resolvedCourseId, date, zoomLink, screen: 'Timetable' }
                ).catch(e => console.warn('Notify error (non-fatal):', e));
                return true;
            }

            const onlineDates = data.onlineDates || [];

            if (onlineDates.some(o => o.date === date)) {
                const idx = onlineDates.findIndex(o => o.date === date);
                onlineDates[idx].zoomLink = zoomLink;
                onlineDates[idx].keepHall = keepHall;
                onlineDates[idx].updatedAt = new Date().toISOString();
            } else {
                onlineDates.push({
                    date,
                    zoomLink,
                    keepHall,
                    updatedAt: new Date().toISOString()
                });
            }

            // Remove from cancelled if exists
            const cancelledDates = (data.cancelledDates || []).filter(c => c.date !== date);

            await updateDoc(entryRef, {
                onlineDates: onlineDates,
                cancelledDates: cancelledDates,
                updatedAt: serverTimestamp()
            });

            // Notify — fire and forget
            timetableService.notifyUsersByCourse(resolvedCourseId, 'Lecture Moved Online 💻', 
                `The lecture for ${data.courseCode || data.courseName} on ${date} will be conducted online. ${keepHall ? 'The hall will still be available for students.' : 'The hall will NOT be occupied.'} Join via provided link.`,
                { type: 'lecture_online', lectureId: entryId, courseId: resolvedCourseId, date, zoomLink, screen: 'Timetable' }
            ).catch(e => console.warn('Notify error (non-fatal):', e));

            return true;
        } catch (error) {
            console.error('Error setting lecture online:', error);
            throw error;
        }
    },

    // Cancel an online lecture instance (converts it back to cancelled, not just online)
    cancelOnlineLecture: async (entryId, date, reason, courseId, isReschedule = false) => {
        try {
            const collectionName = isReschedule ? 'bookings' : 'hall_timetable';
            const entryRef = doc(db, collectionName, entryId);
            let entrySnap = await getDoc(entryRef);

            if (!entrySnap.exists()) {
                const otherColl = isReschedule ? 'hall_timetable' : 'bookings';
                const fallbackRef = doc(db, otherColl, entryId);
                const fallbackSnap = await getDoc(fallbackRef);
                if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
                return timetableService.cancelOnlineLecture(entryId, date, reason, courseId, !isReschedule);
            }

            const data = entrySnap.data();
            const resolvedCourseId = courseId || data.courseId || (data.courseIds && data.courseIds[0]);

            if (isReschedule) {
                // For online reschedule bookings: mark as fully cancelled
                await updateDoc(entryRef, {
                    status: 'cancelled',
                    isOnline: false,
                    cancellationReason: reason,
                    updatedAt: serverTimestamp()
                });
                // Notify — fire and forget
                timetableService.notifyUsersByCourse(
                    resolvedCourseId,
                    'Online Lecture Cancelled ⚠️',
                    `The online rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date || date} has been cancelled. Reason: ${reason}`,
                    { type: 'lecture_cancelled', bookingId: entryId, lectureId: entryId, courseId: resolvedCourseId, date, reason, screen: 'Timetable' }
                ).catch(e => console.warn('Notify error (non-fatal):', e));
                return true;
            }

            // For regular timetable entries:
            // 1. Remove this date from onlineDates
            const onlineDates = (data.onlineDates || []).filter(o => o.date !== date);

            // 2. Add to cancelledDates
            const cancelledDates = data.cancelledDates || [];
            if (cancelledDates.some(c => c.date === date)) {
                throw new Error('Lecture is already cancelled for this date');
            }
            const newCancelledDates = [...cancelledDates, {
                date,
                reason,
                cancelledAt: new Date().toISOString(),
                wasOnline: true
            }];

            await updateDoc(entryRef, {
                onlineDates,
                cancelledDates: newCancelledDates,
                updatedAt: serverTimestamp()
            });

            // Notify — fire and forget
            timetableService.notifyUsersByCourse(
                resolvedCourseId,
                'Online Lecture Cancelled ⚠️',
                `The online lecture for ${data.courseCode || data.courseName} on ${date} has been cancelled. Reason: ${reason}`,
                { type: 'lecture_cancelled', lectureId: entryId, courseId: resolvedCourseId, date, reason, screen: 'Timetable' }
            ).catch(e => console.warn('Notify error (non-fatal):', e));

            return true;
        } catch (error) {
            console.error('Error cancelling online lecture:', error);
            throw error;
        }
    },

    // Get user's saved courses
    getUserTimetable: async (userId) => {
        try {
            const userRef = doc(db, 'users', userId);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
                return userSnap.data().savedCourses || [];
            }
            return [];
        } catch (error) {
            console.error('Error getting user timetable:', error);
            return [];
        }
    }
};

export const userService = {
    getAllUsers: async () => {
        const snapshot = await getDocs(collection(db, 'users'));
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },
    getLecturersByCourse: async (courseId) => {
        try {
            if (!courseId) return [];
            const q = query(
                collection(db, 'users'), 
                where('role', 'in', ['lecturer', 'Lecturer', 'Staff', 'lecture']), 
                where('savedCourses', 'array-contains', courseId)
            );
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching lecturers by course:', error);
            return [];
        }
    },
    getUserProfile: async (uid) => {
        const snap = await getDoc(doc(db, 'users', uid));
        return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    updateUserRole: async (uid, role) => {
        return updateDoc(doc(db, 'users', uid), { role });
    },
    updateUser: async (uid, userData) => {
        return updateDoc(doc(db, 'users', uid), {
            ...userData,
            updatedAt: serverTimestamp()
        });
    },
    deleteUser: async (uid) => {
        return deleteDoc(doc(db, 'users', uid));
    },
    toggleUserBlock: async (uid, isBlocked) => {
        return updateDoc(doc(db, 'users', uid), { 
            isBlocked,
            updatedAt: serverTimestamp()
        });
    }
};

export const roleService = {
    getAllRoles: async () => {
        try {
            const snapshot = await getDocs(collection(db, 'roles'));
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching roles:', error);
            return [];
        }
    },
    createRole: async (roleData) => {
        return addDoc(collection(db, 'roles'), {
            ...roleData,
            createdAt: serverTimestamp()
        });
    },
    updateRole: async (id, roleData) => {
        return updateDoc(doc(db, 'roles', id), {
            ...roleData,
            updatedAt: serverTimestamp()
        });
    },
    deleteRole: async (id) => {
        return deleteDoc(doc(db, 'roles', id));
    },
    getRole: async (id) => {
        const snap = await getDoc(doc(db, 'roles', id));
        return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    }
};

export const reportingService = {
    getAllReports: async () => {
        try {
            const q = query(collection(db, 'issue_reports'), orderBy('createdAt', 'desc'));
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching reports:', error);
            return [];
        }
    },
    subscribeToReports: (callback) => {
        const q = query(collection(db, 'issue_reports'), orderBy('createdAt', 'desc'));
        return onSnapshot(q, (snapshot) => {
            callback(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        });
    },
    updateReportStatus: async (id, status) => {
        try {
            const reportRef = doc(db, 'issue_reports', id);
            const reportSnap = await getDoc(reportRef);
            
            await updateDoc(reportRef, {
                status,
                updatedAt: serverTimestamp()
            });

            if (reportSnap.exists()) {
                const reportData = reportSnap.data();
                const userId = reportData.userId;
                if (userId && userId !== 'anon') {
                    const statusText = status === 'in-progress' ? 'In Progress' : status === 'resolved' ? 'Resolved' : status;
                    await bookingService.createNotification({
                        recipientId: userId,
                        title: `Issue Report Update 🛠️`,
                        body: `Your report for the category "${reportData.category}" in ${reportData.hallName} has been updated to "${statusText}".`,
                        createdBy: auth.currentUser?.uid || 'system'
                    });
                }
            }
        } catch (error) {
            console.error('Error updating report status:', error);
            throw error;
        }
    },
    createReport: async (reportData) => {
        return addDoc(collection(db, 'issue_reports'), {
            ...reportData,
            status: 'pending',
            createdAt: serverTimestamp()
        });
    }
};

export const miscService = {
    getDepartments: async () => {
        try {
            const q = query(collection(db, 'departments'), orderBy('name'));
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching departments:', error);
            return [];
        }
    },
    addDepartment: async (name) => {
        return addDoc(collection(db, 'departments'), { name });
    },
    updateDepartment: async (id, data) => {
        const docRef = doc(db, 'departments', id);
        return updateDoc(docRef, data);
    },
    deleteDepartment: async (id) => {
        const docRef = doc(db, 'departments', id);
        return deleteDoc(docRef);
    },

    // Degree Management (Sub-collection of departments)
    getDegrees: async (deptId) => {
        try {
            if (!deptId) return [];
            const q = query(collection(db, 'departments', deptId, 'degrees'), orderBy('name'));
            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error fetching degrees:', error);
            return [];
        }
    },
    addDegree: async (deptId, data) => {
        return addDoc(collection(db, 'departments', deptId, 'degrees'), {
            ...data,
            createdAt: serverTimestamp()
        });
    },
    updateDegree: async (deptId, degreeId, data) => {
        const docRef = doc(db, 'departments', deptId, 'degrees', degreeId);
        return updateDoc(docRef, {
            ...data,
            updatedAt: serverTimestamp()
        });
    },
    deleteDegree: async (deptId, degreeId) => {
        const docRef = doc(db, 'departments', deptId, 'degrees', degreeId);
        return deleteDoc(docRef);
    }
};

export const holidayService = {
    // Upload multiple holidays using batch (useful for CSV upload)
    uploadHolidays: async (holidays, year) => {
        try {
            const batch = writeBatch(db);

            holidays.forEach(holiday => {
                const holidayId = `${year}_${holiday.uid || Math.random().toString(36).substr(2, 9)}`;
                const holidayRef = doc(db, 'holidays', holidayId);
                batch.set(holidayRef, {
                    ...holiday,
                    year: parseInt(year),
                    updatedAt: serverTimestamp()
                });
            });

            await batch.commit();
        } catch (error) {
            console.error('Error uploading holidays:', error);
            throw error;
        }
    },

    // Get holidays for a specific year
    getHolidaysByYear: async (year) => {
        try {
            const q = query(
                collection(db, 'holidays'),
                where('year', '==', parseInt(year))
            );
            const querySnapshot = await getDocs(q);
            const holidays = {};
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                const isPoya = data.categories?.toLowerCase().includes('poya');
                const isFullMoon = data.summary?.toLowerCase().includes('full moon') || data.categories?.toLowerCase().includes('full-poya');

                holidays[data.date] = {
                    name: data.summary,
                    categories: data.categories || '',
                    type: isFullMoon ? 'full-poya' : (isPoya ? 'poya' : 'holiday')
                };
            });
            return holidays;
        } catch (error) {
            console.error('Error getting holidays:', error);
            throw error;
        }
    }
};

export const settingsService = {
    getSettings: async (settingsId = 'hall_charges') => {
        try {
            const docRef = doc(db, 'settings', settingsId);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() };
            }
            return null;
        } catch (error) {
            console.error('Error fetching settings:', error);
            return null;
        }
    },

    updateSettings: async (settingsId, data) => {
        try {
            const docRef = doc(db, 'settings', settingsId);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                await updateDoc(docRef, {
                    ...data,
                    updatedAt: serverTimestamp()
                });
            } else {
                const { setDoc } = await import('firebase/firestore'); // Fallback if setDoc not imported
                await setDoc(docRef, {
                    ...data,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                });
            }
            return true;
        } catch (error) {
            console.error('Error updating/creating settings:', error);
            return false;
        }
    }
};

export const chatService = {
    // Get groups for a user based on their profile
    getGroupsForUser: async (userProfile) => {
        try {
            const groups = [];
            
            // Helper to get member counts (optionally filtered by medium)
            const getMemberCount = async (type, id, medium = null) => {
                try {
                    let q;
                    if (type === 'faculty') {
                        q = query(collection(db, 'users'));
                    } else if (type === 'department') {
                        q = query(collection(db, 'users'), where('departmentId', '==', id));
                    } else if (type === 'course') {
                        q = query(collection(db, 'users'), where('savedCourses', 'array-contains', id));
                    }
                    const snapshot = await getDocs(q);
                    let size = snapshot.size;

                    if (type === 'course' && medium) {
                        const users = snapshot.docs.map(doc => doc.data());
                        size = users.filter(u => {
                            const uMediums = u.savedCoursesMediums || {};
                            const uMed = uMediums[id] || 'EML';
                            const list = Array.isArray(uMed)
                                ? uMed
                                : (typeof uMed === 'string' ? uMed.split(',').map(m => m.trim()) : [uMed]);
                            return list.some(m => m.toUpperCase() === medium.toUpperCase());
                        }).length;
                    }
                    return size;
                } catch (e) {
                    console.error('Count error:', e);
                    return 0;
                }
            };

            // 1. Faculty Level (Global)
            const facultyCount = await getMemberCount('faculty');
            groups.push({
                id: 'faculty_global',
                name: 'USJ Faculty Hub',
                type: 'faculty',
                memberCount: facultyCount,
                description: 'General discussion for all students and staff.'
            });

            // 2. Department Level
            if (userProfile.departmentId || userProfile.department) {
                const deptId = userProfile.departmentId || userProfile.department;
                const deptCount = await getMemberCount('department', deptId);
                groups.push({
                    id: `dept_${deptId.replace(/\s+/g, '_')}`,
                    name: `${userProfile.department} Circle`,
                    type: 'department',
                    relatedId: deptId,
                    memberCount: deptCount,
                    description: `Official group for ${userProfile.department} students.`
                });
            }

            // 3. Course Level (Separated by Language Medium)
            if (userProfile.savedCourses && userProfile.savedCourses.length > 0) {
                // Fetch course names
                const courseDocs = await Promise.all(
                    userProfile.savedCourses.map(id => getDoc(doc(db, 'courses', id)))
                );
                
                const savedMediums = userProfile.savedCoursesMediums || {};
                
                for (let i = 0; i < courseDocs.length; i++) {
                    const courseSnap = courseDocs[i];
                    if (courseSnap.exists()) {
                        const courseData = courseSnap.data();
                        const courseId = userProfile.savedCourses[i];
                        
                        // Resolve user's preferred medium
                        const medVal = savedMediums[courseId] || 'EML';
                        const list = Array.isArray(medVal)
                            ? medVal
                            : (typeof medVal === 'string' ? medVal.split(',').map(m => m.trim()) : [medVal]);
                        const medium = list[0] || 'EML';
                        const courseCount = await getMemberCount('course', courseId, medium);
                        
                        groups.push({
                            id: `course_${courseId}_${medium}`,
                            name: `${courseData.code || courseData.name} (${medium}) Study Group`,
                            type: 'course',
                            relatedId: courseId,
                            memberCount: courseCount,
                            description: `Peer discussion for ${courseData.name} (${medium} Medium).`,
                            departmentId: courseData.departmentId || '',
                            departmentName: courseData.departmentName || courseData.department || ''
                        });
                    }
                }
            }

            return groups;
        } catch (error) {
            console.error('Error fetching groups:', error);
            return [];
        }
    },

    // Listen for messages in a group
    subscribeToMessages: (groupId, callback) => {
        const q = query(
            collection(db, 'chat_messages'),
            where('groupId', '==', groupId),
            orderBy('createdAt', 'asc')
        );
        
        return onSnapshot(q, (snapshot) => {
            const messages = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            callback(messages);
        }, (error) => {
            console.error('Chat subscription error:', error);
        });
    },

    // Send a message
    sendMessage: async (groupId, messageData, groupType = null, relatedId = null, groupName = '') => {
        try {
            const docRef = await addDoc(collection(db, 'chat_messages'), {
                groupId,
                ...messageData,
                createdAt: serverTimestamp()
            });

            // If we have group metadata, broadcast push notifications to mobile users
            if (groupType && relatedId) {
                try {
                    const members = await chatService.getGroupMembers(groupType, relatedId);
                    const otherMemberTokens = members
                        .filter(m => m.id !== messageData.senderId && (m.pushToken || m.expoPushToken))
                        .map(m => m.pushToken || m.expoPushToken);

                    if (otherMemberTokens.length > 0) {
                        await chatService.sendPushNotification(
                            otherMemberTokens,
                            `💬 ${groupName || 'New Message'}`,
                            `${messageData.senderName}: ${messageData.text}`,
                            { screen: 'Chat', groupId, groupName, groupType, relatedId }
                        );
                    }
                } catch (pushErr) {
                    console.warn('Chat push notification failed:', pushErr);
                }
            }

            return docRef;
        } catch (error) {
            console.error('Error sending message:', error);
            throw error;
        }
    },

    updateTableData: async (messageId, updatedTableConfig) => {
        try {
            const docRef = doc(db, 'chat_messages', messageId);
            await updateDoc(docRef, { tableConfig: updatedTableConfig });
        } catch (e) {
            console.error('Error updating table data:', e);
            throw e;
        }
    },

    editMessage: async (messageId, newText) => {
        try {
            const docRef = doc(db, 'chat_messages', messageId);
            await updateDoc(docRef, {
                text: newText,
                isEdited: true,
                updatedAt: serverTimestamp()
            });
        } catch (error) {
            console.error('Error editing message:', error);
            throw error;
        }
    },

    deleteMessage: async (messageId) => {
        try {
            const docRef = doc(db, 'chat_messages', messageId);
            await updateDoc(docRef, {
                isDeleted: true,
                text: 'This message was deleted',
                tableConfig: null,
                updatedAt: serverTimestamp()
            });
        } catch (error) {
            console.error('Error deleting message:', error);
            throw error;
        }
    },

    markMessageAsSeen: async (messageId) => {
        try {
            const docRef = doc(db, 'chat_messages', messageId);
            await updateDoc(docRef, {
                seen: true
            });
        } catch (error) {
            console.error('Error marking message as seen:', error);
        }
    },

    getGroupMembers: async (groupType, relatedId) => {
        try {
            let q;
            if (groupType === 'faculty') {
                q = query(collection(db, 'users'));
            } else if (groupType === 'department') {
                q = query(collection(db, 'users'), where('departmentId', '==', relatedId));
            } else if (groupType === 'course') {
                q = query(collection(db, 'users'), where('savedCourses', 'array-contains', relatedId));
            } else {
                return [];
            }

            const snapshot = await getDocs(q);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting group members:', error);
            return [];
        }
    },

    sendPushNotification: async (expoPushTokens, title, body, data = {}) => {
        if (!expoPushTokens || expoPushTokens.length === 0) return;

        const allTokens = Array.isArray(expoPushTokens) ? expoPushTokens : [expoPushTokens];
        const validTokens = allTokens.filter(token =>
            typeof token === 'string' &&
            (token.startsWith('ExponentPushToken') || token.startsWith('ExpoPushToken'))
        );

        if (validTokens.length === 0) return;

        const messages = validTokens.map(token => ({
            to: token,
            sound: 'default',
            title: title,
            body: body,
            data: data
        }));

        try {
            await fetch('https://exp.host/--/api/v2/push/send', {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Accept-encoding': 'gzip, deflate',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(messages),
            });
        } catch (error) {
            console.error('Error sending Expo push notification:', error);
        }
    }
};

// Global Broadcast Service
export const broadcastNotification = async ({ title, body, forRole, departmentId, data = {} }) => {
    try {
        let usersQuery = collection(db, 'users');
        const constraints = [];
        if (forRole) constraints.push(where('role', '==', forRole));
        if (departmentId) constraints.push(where('departmentId', '==', departmentId));

        const q = constraints.length > 0 ? query(usersQuery, ...constraints) : usersQuery;
        const usersSnap = await getDocs(q);
        
        const pushTokens = [];
        const batch = writeBatch(db);
        let count = 0;

        usersSnap.forEach(userDoc => {
            const uData = userDoc.data();
            if (uData.pushToken) pushTokens.push(uData.pushToken);
            if (uData.expoPushToken) pushTokens.push(uData.expoPushToken);
            
            const notifRef = doc(collection(db, 'notifications'));
            batch.set(notifRef, {
                recipientId: userDoc.id,
                title,
                body,
                ...data,
                read: false,
                createdAt: serverTimestamp()
            });
            count++;
        });

        if (count > 0) await batch.commit();
        
        if (pushTokens.length > 0) {
            await chatService.sendPushNotification([...new Set(pushTokens)], title, body, data);
        }
        return true;
    } catch (error) {
        console.error('Broadcast failed:', error);
        return false;
    }
};
