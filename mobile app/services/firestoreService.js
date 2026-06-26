import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';

// Collection names
const BOOKINGS_COLLECTION = 'bookings';
const HALLS_COLLECTION = 'halls';
const ISSUE_REPORTS_COLLECTION = 'issue_reports';
const DEPARTMENTS_COLLECTION = 'departments';
const COURSES_COLLECTION = 'courses';
const TIMETABLE_COLLECTION = 'hall_timetable';
const HOLIDAYS_COLLECTION = 'holidays';

// Optimized memory caching system
const cacheMap = {
  halls: { data: null, timestamp: 0 },
  courses: { data: null, timestamp: 0 },
  timetable: { data: null, timestamp: 0 },
  slider: {}, // JSON.stringify(options) -> { data, timestamp }
  holidays: {} // year -> { data, timestamp }
};
const CACHE_TTL = 60000; // 60 seconds
const isCacheValid = (cacheObj) => cacheObj && cacheObj.data && (Date.now() - cacheObj.timestamp) < CACHE_TTL;

// stand-alone time parser helper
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

// background cleanup of completed reschedule bookings (updating status in Firestore)
const cleanupCompletedReschedules = async (bookings) => {
  try {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    const localTime = new Date(now.getTime() - offset * 60 * 1000);
    const todayStr = localTime.toISOString().split('T')[0];
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const currentUser = auth?.currentUser;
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
              await updateDoc(doc(db, BOOKINGS_COLLECTION, b.id), {
                status: 'completed',
                updatedAt: serverTimestamp()
              });

              // Remove completed reschedule's original cancelled date from timetable entries
              if (b.originalDate) {
                // 1. Clean up hall_timetable entry
                try {
                  const timetableRef = collection(db, TIMETABLE_COLLECTION);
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
                        await updateDoc(doc(db, TIMETABLE_COLLECTION, docSnap.id), {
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
                  const bookingsRef = collection(db, BOOKINGS_COLLECTION);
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
                      await updateDoc(doc(db, BOOKINGS_COLLECTION, docSnap.id), {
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
              await updateDoc(doc(db, BOOKINGS_COLLECTION, b.id), {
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

// client-side filter out completed reschedule bookings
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

// Booking Service
export const bookingService = {
  // Get all bookings
  getAllBookings: async (departmentId = null) => {
    try {
      let q = collection(db, BOOKINGS_COLLECTION);
      if (departmentId) {
        q = query(q, where('departmentId', '==', departmentId));
      }
      
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      cleanupCompletedReschedules(bookings);
      return filterCompletedReschedules(bookings);
    } catch (error) {
      console.error('Error getting bookings:', error);
      throw error;
    }
  },

  // Get future bookings (Optimized range-bounded query)
  getFutureBookings: async (startDate, departmentId = null) => {
    try {
      let q = query(collection(db, BOOKINGS_COLLECTION), where('date', '>=', startDate));
      if (departmentId) {
        q = query(q, where('departmentId', '==', departmentId));
      }
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      cleanupCompletedReschedules(bookings);
      return filterCompletedReschedules(bookings);
    } catch (error) {
      console.error('Error getting future bookings:', error);
      throw error;
    }
  },

  // Get bookings for a specific date range
  getBookingsByDateRange: async (startDate, endDate) => {
    try {
      const q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('date', '>=', startDate),
        where('date', '<=', endDate),
        orderBy('date')
      );
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      cleanupCompletedReschedules(bookings);
      return filterCompletedReschedules(bookings);
    } catch (error) {
      console.error('Error getting bookings by date range:', error);
      throw error;
    }
  },

  // Get bookings for a specific day
  getBookingsByDay: async (day, date) => {
    try {
      const q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('day', '==', day),
        where('date', '==', date)
      );
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      return bookings;
    } catch (error) {
      console.error('Error getting bookings by day:', error);
      throw error;
    }
  },

  // Get bookings by hall ID
  getBookingsByHall: async (hallId) => {
    try {
      // Avoid composite-index requirement by not ordering on the server.
      // We'll fetch by hallId and sort by createdAt client-side.
      const q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('hallId', '==', hallId)
      );
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((docSnap) => {
        bookings.push({ ...docSnap.data(), id: docSnap.id });
      });

      // Sort by createdAt descending. Support Firestore Timestamp and JS Date/string/number.
      bookings.sort((a, b) => {
        const getTime = (item) => {
          const v = item.createdAt;
          if (!v) return 0;
          if (typeof v === 'object' && typeof v.toDate === 'function') {
            return v.toDate().getTime();
          }
          if (v instanceof Date) return v.getTime();
          const parsed = Date.parse(v);
          if (!isNaN(parsed)) return parsed;
          if (typeof v === 'number') return v;
          return 0;
        };
        return getTime(b) - getTime(a);
      });

      return bookings;
    } catch (error) {
      console.error('Error getting bookings by hall:', error);
      throw error;
    }
  },

  // Get bookings for multiple courses (Optimized for Rescheduling)
  getBookingsByCourses: async (courseIds, startDate = null) => {
    try {
      if (!courseIds || courseIds.length === 0) return [];
      
      // Firestore 'in' operator limit is 30
      const chunks = [];
      for (let i = 0; i < courseIds.length; i += 30) {
        chunks.push(courseIds.slice(i, i + 30));
      }

      let results = [];
      const promises = chunks.map(chunk => {
        let q = query(collection(db, BOOKINGS_COLLECTION), where('courseId', 'in', chunk));
        if (startDate) {
          q = query(q, where('date', '>=', startDate));
        }
        return getDocs(q);
      });

      const snapshots = await Promise.all(promises);
      snapshots.forEach(snapshot => {
        snapshot.forEach(doc => results.push({ ...doc.data(), id: doc.id }));
      });

      return results;
    } catch (error) {
      console.error('Error fetching bookings by courses:', error);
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
          collection(db, BOOKINGS_COLLECTION),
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

      cleanupCompletedReschedules(results);
      return filterCompletedReschedules(results);
    } catch (error) {
      console.error('Error getting future bookings for courses:', error);
      throw error;
    }
  },

  // Get bookings for specific courses within a date range (Optimized for TimetableScreen)
  getBookingsByDateRangeForCourses: async (courseIds, startDate, endDate) => {
    try {
      if (!courseIds || courseIds.length === 0) return [];

      const chunks = [];
      for (let i = 0; i < courseIds.length; i += 30) {
        chunks.push(courseIds.slice(i, i + 30));
      }

      let results = [];
      const promises = chunks.map(chunk => {
        const q = query(
          collection(db, BOOKINGS_COLLECTION),
          where('courseId', 'in', chunk),
          where('date', '>=', startDate),
          where('date', '<=', endDate)
        );
        return getDocs(q);
      });

      const snapshots = await Promise.all(promises);
      snapshots.forEach(snapshot => {
        snapshot.forEach(d => results.push({ ...d.data(), id: d.id }));
      });

      cleanupCompletedReschedules(results);
      return filterCompletedReschedules(results);
    } catch (error) {
      console.error('Error getting bookings by date range for courses:', error);
      return [];
    }
  },

  // Get all cancelled reschedule bookings (Optimized)
  getCancelledRescheduleBookings: async () => {
    try {
      const q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('type', 'in', ['reschedule', 'extra', 'special']),
        where('status', '==', 'cancelled')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    } catch (error) {
      console.error('Error fetching cancelled reschedules:', error);
      return [];
    }
  },

  // Get only reschedule/extra bookings (Optimized for Rescheduling Screen)
  getRescheduleBookings: async (departmentId = null, startDate = null) => {
    try {
      let q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('type', 'in', ['reschedule', 'extra', 'special'])
      );
      
      if (departmentId) {
        q = query(q, where('departmentId', '==', departmentId));
      }

      if (startDate) {
        q = query(q, where('date', '>=', startDate));
      }
      
      const querySnapshot = await getDocs(q);
      const bookings = querySnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      cleanupCompletedReschedules(bookings);
      return bookings;
    } catch (error) {
      console.error('Error getting reschedule bookings:', error);
      return [];
    }
  },

  // Get bookings by user ID
  getBookingsByUser: async (userId) => {
    try {
      const q = query(
        collection(db, BOOKINGS_COLLECTION),
        where('userId', '==', userId),
        orderBy('createdAt', 'desc')
      );
      const querySnapshot = await getDocs(q);
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      return bookings;
    } catch (error) {
      console.error('Error getting bookings by user:', error);
      throw error;
    }
  },

  // Create a new booking
  createBooking: async (bookingData) => {
    try {
      console.log('Creating booking with data:', bookingData);

      // Ensure collections exist by creating initial documents if needed
      await ensureCollectionsExist();

      // Add timestamp manually if serverTimestamp fails
      const timestamp = new Date();
      const bookingWithTimestamp = {
        ...bookingData,
        createdAt: timestamp,
        updatedAt: timestamp,
        status: bookingData.status || 'pending' // pending, approved, rejected
      };

      console.log('Booking data with timestamp:', bookingWithTimestamp);

      const docRef = await addDoc(collection(db, BOOKINGS_COLLECTION), bookingWithTimestamp);
      console.log('Booking created successfully with ID:', docRef.id);

      // Update collection metadata
      await updateCollectionMetadata(BOOKINGS_COLLECTION);

      // Send notification to admins ONLY if it's a pending request
      if (bookingWithTimestamp.status === 'pending') {
        try {
          let hallImage = null;
          if (bookingData.hallId) {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, bookingData.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          }

          const title = 'New booking request';
          const body = `${bookingData.userEmail || 'A user'} requested ${bookingData.hallName || 'a hall'} on ${bookingData.date}`;
          await createNotification({
            recipientId: null,
            forRole: 'admin',
            title,
            body,
            bookingId: docRef.id,
            createdBy: bookingData.userId,
            image: hallImage
          });
        } catch (notifyErr) {
          console.warn('Failed to create admin notification for booking:', notifyErr);
        }
      }

      return docRef.id;
    } catch (error) {
      console.error('Error creating booking:', error);
      console.error('Error details:', error.message);
      console.error('Error code:', error.code);
      throw new Error(`Failed to create booking: ${error.message}`);
    }
  },

  // Update a booking
  updateBooking: async (bookingId, updateData) => {
    try {
      const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
      // read current booking to compare status change
      const bookingSnap = await getDoc(bookingRef);
      const prev = bookingSnap && bookingSnap.exists() ? bookingSnap.data() : null;

      await updateDoc(bookingRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });

      // If status changed, notify the user
      try {
        const oldStatus = prev ? (prev.status || '') : '';
        const newStatus = updateData.status || oldStatus;
        if (updateData.status && oldStatus !== newStatus) {
          let hallImage = null;
          if (prev && prev.hallId) {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, prev.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          }

          // 1. Notify the booking owner (User/Lecturer)
          const title = newStatus.toLowerCase() === 'approved' ? 'Booking approved' : (newStatus.toLowerCase() === 'cancelled' || newStatus.toLowerCase() === 'rejected' ? 'Booking cancelled' : `Booking ${newStatus}`);
          const body = `Your booking for ${prev && prev.hallName ? prev.hallName : 'the hall'} on ${prev && prev.date ? prev.date : ''} is now ${newStatus}.`;

          if (prev && prev.userId) {
            await createNotification({
              recipientId: prev.userId,
              forRole: null,
              title,
              body,
              bookingId,
              createdBy: updateData.updatedBy || null,
              image: hallImage
            });
          }

          // Also notify responsible person(s) if approved!
          if (newStatus.toLowerCase() === 'approved' && prev && prev.responsiblePersons && Array.isArray(prev.responsiblePersons)) {
            for (const person of prev.responsiblePersons) {
              if (person.uid) {
                try {
                  await createNotification({
                    recipientId: person.uid,
                    forRole: null,
                    title: 'Responsible Person Assignment 🏛️',
                    body: `You are assigned as the responsible person for the event: "${prev.purpose || 'Hall Event'}" at ${prev.hallName || 'the hall'} on ${prev.date || ''} from ${prev.timeSlot || ''}.`,
                    bookingId,
                    type: 'booking_assigned',
                    createdBy: updateData.updatedBy || null,
                    image: hallImage
                  });
                } catch (e) {
                  console.warn('Failed to notify responsible person:', person.uid, e);
                }
              }
            }
          }

          // 2. If approved and it has a courseId, also notify users (students/lecturers)
          if (newStatus.toLowerCase() === 'approved' && prev && prev.courseId) {
            const courseTitle = `Confirmed: ${prev.courseCode || prev.courseName}`;
            const courseBody = `The session for ${prev.courseName} on ${prev.date} in ${prev.hallName} is confirmed.`;
            await notifyUsersByCourse(prev.courseId, courseTitle, courseBody, { bookingId, screen: 'Timetable' }, hallImage);
          }

          // 3. Hall Availability Alert: If a booking is cancelled, notify people who were previously rejected for this slot
          if (newStatus.toLowerCase() === 'cancelled' && prev && prev.date && prev.timeSlot) {
            try {
              const rejectedSnap = await getDocs(query(
                collection(db, BOOKINGS_COLLECTION),
                where('date', '==', prev.date),
                where('timeSlot', '==', prev.timeSlot),
                where('hallId', '==', prev.hallId),
                where('status', '==', 'rejected')
              ));

              for (const docSnap of rejectedSnap.docs) {
                const r = docSnap.data();
                if (r.userId && r.userId !== prev.userId) { // Don't notify the person who just cancelled
                  await createNotification({
                    recipientId: r.userId,
                    title: 'Hall Now Available! ✨',
                    body: `The ${prev.hallName || 'hall'} is now available on ${prev.date} at ${prev.timeSlot}. You can try booking it again!`,
                    type: 'availability',
                    hallId: prev.hallId,
                    date: prev.date
                  });
                }
              }
            } catch (e) {
              console.warn('Failed to broadcast availability alert:', e);
            }
          }
        }
      } catch (notifyErr) {
        console.warn('Failed to notify about booking status change:', notifyErr);
      }
    } catch (error) {
      console.error('Error updating booking:', error);
      throw error;
    }
  },

  // Delete a booking
  deleteBooking: async (bookingId) => {
    try {
      await deleteDoc(doc(db, BOOKINGS_COLLECTION, bookingId));
    } catch (error) {
      console.error('Error deleting booking:', error);
      throw error;
    }
  },

  // Get a specific booking
  getBooking: async (bookingId) => {
    try {
      const docRef = doc(db, BOOKINGS_COLLECTION, bookingId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { ...docSnap.data(), id: docSnap.id };
      } else {
        return null;
      }
    } catch (error) {
      console.error('Error getting booking:', error);
      throw error;
    }
  },

  // Listen to real-time updates for bookings
  subscribeToBookings: (callback) => {
    const q = query(collection(db, BOOKINGS_COLLECTION), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (querySnapshot) => {
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      callback(bookings);
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('subscribeToBookings error:', err);
      }
    });
  },

  // Listen to real-time updates for specific day bookings
  subscribeToDayBookings: (day, date, callback) => {
    const q = query(
      collection(db, BOOKINGS_COLLECTION),
      where('day', '==', day),
      where('date', '==', date)
    );
    return onSnapshot(q, (querySnapshot) => {
      const bookings = [];
      querySnapshot.forEach((doc) => {
        bookings.push({ ...doc.data(), id: doc.id });
      });
      callback(bookings);
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('subscribeToDayBookings error:', err);
      }
    });
  }
  ,
  // Subscribe to bookings by user (real-time)
  subscribeToBookingsByUser: (userId, callback) => {
    try {
      const q = query(collection(db, BOOKINGS_COLLECTION), where('userId', '==', userId), orderBy('createdAt', 'desc'));
      return onSnapshot(q, (querySnapshot) => {
        const bookings = [];
        querySnapshot.forEach((doc) => {
          bookings.push({ ...doc.data(), id: doc.id });
        });
        callback(bookings);
      }, (err) => {
        if (err.code !== 'permission-denied') {
          console.error('subscribeToBookingsByUser error', err);
        }
      });
    } catch (error) {
      console.error('subscribeToBookingsByUser setup error', error);
      return () => { };
    }
  }
};

// Hall Service
export const hallService = {
  // Get all halls
  getAllHalls: async () => {
    try {
      if (isCacheValid(cacheMap.halls)) {
        return cacheMap.halls.data;
      }
      const querySnapshot = await getDocs(collection(db, HALLS_COLLECTION));
      const halls = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        if (data.name && doc.id !== '_metadata') {
          halls.push({ ...data, id: doc.id });
        }
      });
      cacheMap.halls = { data: halls, timestamp: Date.now() };
      return halls;
    } catch (error) {
      console.error('Error getting halls:', error);
      throw error;
    }
  },

  // Get a specific hall
  getHall: async (hallId) => {
    try {
      const docRef = doc(db, HALLS_COLLECTION, hallId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { ...docSnap.data(), id: docSnap.id };
      } else {
        return null;
      }
    } catch (error) {
      console.error('Error getting hall:', error);
      throw error;
    }
  },

  // Create a new hall
  createHall: async (hallData) => {
    try {
      const docRef = await addDoc(collection(db, HALLS_COLLECTION), {
        ...hallData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      cacheMap.halls.data = null; // Invalidate cache
      return docRef.id;
    } catch (error) {
      console.error('Error creating hall:', error);
      throw error;
    }
  },

  // Update a hall
  updateHall: async (hallId, updateData) => {
    try {
      const hallRef = doc(db, HALLS_COLLECTION, hallId);
      const hallSnap = await getDoc(hallRef);
      const oldData = hallSnap.exists() ? hallSnap.data() : {};

      await updateDoc(hallRef, {
        ...updateData,
        updatedAt: serverTimestamp()
      });
      cacheMap.halls.data = null; // Invalidate cache

      // Maintenance Broadcast: If hall is marked inactive, notify those with approved bookings
      if (updateData.isActive === false && oldData.isActive !== false) {
        try {
          const bookingsSnap = await getDocs(query(
            collection(db, BOOKINGS_COLLECTION),
            where('hallId', '==', hallId),
            where('status', '==', 'approved')
          ));
          
          const uniqueUsers = new Set();
          bookingsSnap.forEach(d => {
            const b = d.data();
            if (b.userId) uniqueUsers.add(b.userId);
          });

          for (const uId of uniqueUsers) {
            await createNotification({
              recipientId: uId,
              title: 'Hall Under Maintenance 🛠️',
              body: `The ${oldData.name || 'hall'} has been put under maintenance. Your upcoming bookings may be affected.`,
              type: 'maintenance'
            });
          }
        } catch (e) {
          console.warn('Failed to broadcast maintenance alert:', e);
        }
      }
    } catch (error) {
      console.error('Error updating hall:', error);
      throw error;
    }
  },

  // Delete a hall
  deleteHall: async (hallId) => {
    try {
      await deleteDoc(doc(db, HALLS_COLLECTION, hallId));
      cacheMap.halls.data = null; // Invalidate cache
    } catch (error) {
      console.error('Error deleting hall:', error);
      throw error;
    }
  }
};

// Utility function to format date for Firestore
export const formatDateForFirestore = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Utility function to get day name from date
export const getDayName = (date) => {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[date.getDay()];
};

// Utility function to check if a time slot is available
export const isTimeSlotAvailable = (bookings, day, timeSlot, date) => {
  const dayBookings = bookings.filter(booking =>
    booking.day === day &&
    booking.date === formatDateForFirestore(date) &&
    booking.timeSlot === timeSlot &&
    booking.status === 'approved'
  );
  return dayBookings.length === 0;
};

// Ensure collections exist by creating metadata documents
const ensureCollectionsExist = async () => {
  try {
    console.log('Ensuring collections exist...');

    // Create bookings collection metadata if it doesn't exist
    const bookingsMetadataRef = doc(db, BOOKINGS_COLLECTION, '_metadata');
    const bookingsMetadata = await getDoc(bookingsMetadataRef);

    if (!bookingsMetadata.exists()) {
      try {
        await setDoc(bookingsMetadataRef, {
          collectionName: 'bookings',
          createdAt: new Date(),
          totalDocuments: 0,
          lastUpdated: new Date()
        });
        console.log('Bookings collection metadata created');
      } catch (e) {
        if (e && e.code === 'permission-denied') {
          console.warn('Insufficient permissions to create bookings metadata (client may not have write access)');
        } else {
          console.warn('Could not create bookings metadata:', e);
        }
      }
    }

    // Create halls collection metadata if it doesn't exist
    const hallsMetadataRef = doc(db, HALLS_COLLECTION, '_metadata');
    const hallsMetadata = await getDoc(hallsMetadataRef);

    if (!hallsMetadata.exists()) {
      try {
        await setDoc(hallsMetadataRef, {
          collectionName: 'halls',
          createdAt: new Date(),
          totalDocuments: 0,
          lastUpdated: new Date()
        });
        console.log('Halls collection metadata created');
        try {
          await initializeDefaultHalls();
        } catch (initErr) {
          if (initErr && initErr.code === 'permission-denied') {
            console.warn('Insufficient permissions to initialize default halls (skipped)');
          } else {
            console.warn('Failed to initialize default halls:', initErr);
          }
        }
      } catch (e) {
        if (e && e.code === 'permission-denied') {
          console.warn('Insufficient permissions to create halls metadata (client may not have write access)');
        } else {
          console.warn('Could not create halls metadata:', e);
        }
      }
    }

    console.log('Collections ensured successfully');
  } catch (error) {
    if (error && error.code === 'permission-denied') {
      console.warn('ensureCollectionsExist skipped due to insufficient permissions');
    } else {
      console.warn('Error ensuring collections exist:', error);
    }
    // Don't throw error, just log it
  }
};

// Initialize default halls
const initializeDefaultHalls = async () => {
  // Default hall initialization disabled.
  // Previously this function created a set of example halls automatically.
  // To avoid seeding demo data in production or shared environments, initialization
  // is now a no-op. If you need to add default halls, populate them manually
  // or re-enable this function with controlled data.
  try {
    console.log('initializeDefaultHalls: disabled (no sample halls will be created)');
  } catch (error) {
    console.warn('initializeDefaultHalls encountered an error:', error);
  }
};

// Update collection metadata
const updateCollectionMetadata = async (collectionName) => {
  try {
    const metadataRef = doc(db, collectionName, '_metadata');
    const metadata = await getDoc(metadataRef);

    if (metadata.exists()) {
      await updateDoc(metadataRef, {
        totalDocuments: metadata.data().totalDocuments + 1,
        lastUpdated: new Date()
      });
      console.log(`Updated metadata for ${collectionName}`);
    }
  } catch (error) {
    console.error(`Error updating metadata for ${collectionName}:`, error);
  }
};

// Test Firebase connection with timeout
export const testFirebaseConnection = async () => {
  try {
    console.log('Testing Firebase connection...');

    // Use a simple timeout to avoid hanging
    const testPromise = addDoc(collection(db, 'test'), {
      message: 'Connection test',
      timestamp: new Date()
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Connection test timeout')), 5000)
    );

    const testDoc = await Promise.race([testPromise, timeoutPromise]);
    console.log('Firebase connection successful! Test doc ID:', testDoc.id);

    // Clean up test document
    try {
      await deleteDoc(testDoc);
      console.log('Test document cleaned up');
    } catch (cleanupError) {
      console.warn('Could not clean up test document:', cleanupError);
    }

    return true;
  } catch (error) {
    console.error('Firebase connection test failed:', error);
    return false;
  }
};

// -------- Role Invites --------
const INVITES_COLLECTION = 'role_invites';

// Create a role invite document and return token + id
export const createRoleInvite = async ({ roleId, roleName, permission, createdBy, expiresAt = null }) => {
  try {
    // Generate a reasonably unguessable token and use it as the document ID to prevent enumeration
    const token = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
    const inviteRef = doc(db, INVITES_COLLECTION, token);
    const payload = {
      token,
      roleId: roleId || null,
      roleName: roleName || null,
      permission: permission || null,
      createdBy: createdBy || null,
      used: false,
      usedBy: null,
      createdAt: serverTimestamp(),
      expiresAt: expiresAt || null,
    };
    await setDoc(inviteRef, payload);
    return { id: token, token };
  } catch (error) {
    console.error('createRoleInvite error', error);
    throw error;
  }
};

// Get invite by token (only unused and not expired)
export const getInviteByToken = async (token) => {
  try {
    const inviteRef = doc(db, INVITES_COLLECTION, token);
    const snap = await getDoc(inviteRef);
    if (!snap.exists()) return null;
    const data = snap.data();
    const found = { id: snap.id, ...data };
    if (found.used) return { ...found, valid: false, reason: 'used' };
    if (found.expiresAt && found.expiresAt.toDate && found.expiresAt.toDate() < new Date()) return { ...found, valid: false, reason: 'expired' };
    return { ...found, valid: true };
  } catch (error) {
    console.error('getInviteByToken error', error);
    throw error;
  }
};

// Mark invite as used
export const consumeInvite = async ({ inviteId, token, usedBy }) => {
  try {
    const id = inviteId || token;
    if (!id) throw new Error('No invite id or token provided');
    const inviteRef = doc(db, INVITES_COLLECTION, id);
    const snap = await getDoc(inviteRef);
    if (!snap.exists()) throw new Error('Invite not found');
    await updateDoc(inviteRef, { used: true, usedBy: usedBy || null, usedAt: serverTimestamp() });
    return true;
  } catch (error) {
    console.error('consumeInvite error', error);
    throw error;
  }
};

// -------- Slider Images (homepage carousel) --------
const SLIDER_COLLECTION = 'slider_images';

// Notifications
const NOTIFICATIONS_COLLECTION = 'notifications';

// Get slider images.
// dashboard: status == 'approved'
// user: createdBy == userId
// admin: all
export const getSliderImages = async (options = {}) => {
  try {
    const cacheKey = JSON.stringify(options);
    if (isCacheValid(cacheMap.slider[cacheKey])) {
      return cacheMap.slider[cacheKey].data;
    }
    const { status, createdBy, isAdmin } = options;
    const q = collection(db, SLIDER_COLLECTION);
    const snap = await getDocs(q);
    let images = [];
    snap.forEach((d) => images.push({ ...d.data(), id: d.id }));

    // Apply filters client-side to handle legacy data (missing status)
    if (!isAdmin) {
      if (status) {
        images = images.filter(img => img.status === status);
      } else if (createdBy) {
        images = images.filter(img => img.createdBy === createdBy);
      } else {
        // Default for public dashboard: approved OR legacy (no status)
        images = images.filter(img => img.status === 'approved' || !img.status);
      }
    } else {
      // Admin sees everything, but we can filter by status if requested
      if (status) {
        images = images.filter(img => img.status === status);
      }
    }

    // Client-side sorting
    images.sort((a, b) => {
      // Order first, then createdAt desc
      if (a.order !== b.order) return (a.order || 0) - (b.order || 0);
      const timeA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
      const timeB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
      return timeB - timeA;
    });

    cacheMap.slider[cacheKey] = { data: images, timestamp: Date.now() };
    return images;
  } catch (error) {
    console.error('getSliderImages error', error);
    throw error;
  }
};

export const createSliderImage = async (slideData) => {
  try {
    const payload = {
      title: slideData.title || '',
      subtitle: slideData.subtitle || '',
      description: slideData.description || '',
      eventDate: slideData.eventDate || '',
      location: slideData.location || '',
      linkType: slideData.linkType || 'none',
      targetUrl: slideData.targetUrl || '',
      imageUrl: slideData.imageUrl || null,
      order: typeof slideData.order === 'number' ? slideData.order : 0,
      createdBy: slideData.createdBy || null,
      creatorName: slideData.creatorName || null,
      status: slideData.status || 'pending', // pending, approved, rejected
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, SLIDER_COLLECTION), payload);
    cacheMap.slider = {}; // Invalidate cache

    // Notify admins if pending
    if (payload.status === 'pending') {
      try {
        await createNotification({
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

    return { id: docRef.id, ...payload };
  } catch (error) {
    console.error('createSliderImage error', error);
    throw error;
  }
};

export const updateSliderImage = async (id, updateData) => {
  try {
    // If status is being updated, we need to notify the creator
    if (updateData.status) {
      const slideSnap = await getDoc(doc(db, SLIDER_COLLECTION, id));
      if (slideSnap.exists()) {
        const slideData = slideSnap.data();
        const creatorId = slideData.createdBy;
        
        if (creatorId) {
          const statusIcon = updateData.status === 'approved' ? '✅' : '❌';
          try {
            await createNotification({
              userId: creatorId,
              title: `Slider ${updateData.status.toUpperCase()}`,
              body: `${statusIcon} Your slide "${slideData.title}" has been ${updateData.status} by the administrator.`,
              image: slideData.imageUrl,
              type: 'slider_status'
            });
          } catch (err) {
            console.warn('Failed to notify creator of slider status change', err);
          }
        }
      }
    }

    const ref = doc(db, SLIDER_COLLECTION, id);
    await updateDoc(ref, { ...updateData, updatedAt: serverTimestamp() });
    cacheMap.slider = {}; // Invalidate cache
    return true;
  } catch (error) {
    console.error('updateSliderImage error', error);
    throw error;
  }
};

export const deleteSliderImage = async (id) => {
  try {
    await deleteDoc(doc(db, SLIDER_COLLECTION, id));
    cacheMap.slider = {}; // Invalidate cache
    return true;
  } catch (error) {
    console.error('deleteSliderImage error', error);
    throw error;
  }
};

export const getSliderImage = async (id) => {
  try {
    const d = await getDoc(doc(db, SLIDER_COLLECTION, id));
    if (d.exists()) return { ...d.data(), id: d.id };
    return null;
  } catch (error) {
    console.error('getSliderImage error', error);
    throw error;
  }
};

// Private Helper to get all push tokens for a user or role
const getPushTokens = async (recipientId = null, forRole = null, createdById = null) => {
  let tokens = [];
  try {
    if (recipientId) {
      if (recipientId === createdById) return [];
      const userDoc = await getDoc(doc(db, 'users', recipientId));
      if (userDoc.exists()) {
        const data = userDoc.data();
        if (data.expoPushToken) tokens.push(data.expoPushToken);
        if (data.fcmToken) tokens.push(data.fcmToken);
      }
    } else if (forRole) {
      const q = query(collection(db, 'users'), where('role', '==', forRole));
      const snap = await getDocs(q);
      snap.forEach(d => {
        if (d.id === createdById) return;
        const data = d.data();
        if (data.expoPushToken) tokens.push(data.expoPushToken);
        if (data.fcmToken) tokens.push(data.fcmToken);
      });

      if (forRole === 'admin') {
        const boardQ = query(collection(db, 'users'), where('role', '==', 'board'));
        const boardSnap = await getDocs(boardQ);
        boardSnap.forEach(d => {
          if (d.id === createdById) return;
          const data = d.data();
          if (data.expoPushToken) tokens.push(data.expoPushToken);
          if (data.fcmToken) tokens.push(data.fcmToken);
        });
      }
    }
  } catch (err) {
    console.warn('Error fetching tokens for notification:', err);
  }
  return [...new Set(tokens)]; // Return unique tokens
};

// Notifications helpers
export const createNotification = async ({ recipientId = null, forRole = null, title = '', body = '', bookingId = null, createdBy = null, image = null }) => {
  try {
    const payload = {
      recipientId: recipientId || null,
      forRole: forRole || null,
      title: title || '',
      body: body || '',
      bookingId: bookingId || null,
      createdBy: createdBy || null,
      image: image || null,
      read: false,
      createdAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, NOTIFICATIONS_COLLECTION), payload);

    // Trigger Push Notification
    try {
      const tokens = await getPushTokens(recipientId, forRole, createdBy);
      if (tokens.length > 0) {
        const { notificationService } = require('./notificationService');
        let badgeCount = null;
        if (recipientId) {
          try {
            const unreadSnap = await getDocs(query(
              collection(db, NOTIFICATIONS_COLLECTION),
              where('recipientId', '==', recipientId),
              where('read', '==', false)
            ));
            badgeCount = unreadSnap.size;
          } catch (err) {
            console.warn('Failed to calculate unread badge count for push', err);
          }
        }
        await notificationService.sendPushNotification(tokens, title, body, { bookingId }, image, badgeCount);
      }
    } catch (pushErr) {
      console.warn('Failed to send push notification during createNotification:', pushErr);
    }

    return { id: docRef.id, ...payload };
  } catch (error) {
    console.error('createNotification error', error);
    throw error;
  }
};


// Helper to notify all users (Students & Lecturers) based on courseId (supports array of IDs)
export const notifyUsersByCourse = async (courseIdOrIds, title, body, data = {}, imageUrl = null) => {
  if (!courseIdOrIds || (Array.isArray(courseIdOrIds) && courseIdOrIds.length === 0)) return;
  try {
    const ids = Array.isArray(courseIdOrIds) ? courseIdOrIds : [courseIdOrIds];
    
    // Firestore limit for array-contains-any is 10 items. Usually enough for combined lectures.
    // If more, we'd need to chunk the requests.
    const q = query(
      collection(db, 'users'), 
      where('savedCourses', 'array-contains-any', ids.slice(0, 10))
    );
    
    const snap = await getDocs(q);
    const pushTokens = [];
    const batch = writeBatch(db);

    snap.forEach(userDoc => {
      const userData = userDoc.data();
      if (userData.pushToken) pushTokens.push(userData.pushToken);
      if (userData.expoPushToken) pushTokens.push(userData.expoPushToken);
      if (userData.fcmToken) pushTokens.push(userData.fcmToken);

      const notifRef = doc(collection(db, NOTIFICATIONS_COLLECTION));
      batch.set(notifRef, {
        recipientId: userDoc.id,
        title,
        body,
        image: imageUrl,
        ...data,
        read: false,
        createdAt: serverTimestamp()
      });
    });

    if (snap.size > 0) await batch.commit();
    if (pushTokens.length > 0) {
      const { notificationService } = require('./notificationService');
      await notificationService.sendPushNotification([...new Set(pushTokens)], title, body, data, imageUrl);
    }
    return true;
  } catch (error) {
    console.warn('notifyUsersByCourse error:', error);
    return false;
  }
};

export const notifyUsersOfReschedule = async ({ courseId, courseName, courseCode, date, timeSlot, hallName }) => {
  const title = `Rescheduled: ${courseCode || courseName}`;
  const body = `A new lecture has been scheduled for ${date} at ${timeSlot} in ${hallName}.`;

  let hallImage = null;
  try {
    const hallsSnap = await getDocs(query(collection(db, HALLS_COLLECTION), where('name', '==', hallName)));
    if (!hallsSnap.empty) {
      const hData = hallsSnap.docs[0].data();
      hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
    }
  } catch (e) { }

  return notifyUsersByCourse(courseId, title, body, { screen: 'Timetable', type: 'reschedule' }, hallImage);
};

export const getNotificationsForUser = async (userId) => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('recipientId', '==', userId), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const items = [];
    snap.forEach((d) => items.push({ ...d.data(), id: d.id }));
    return items;
  } catch (error) {
    console.error('getNotificationsForUser error', error);
    throw error;
  }
};

export const getNotificationsForRole = async (role) => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('forRole', '==', role), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const items = [];
    snap.forEach((d) => items.push({ ...d.data(), id: d.id }));
    return items;
  } catch (error) {
    console.error('getNotificationsForRole error', error);
    throw error;
  }
};

// Real-time subscriptions for notifications
export const subscribeToNotificationsForUser = (userId, callback) => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('recipientId', '==', userId), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ ...d.data(), id: d.id }));
      callback(items);
    }, (err) => {
      // If user is blocked, this will fail with permission-denied.
      // We don't want to spam logs during the logout transition.
      if (err.code !== 'permission-denied') {
        console.error('subscribeToNotificationsForUser error', err);
      }
    });
  } catch (error) {
    console.error('subscribeToNotificationsForUser setup error', error);
    return () => { };
  }
};

export const subscribeToNotificationsForRole = (role, callback) => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('forRole', '==', role), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ ...d.data(), id: d.id }));
      callback(items);
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('subscribeToNotificationsForRole error', err);
      }
    });
  } catch (error) {
    console.error('subscribeToNotificationsForRole setup error', error);
    return () => { };
  }
};


export const markNotificationRead = async (notificationId) => {
  try {
    const ref = doc(db, NOTIFICATIONS_COLLECTION, notificationId);
    await updateDoc(ref, { read: true, updatedAt: serverTimestamp() });
    return true;
  } catch (error) {
    console.error('markNotificationRead error', error);
    throw error;
  }
};

export const deleteNotification = async (notificationId) => {
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, notificationId));
  } catch (error) {
    console.error('Error deleting notification:', error);
    throw error;
  }
};

// Holiday Service
export const holidayService = {
  // Upload multiple holidays using batch (useful for CSV upload)
  uploadHolidays: async (holidays, year) => {
    try {
      const batch = writeBatch(db);

      // We index holidays by year to make fetching efficient
      holidays.forEach(holiday => {
        const holidayId = `${year}_${holiday.uid || Math.random().toString(36).substr(2, 9)}`;
        const holidayRef = doc(db, HOLIDAYS_COLLECTION, holidayId);
        batch.set(holidayRef, {
          ...holiday,
          year: parseInt(year),
          updatedAt: serverTimestamp()
        });
      });

      await batch.commit();
      cacheMap.holidays = {}; // Invalidate cache
    } catch (error) {
      console.error('Error uploading holidays:', error);
      throw error;
    }
  },

  // Get holidays for a specific year
  getHolidaysByYear: async (year) => {
    try {
      const yearKey = parseInt(year);
      if (isCacheValid(cacheMap.holidays[yearKey])) {
        return cacheMap.holidays[yearKey].data;
      }
      const q = query(
        collection(db, HOLIDAYS_COLLECTION),
        where('year', '==', yearKey)
      );
      const querySnapshot = await getDocs(q);
      const holidays = {};
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        // Return as a map keyed by date for easy calendar integration
        const isPoya = data.categories?.toLowerCase().includes('poya');
        const isFullMoon = data.summary?.toLowerCase().includes('full moon') || data.categories?.toLowerCase().includes('full-poya');

        holidays[data.date] = {
          name: data.summary,
          categories: data.categories || '',
          type: isFullMoon ? 'full-poya' : (isPoya ? 'poya' : 'holiday')
        };
      });
      cacheMap.holidays[yearKey] = { data: holidays, timestamp: Date.now() };
      return holidays;
    } catch (error) {
      console.error('Error getting holidays:', error);
      throw error;
    }
  }
};

// Role Service for managing Role Templates
const ROLES_COLLECTION = 'roles';

export const roleService = {
  // Get all role templates
  getAllRoles: async () => {
    try {
      const q = query(collection(db, ROLES_COLLECTION), orderBy('name'));
      const querySnapshot = await getDocs(q);
      const roles = [];
      querySnapshot.forEach((doc) => {
        roles.push({ ...doc.data(), id: doc.id });
      });
      return roles;
    } catch (error) {
      console.error('Error getting roles:', error);
      throw error;
    }
  },

  // Create a new role template
  createRole: async (roleData) => {
    try {
      const docRef = await addDoc(collection(db, ROLES_COLLECTION), {
        ...roleData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating role:', error);
      throw error;
    }
  },

  // Update a role template
  updateRole: async (roleId, roleData) => {
    try {
      const roleRef = doc(db, ROLES_COLLECTION, roleId);
      await updateDoc(roleRef, {
        ...roleData,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error('Error updating role:', error);
      throw error;
    }
  },

  // Delete a role template
  deleteRole: async (roleId) => {
    try {
      await deleteDoc(doc(db, ROLES_COLLECTION, roleId));
    } catch (error) {
      console.error('Error deleting role:', error);
      throw error;
    }
  }
};
// Timetable Service
export const timetableService = {
  // Get all timetable entries for a specific hall
  getTimetableForHall: async (hallId) => {
    try {
      const q = query(collection(db, 'hall_timetable'), where('hallId', '==', hallId));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    } catch (error) {
      console.error('Error fetching timetable:', error);
      return [];
    }
  },

  // Get timetable entries for multiple courses (Optimized)
  getTimetableByCourses: async (courseIds) => {
    try {
      if (!courseIds || courseIds.length === 0) return [];
      
      // 1. Fetch all entries (cached if within 60s CACHE_TTL)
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

  // Alias/Wrapper for LecturerDashboard Screen and consistency
  getTimetableForCourses: async (courseIds) => {
    return timetableService.getTimetableByCourses(courseIds);
  },

  // Get all timetable entries for all halls
  getAllTimetableEntries: async () => {
    try {
      if (isCacheValid(cacheMap.timetable)) {
        return cacheMap.timetable.data;
      }
      const querySnapshot = await getDocs(collection(db, 'hall_timetable'));
      const entries = querySnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      cacheMap.timetable = { data: entries, timestamp: Date.now() };
      return entries;
    } catch (error) {
      console.error('Error fetching all timetable entries:', error);
      throw error;
    }
  },

  // Get all timetable entries for a specific department (Optimized)
  getTimetableByDepartment: async (departmentId, departmentName) => {
    try {
      if (!departmentId) return [];
      const q = query(
        collection(db, 'hall_timetable'),
        where('departmentId', '==', departmentId)
      );
      const snapshot = await getDocs(q);
      let entries = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));

      // Fallback for legacy entries
      if (entries.length === 0 && departmentName) {
        const fallbackQ = query(
          collection(db, 'hall_timetable'),
          where('faculty', '==', departmentName)
        );
        const fallbackSnapshot = await getDocs(fallbackQ);
        entries = fallbackSnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      }
      return entries;
    } catch (error) {
      console.error('Error fetching timetable by department:', error);
      return [];
    }
  },

  // Check if a new timetable entry conflicts with EXISTING timetable entries
  checkTimetableConflict: async (hallId, dayOfWeek, newStart, newEnd) => {
    try {
      const q = query(
        collection(db, 'hall_timetable'),
        where('hallId', '==', hallId),
        where('dayOfWeek', '==', dayOfWeek)
      );
      const snapshot = await getDocs(q);
      const entries = snapshot.docs.map(d => d.data());

      for (const entry of entries) {
        if (newStart < entry.endTime && newEnd > entry.startTime) {
          return entry;
        }
      }
      return null;
    } catch (error) {
      console.error('Error checking timetable conflict:', error);
      return null;
    }
  },

  addTimetableEntry: async (entryData) => {
    try {
      const docRef = await addDoc(collection(db, TIMETABLE_COLLECTION), {
        ...entryData,
        createdAt: serverTimestamp(),
      });
      cacheMap.timetable.data = null; // Invalidate cache

      // Notify students who saved this course
      try {
        if (entryData.courseId) {
          let hallImage = null;
          if (entryData.hallId) {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, entryData.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          }

          const title = 'New Lecture Scheduled 🎓';
          const body = `${entryData.courseCode || 'A course'} has been scheduled on ${entryData.dayOfWeek} at ${entryData.startTime} in ${entryData.hallName}.`;

          await notifyUsersByCourse(entryData.courseId, title, body, { screen: 'Timetable', type: 'new_lecture' }, hallImage);
        }
      } catch (notifyErr) {
        console.warn('Failed to notify users of new lecture:', notifyErr.message);
      }

      return docRef.id;
    } catch (error) {
      console.error('Error adding timetable entry:', error);
      throw error;
    }
  },

  // Alias for backward compatibility or different naming preferences
  createTimetableEntry: async (entryData) => {
    return timetableService.addTimetableEntry(entryData);
  },

  deleteTimetableEntry: async (id) => {
    try {
      await deleteDoc(doc(db, TIMETABLE_COLLECTION, id));
      cacheMap.timetable.data = null; // Invalidate cache
      return true;
    } catch (error) {
      console.error('Error deleting timetable entry:', error);
      throw error;
    }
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
  },

  // Cancel a specific lecture instance
  cancelLecture: async (entryId, date, reason, courseId, isReschedule = false) => {
    try {
      const collectionName = isReschedule ? BOOKINGS_COLLECTION : TIMETABLE_COLLECTION;
      const entryRef = doc(db, collectionName, entryId);
      let entrySnap = await getDoc(entryRef);

      if (!entrySnap.exists()) {
        // Try fallback
        const otherColl = isReschedule ? TIMETABLE_COLLECTION : BOOKINGS_COLLECTION;
        const fallbackRef = doc(db, otherColl, entryId);
        const fallbackSnap = await getDoc(fallbackRef);
        if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
        return timetableService.cancelLecture(entryId, date, reason, courseId, !isReschedule);
      }

      const data = entrySnap.data();

      if (isReschedule) {
        // For reschedules (bookings), we use the existing cancelRescheduledLecture logic
        return timetableService.cancelRescheduledLecture(entryId, reason);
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

      // Notify users who have this course
      try {
        const title = 'Lecture Cancelled ⚠️';
        const body = `The lecture for ${data.courseCode || data.courseName} on ${date} has been cancelled. Reason: ${reason}`;

        const courseIdOrIds = data.courseIds || courseId || data.courseId;
        if (!courseIdOrIds || (Array.isArray(courseIdOrIds) && courseIdOrIds.length === 0)) {
          console.warn('courseId is missing, cannot notify subscribers specifically.');
          return true;
        }

        let hallImage = null;
        if (data.hallId) {
          try {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          } catch (e) { }
        }

        await notifyUsersByCourse(courseIdOrIds, title, body, {
          type: 'lecture_cancelled',
          lectureId: entryId,
          courseId: Array.isArray(courseIdOrIds) ? courseIdOrIds[0] : courseIdOrIds,
          date,
          reason,
          screen: 'Timetable'
        }, hallImage);
      } catch (notifyErr) {
        console.warn('Failed to notify about cancellation:', notifyErr);
      }

      return true;
    } catch (error) {
      console.error('Error cancelling lecture:', error);
      throw error;
    }
  },

  // Cancel a rescheduled lecture (which is actually a booking)
  cancelRescheduledLecture: async (bookingId, reason) => {
    try {
      const bookingRef = doc(db, BOOKINGS_COLLECTION, bookingId);
      const bookingSnap = await getDoc(bookingRef);
      if (!bookingSnap.exists()) throw new Error('Rescheduled lecture (booking) not found');

      const data = bookingSnap.data();

      // Update booking status to cancelled
      await updateDoc(bookingRef, {
        status: 'cancelled',
        cancellationReason: reason,
        updatedAt: serverTimestamp()
      });

      // Notify users who have this course
      try {
        const title = 'Rescheduled Lecture Cancelled ⚠️';
        const body = `The rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date} has been cancelled. Reason: ${reason}`;

        if (!data.courseId) return true;
        
        let hallImage = null;
        if (data.hallId) {
          try {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          } catch (e) { }
        }

        await notifyUsersByCourse(data.courseIds || data.courseId, title, body, {
          type: 'lecture_cancelled',
          bookingId: bookingId,
          courseId: data.courseId,
          date: data.date,
          reason: reason,
          screen: 'Timetable',
          status: 'cancelled'
        }, hallImage);
      } catch (notifyErr) {
        console.warn('Failed to notify users about rescheduled cancellation:', notifyErr);
      }

      return true;
    } catch (error) {
      console.error('Error cancelling rescheduled lecture:', error);
      throw error;
    }
  },

  // Mark a specific lecture instance as online
  setLectureOnline: async (entryId, date, zoomLink, courseId, isReschedule = false, keepHall = false) => {
    try {
      const collectionName = isReschedule ? BOOKINGS_COLLECTION : TIMETABLE_COLLECTION;
      const entryRef = doc(db, collectionName, entryId);
      let entrySnap = await getDoc(entryRef);

      if (!entrySnap.exists()) {
        // Try fallback
        const otherColl = isReschedule ? TIMETABLE_COLLECTION : BOOKINGS_COLLECTION;
        const fallbackRef = doc(db, otherColl, entryId);
        const fallbackSnap = await getDoc(fallbackRef);
        if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
        return timetableService.setLectureOnline(entryId, date, zoomLink, courseId, !isReschedule, keepHall);
      }

      const data = entrySnap.data();

      if (isReschedule) {
        // For reschedules (bookings), we update the booking doc
        await updateDoc(entryRef, {
          isOnline: true,
          zoomLink,
          keepHall,
          updatedAt: serverTimestamp()
        });

        // Notify users
        try {
          const title = 'Rescheduled Lecture Moved Online 💻';
          const body = `The rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date || date} will be conducted online. ${keepHall ? 'The hall will still be available for students.' : 'The hall will NOT be occupied.'} Join via provided link.`;
          
          let hallImage = null;
          if (data.hallId) {
            try {
              const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
              if (hallDoc.exists()) {
                const hData = hallDoc.data();
                hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
              }
            } catch (e) { }
          }
          
          await notifyUsersByCourse(courseId, title, body, {
            type: 'lecture_online',
            bookingId: entryId,
            courseId,
            date,
            zoomLink,
            screen: 'Timetable'
          }, hallImage);
        } catch (e) { }

        return true;
      }

      const onlineDates = data.onlineDates || [];

      // Check if already online for this date
      if (onlineDates.some(o => o.date === date)) {
        // Update existing entry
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

      // Also remove from cancelled dates if it was there (just in case)
      const cancelledDates = (data.cancelledDates || []).filter(c => c.date !== date);

      await updateDoc(entryRef, {
        onlineDates: onlineDates,
        cancelledDates: cancelledDates,
        updatedAt: serverTimestamp()
      });

      // Notify users who have this course
      try {
        const title = 'Lecture Moved Online 💻';
        const body = `The lecture for ${data.courseCode || data.courseName} on ${date} will be conducted online. ${keepHall ? 'The hall will still be available for students.' : 'The hall will NOT be occupied.'} Join via provided link.`;

        const courseIdOrIds = data.courseIds || courseId || data.courseId;
        if (!courseIdOrIds || (Array.isArray(courseIdOrIds) && courseIdOrIds.length === 0)) return true;

        let hallImage = null;
        if (data.hallId) {
          try {
            const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
            if (hallDoc.exists()) {
              const hData = hallDoc.data();
              hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
            }
          } catch (e) { }
        }

        await notifyUsersByCourse(courseIdOrIds, title, body, {
          type: 'lecture_online',
          lectureId: entryId,
          courseId: Array.isArray(courseIdOrIds) ? courseIdOrIds[0] : courseIdOrIds,
          date,
          zoomLink,
          screen: 'Timetable'
        }, hallImage);
      } catch (notifyErr) {
        console.warn('Failed to notify about online lecture:', notifyErr);
      }

      return true;
    } catch (error) {
      console.error('Error setting lecture online:', error);
      throw error;
    }
  },

  // Cancel an online lecture instance (removes from onlineDates, adds to cancelledDates with reason)
  cancelOnlineLecture: async (entryId, date, reason, courseId, isReschedule = false) => {
    try {
      const collectionName = isReschedule ? BOOKINGS_COLLECTION : TIMETABLE_COLLECTION;
      const entryRef = doc(db, collectionName, entryId);
      let entrySnap = await getDoc(entryRef);

      if (!entrySnap.exists()) {
        const otherColl = isReschedule ? TIMETABLE_COLLECTION : BOOKINGS_COLLECTION;
        const fallbackRef = doc(db, otherColl, entryId);
        const fallbackSnap = await getDoc(fallbackRef);
        if (!fallbackSnap.exists()) throw new Error('Lecture entry not found');
        return timetableService.cancelOnlineLecture(entryId, date, reason, courseId, !isReschedule);
      }

      const data = entrySnap.data();

      if (isReschedule) {
        // For online rescheduled bookings: mark as fully cancelled
        await updateDoc(entryRef, {
          status: 'cancelled',
          isOnline: false,
          cancellationReason: reason,
          updatedAt: serverTimestamp()
        });
        try {
          const title = 'Online Lecture Cancelled ⚠️';
          const body = `The online rescheduled lecture for ${data.courseCode || data.courseName} on ${data.date || date} has been cancelled. Reason: ${reason}`;
          if (data.courseId || courseId) {
            let hallImage = null;
            if (data.hallId) {
              try {
                const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
                if (hallDoc.exists()) {
                  const hData = hallDoc.data();
                  hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
                }
              } catch (e) { }
            }
            await notifyUsersByCourse(data.courseIds || data.courseId || courseId, title, body, {
              type: 'lecture_cancelled',
              bookingId: entryId,
              date,
              reason,
              screen: 'Timetable'
            }, hallImage);
          }
        } catch (e) { console.warn('Notify error:', e); }
        return true;
      }

      // Regular timetable entry: remove from onlineDates, add to cancelledDates
      const onlineDates = (data.onlineDates || []).filter(o => o.date !== date);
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

      // Notify enrolled students
      try {
        const title = 'Online Lecture Cancelled ⚠️';
        const body = `The online lecture for ${data.courseCode || data.courseName} on ${date} has been cancelled. Reason: ${reason}`;
        const courseIdOrIds = data.courseIds || courseId || data.courseId;
        if (courseIdOrIds && (!Array.isArray(courseIdOrIds) || courseIdOrIds.length > 0)) {
          let hallImage = null;
          if (data.hallId) {
            try {
              const hallDoc = await getDoc(doc(db, HALLS_COLLECTION, data.hallId));
              if (hallDoc.exists()) {
                const hData = hallDoc.data();
                hallImage = hData.image || (hData.images && hData.images[0]) || hData.imageUrl;
              }
            } catch (e) { }
          }
          await notifyUsersByCourse(courseIdOrIds, title, body, {
            type: 'online_cancelled',
            lectureId: entryId,
            courseId: Array.isArray(courseIdOrIds) ? courseIdOrIds[0] : courseIdOrIds,
            date,
            reason,
            screen: 'Timetable'
          }, hallImage);
        }
      } catch (notifyErr) {
        console.warn('Failed to notify about online lecture cancellation:', notifyErr);
      }

      return true;
    } catch (error) {
      console.error('Error cancelling online lecture:', error);
      throw error;
    }
  }
};

// Course Service
export const courseService = {
  getAllCourses: async () => {
    try {
      if (isCacheValid(cacheMap.courses)) {
        return cacheMap.courses.data;
      }
      const q = query(collection(db, 'courses'), orderBy('code'));
      const snapshot = await getDocs(q);
      const courses = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      cacheMap.courses = { data: courses, timestamp: Date.now() };
      return courses;
    } catch (error) {
      console.error('Error fetching courses:', error);
      throw error;
    }
  },

  // Get courses by department (Optimized)
  getCoursesByDepartment: async (departmentId) => {
    try {
      if (!departmentId) return [];
      const q = query(
        collection(db, 'courses'),
        where('departmentId', '==', departmentId),
        orderBy('code')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    } catch (error) {
      console.error('Error fetching courses by department:', error);
      // Fallback: fetch without orderBy in case index is missing, and sort in memory
      try {
        const fallbackQ = query(
          collection(db, 'courses'),
          where('departmentId', '==', departmentId)
        );
        const fallbackSnapshot = await getDocs(fallbackQ);
        const courses = fallbackSnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
        return courses.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
      } catch (fallbackErr) {
        console.error('Fallback course fetch failed:', fallbackErr);
        return [];
      }
    }
  },

  // Get only courses corresponding to the provided array of IDs
  getCoursesByIds: async (courseIds) => {
    try {
      if (!courseIds || courseIds.length === 0) return [];

      // If cache is valid, filter and return from cache
      if (isCacheValid(cacheMap.courses)) {
        return cacheMap.courses.data.filter(c => courseIds.includes(c.id));
      }

      // Otherwise fetch individually in parallel to avoid full scan
      const docPromises = courseIds.map(id => getDoc(doc(db, COURSES_COLLECTION, id)));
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
      throw error;
    }
  },

  addCourse: async (courseData) => {
    try {
      // Check for duplicates
      const q = query(collection(db, COURSES_COLLECTION), where('code', '==', courseData.code));
      const snapshot = await getDocs(q);
      
      if (!snapshot.empty) {
        const docId = snapshot.docs[0].id;
        await updateDoc(doc(db, COURSES_COLLECTION, docId), {
          ...courseData,
          updatedAt: serverTimestamp()
        });
        cacheMap.courses.data = null; // Invalidate cache
        return docId;
      }

      const docRef = await addDoc(collection(db, COURSES_COLLECTION), {
        ...courseData,
        createdAt: serverTimestamp(),
      });
      cacheMap.courses.data = null; // Invalidate cache
      return docRef.id;
    } catch (error) {
      console.error('Error adding course:', error);
      throw error;
    }
  },

  updateCourse: async (id, updateData) => {
    try {
      await updateDoc(doc(db, COURSES_COLLECTION, id), {
        ...updateData,
        updatedAt: serverTimestamp(),
      });
      cacheMap.courses.data = null; // Invalidate cache
      return true;
    } catch (error) {
      console.error('Error updating course:', error);
      throw error;
    }
  },

  deleteCourse: async (id) => {
    try {
      await deleteDoc(doc(db, COURSES_COLLECTION, id));
      cacheMap.courses.data = null; // Invalidate cache
      return true;
    } catch (error) {
      console.error('Error deleting course:', error);
      throw error;
    }
  },

  addCoursesBulk: async (courses) => {
    try {
      const batch = writeBatch(db);
      const coursesCollection = collection(db, COURSES_COLLECTION);
      
      for (const courseData of courses) {
        // Since we want to avoid duplicates by code, but writeBatch.set doesn't support queries,
        // this bulk method is best used for fresh imports. 
        // For simplicity, we use new doc IDs.
        const newDocRef = doc(coursesCollection);
        batch.set(newDocRef, {
          ...courseData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      
      await batch.commit();
      cacheMap.courses.data = null; // Invalidate cache
      return true;
    } catch (error) {
      console.error('Error adding courses in bulk:', error);
      throw error;
    }
  }
};

// Reporting Service
export const reportingService = {
  createReport: async (reportData) => {
    try {
      const payload = {
        ...reportData,
        status: 'pending', // pending, in-progress, resolved
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const docRef = await addDoc(collection(db, ISSUE_REPORTS_COLLECTION), payload);

      // Notify Admin
      try {
        await createNotification({
          recipientId: null,
          forRole: 'admin',
          title: 'New Problem Reported',
          body: `${reportData.category} issue in ${reportData.hallName || 'Hall'}: ${reportData.description.substring(0, 30)}...`,
          createdBy: reportData.userId,
          reportId: docRef.id // Add reportId for easier lookup
        });
      } catch (e) {
        console.warn('Failed to notify admin about report', e);
      }

      return docRef.id;
    } catch (error) {
      console.error('Error creating report:', error);
      throw error;
    }
  },

  getAllReports: async () => {
    try {
      const q = query(collection(db, ISSUE_REPORTS_COLLECTION), orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    } catch (error) {
      console.error('Error getting reports:', error);
      throw error;
    }
  },

  subscribeToReports: (callback) => {
    try {
      const q = query(collection(db, ISSUE_REPORTS_COLLECTION), orderBy('createdAt', 'desc'));
      return onSnapshot(q, (snapshot) => {
        const reports = [];
        snapshot.forEach((doc) => reports.push({ id: doc.id, ...doc.data() }));
        callback(reports);
      }, (err) => {
        if (err.code !== 'permission-denied') {
          console.error('subscribeToReports error:', err);
        }
      });
    } catch (error) {
      console.error('Error subscribing to reports:', error);
      return () => { };
    }
  },

  updateReportStatus: async (reportId, status) => {
    try {
      const ref = doc(db, ISSUE_REPORTS_COLLECTION, reportId);
      const reportSnap = await getDoc(ref);
      
      await updateDoc(ref, { status, updatedAt: serverTimestamp() });

      if (reportSnap.exists()) {
        const reportData = reportSnap.data();
        const userId = reportData.userId;
        if (userId && userId !== 'anon') {
          const statusText = status === 'in-progress' ? 'In Progress' : status === 'resolved' ? 'Resolved' : status;
          await createNotification({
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
  }
};

export const miscService = {
  getDepartments: async () => {
    try {
      const q = query(collection(db, 'departments'), orderBy('name'));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        return [];
      }

      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error('Error getting departments:', error);
      return [];
    }
  },

  addDepartment: async (deptData) => {
    try {
      const docRef = await addDoc(collection(db, DEPARTMENTS_COLLECTION), {
        ...deptData,
        createdAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      console.error('Error adding department:', error);
      throw error;
    }
  },

  updateDepartment: async (id, updateData) => {
    try {
      await updateDoc(doc(db, DEPARTMENTS_COLLECTION, id), {
        ...updateData,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      console.error('Error updating department:', error);
      throw error;
    }
  },

  deleteDepartment: async (id) => {
    try {
      await deleteDoc(doc(db, DEPARTMENTS_COLLECTION, id));
      return true;
    } catch (error) {
      console.error('Error deleting department:', error);
      throw error;
    }
  },

  // Degree Management (Sub-collection of departments)
  getDegrees: async (deptId) => {
    try {
      if (!deptId) return [];
      const q = query(collection(db, DEPARTMENTS_COLLECTION, deptId, 'degrees'), orderBy('name'));
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    } catch (error) {
      console.error('Error getting degrees:', error);
      return [];
    }
  },

  addDegree: async (deptId, degreeData) => {
    try {
      const docRef = await addDoc(collection(db, DEPARTMENTS_COLLECTION, deptId, 'degrees'), {
        ...degreeData,
        createdAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      console.error('Error adding degree:', error);
      throw error;
    }
  },

  updateDegree: async (deptId, degreeId, updateData) => {
    try {
      await updateDoc(doc(db, DEPARTMENTS_COLLECTION, deptId, 'degrees', degreeId), {
        ...updateData,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      console.error('Error updating degree:', error);
      throw error;
    }
  },

  deleteDegree: async (deptId, degreeId) => {
    try {
      await deleteDoc(doc(db, DEPARTMENTS_COLLECTION, deptId, 'degrees', degreeId));
      return true;
    } catch (error) {
      console.error('Error deleting degree:', error);
      throw error;
    }
  }
};

// Settings Service (Global Application Settings)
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
      
      const notifRef = doc(collection(db, NOTIFICATIONS_COLLECTION));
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
      const { notificationService } = require('./notificationService');
      await notificationService.sendPushNotification([...new Set(pushTokens)], title, body, data);
    }
    return true;
  } catch (error) {
    console.error('Broadcast failed:', error);
    return false;
  }
};

// User Service
export const userService = {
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
  getAllLecturers: async () => {
    try {
      const q = query(
        collection(db, 'users'),
        where('role', 'in', ['lecturer', 'Lecturer', 'lecture'])
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error('Error fetching all lecturers:', error);
      return [];
    }
  }
};

export const chatService = {
  getGroupsForUser: async (userProfile) => {
    try {
      const groups = [];
      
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
          return 0;
        }
      };

      const facultyCount = await getMemberCount('faculty');
      groups.push({
        id: 'faculty_global',
        name: 'USJ Faculty Hub',
        type: 'faculty',
        memberCount: facultyCount,
        description: 'General discussion for all students and staff.'
      });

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

      if (userProfile.savedCourses && userProfile.savedCourses.length > 0) {
        const courseDocs = await Promise.all(
          userProfile.savedCourses.map(id => getDoc(doc(db, 'courses', id)))
        );

        const savedMediums = userProfile.savedCoursesMediums || {};

        for (let i = 0; i < courseDocs.length; i++) {
          const courseSnap = courseDocs[i];
          if (courseSnap.exists()) {
            const courseData = courseSnap.data();
            const courseId = userProfile.savedCourses[i];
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
              departmentName: courseData.departmentName || ''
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

  subscribeToMessages: (groupId, callback) => {
    const q = query(
      collection(db, 'chat_messages'),
      where('groupId', '==', groupId),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(q, (snapshot) => {
      const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      callback(messages);
    }, (error) => {
      if (error.code !== 'permission-denied') {
        console.error('Chat subscription error:', error);
      }
    });
  },

  sendMessage: async (groupId, messageData) => {
    try {
      return await addDoc(collection(db, 'chat_messages'), {
        groupId,
        ...messageData,
        createdAt: serverTimestamp()
      });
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

  updateLastRead: async (userId, groupId) => {
    try {
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, {
        [`chatReadAt.${groupId}`]: serverTimestamp()
      });
    } catch (error) {
      console.error('Error updating last read:', error);
    }
  },

  subscribeToTotalUnread: (userId, groups, callback) => {
    if (!groups || groups.length === 0) {
      callback(0);
      return () => {};
    }

    const groupIds = groups.map(g => g.id);
    const q = query(
      collection(db, 'chat_messages'),
      where('groupId', 'in', groupIds.slice(0, 30)),
      orderBy('createdAt', 'desc')
    );

    let lastSnapshot = null;
    let lastChatReadAt = {};

    const calculate = (snapshot, chatReadAt) => {
      let totalUnread = 0;
      const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const messagesByGroup = {};
      messages.forEach(m => {
        if (!messagesByGroup[m.groupId]) messagesByGroup[m.groupId] = [];
        messagesByGroup[m.groupId].push(m);
      });

      groupIds.forEach(gid => {
        const groupMsgs = messagesByGroup[gid] || [];
        const lastRead = chatReadAt[gid]?.toDate() || new Date(0);
        const unreadInGroup = groupMsgs.filter(m => {
          const created = m.createdAt?.toDate() || new Date();
          return created > lastRead && m.senderId !== userId;
        }).length;
        totalUnread += unreadInGroup;
      });
      callback(totalUnread);
    };

    // Listen to messages
    const unsubMessages = onSnapshot(q, (snapshot) => {
      lastSnapshot = snapshot;
      calculate(lastSnapshot, lastChatReadAt);
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('unsubMessages error:', err);
      }
    });

    // Listen to user profile for read timestamps
    const unsubUser = onSnapshot(doc(db, 'users', userId), (docSnap) => {
      if (docSnap.exists()) {
        lastChatReadAt = docSnap.data().chatReadAt || {};
        if (lastSnapshot) calculate(lastSnapshot, lastChatReadAt);
      }
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('unsubUser error:', err);
      }
    });

    return () => {
      unsubMessages();
      unsubUser();
    };
  },

  subscribeToGroupsUnread: (userId, groups, callback) => {
    if (!groups || groups.length === 0) {
      callback({});
      return () => {};
    }

    const groupIds = groups.map(g => g.id);
    const q = query(
      collection(db, 'chat_messages'),
      where('groupId', 'in', groupIds.slice(0, 30)),
      orderBy('createdAt', 'desc')
    );

    let lastSnapshot = null;
    let lastChatReadAt = {};

    const calculate = (snapshot, chatReadAt) => {
      const unreadCounts = {};
      const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const messagesByGroup = {};
      messages.forEach(m => {
        if (!messagesByGroup[m.groupId]) messagesByGroup[m.groupId] = [];
        messagesByGroup[m.groupId].push(m);
      });

      groupIds.forEach(gid => {
        const groupMsgs = messagesByGroup[gid] || [];
        const lastRead = chatReadAt[gid]?.toDate() || new Date(0);
        unreadCounts[gid] = groupMsgs.filter(m => {
          const created = m.createdAt?.toDate() || new Date();
          return created > lastRead && m.senderId !== userId;
        }).length;
      });
      callback(unreadCounts);
    };

    const unsubMessages = onSnapshot(q, (snapshot) => {
      lastSnapshot = snapshot;
      calculate(lastSnapshot, lastChatReadAt);
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('unsubMessages error:', err);
      }
    });

    const unsubUser = onSnapshot(doc(db, 'users', userId), (docSnap) => {
      if (docSnap.exists()) {
        lastChatReadAt = docSnap.data().chatReadAt || {};
        if (lastSnapshot) calculate(lastSnapshot, lastChatReadAt);
      }
    }, (err) => {
      if (err.code !== 'permission-denied') {
        console.error('unsubUser error:', err);
      }
    });

    return () => {
      unsubMessages();
      unsubUser();
    };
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
  }
};
