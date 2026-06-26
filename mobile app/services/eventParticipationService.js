import { db, auth } from '../config/firebase';
import {
    collection,
    doc,
    setDoc,
    getDoc,
    getDocs,
    query,
    where,
    orderBy,
    serverTimestamp,
    onSnapshot,
    updateDoc
} from 'firebase/firestore';
import { bookingService, hallService } from './firestoreService';

// Helper: Calculate distance in meters between two lat/lon coordinates
function getDistanceFromLatLonInM(lat1, lon1, lat2, lon2) {
    var R = 6371; // Radius of the earth in km
    var dLat = deg2rad(lat2 - lat1);
    var dLon = deg2rad(lon2 - lon1);
    var a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    var d = R * c; // Distance in km
    return d * 1000; // Distance in m
}

function deg2rad(deg) {
    return deg * (Math.PI / 180);
}

export const eventParticipationService = {
    /**
     * Gets approved bookings for the currently authenticated user.
     */
    getBookingsForOrganizer: async (userId) => {
        try {
            const bookings = await bookingService.getBookingsByUser(userId);
            const approvedBookings = bookings.filter((b) => {
                const isApproved = (b.status || '').toLowerCase() === 'approved';
                const isRescheduledLecture = b.type === 'reschedule' || b.type === 'extra' || b.type === 'special';
                return isApproved && !isRescheduledLecture;
            });

            // Fetch all halls to append coordinate details to the bookings
            const halls = await hallService.getAllHalls();
            const hallsMap = {};
            halls.forEach((h) => {
                hallsMap[h.id] = h;
            });

            return approvedBookings.map((b) => {
                const hall = hallsMap[b.hallId] || {};
                return {
                    ...b,
                    hallCoords: hall.coords || (hall.latitude && hall.longitude ? { latitude: hall.latitude, longitude: hall.longitude } : null),
                };
            });
        } catch (error) {
            console.error('Error fetching bookings for organizer:', error);
            throw error;
        }
    },

    /**
     * Retrieves an existing session by booking ID/session ID.
     */
    getSession: async (sessionId) => {
        try {
            const sessionRef = doc(db, 'event_participation_sessions', sessionId);
            const sessionSnap = await getDoc(sessionRef);
            if (sessionSnap.exists()) {
                const sessionData = { id: sessionSnap.id, ...sessionSnap.data() };
                if (sessionData.hallId) {
                    try {
                        const hallRef = doc(db, 'halls', sessionData.hallId);
                        const hallSnap = await getDoc(hallRef);
                        if (hallSnap.exists()) {
                            const hallData = hallSnap.data();
                            const liveCoords = hallData.coords || (hallData.latitude && hallData.longitude ? { latitude: hallData.latitude, longitude: hallData.longitude } : null);
                            if (liveCoords) {
                                sessionData.location = liveCoords;
                            }
                        }
                    } catch (err) {
                        console.warn('Could not fetch live hall coords for session:', err);
                    }
                }
                return sessionData;
            }
            return null;
        } catch (error) {
            console.error('Error fetching session:', error);
            throw error;
        }
    },

    /**
     * Subscribes to a session document in real time.
     */
    subscribeToSession: (sessionId, callback) => {
        const sessionRef = doc(db, 'event_participation_sessions', sessionId);
        return onSnapshot(sessionRef, async (docSnap) => {
            if (docSnap.exists()) {
                const sessionData = { id: docSnap.id, ...docSnap.data() };
                if (sessionData.hallId) {
                    try {
                        const hallRef = doc(db, 'halls', sessionData.hallId);
                        const hallSnap = await getDoc(hallRef);
                        if (hallSnap.exists()) {
                            const hallData = hallSnap.data();
                            const liveCoords = hallData.coords || (hallData.latitude && hallData.longitude ? { latitude: hallData.latitude, longitude: hallData.longitude } : null);
                            if (liveCoords) {
                                sessionData.location = liveCoords;
                            }
                        }
                    } catch (err) {
                        console.warn('Could not fetch live hall coords for session stream:', err);
                    }
                }
                callback(sessionData);
            } else {
                callback(null);
            }
        }, (err) => {
            console.error('Error listening to session:', err);
        });
    },

    /**
     * Starts an event participation session using the booking ID as session ID.
     */
    createSession: async (booking, columns) => {
        try {
            const user = auth.currentUser;
            if (!user) throw new Error('Not authenticated');

            const sessionId = booking.id; // Static: session ID matches booking ID
            const sessionRef = doc(db, 'event_participation_sessions', sessionId);

            const sessionData = {
                bookingId: booking.id,
                hallId: booking.hallId,
                hallName: booking.hallName || 'Hall',
                bookingPurpose: booking.purpose || 'Event',
                organizerId: user.uid,
                columns, // Array of strings (field labels) to collect
                location: booking.hallCoords || null,
                status: 'ACTIVE',
                createdAt: serverTimestamp(),
            };

            await setDoc(sessionRef, sessionData);
            return { sessionId };
        } catch (error) {
            console.error('Error starting event participation session:', error);
            throw error;
        }
    },

    /**
     * Ends a session.
     */
    endSession: async (sessionId) => {
        try {
            const sessionRef = doc(db, 'event_participation_sessions', sessionId);
            await updateDoc(sessionRef, {
                status: 'ENDED',
                endedAt: serverTimestamp(),
            });
        } catch (error) {
            console.error('Error ending event participation session:', error);
            throw error;
        }
    },

    /**
     * Submits participation form details with location and device checks.
     */
    submitParticipation: async (sessionId, values, userLocation, deviceId, dryRun = false) => {
        try {
            const user = auth.currentUser;
            if (!user) throw new Error('Not authenticated');

            // 1. Fetch Session Data
            const session = await eventParticipationService.getSession(sessionId);
            if (!session) {
                throw new Error('Participation session not found');
            }

            if (session.status !== 'ACTIVE') {
                throw new Error('Participation session is no longer active');
            }

            // 2. Location validation (geofencing to 100m)
            if (session.location && userLocation) {
                const dist = getDistanceFromLatLonInM(
                    session.location.latitude,
                    session.location.longitude,
                    userLocation.latitude,
                    userLocation.longitude
                );

                console.log('--- EVENT PARTICIPATION GEOCONSTRAINT ---');
                console.log('Hall Location:', session.location);
                console.log('User Location:', userLocation);
                console.log('Distance (meters):', dist);

                if (dist > 120) { // Allowed 120m (hall radius + GPS accuracy buffer)
                    throw new Error(`You must be inside the hall to submit (Current distance: ${Math.round(dist)}m)`);
                }
            } else if (session.location && !userLocation) {
                throw new Error('Location access is required to verify your proximity to the hall');
            }

            // 3. User duplicate submission limit
            const submissionsRef = collection(db, 'event_participation_submissions');
            const userQ = query(
                submissionsRef,
                where('sessionId', '==', sessionId),
                where('userId', '==', user.uid)
            );
            const userSnap = await getDocs(userQ);
            const hasRealUserSubmission = userSnap.docs.some(docSnap => {
                const data = docSnap.data();
                return data.values && Object.keys(data.values).length > 0;
            });
            if (hasRealUserSubmission) {
                throw new Error('You have already submitted participation for this event');
            }

            // 4. Device duplicate submission limit
            if (deviceId) {
                const deviceQ = query(
                    submissionsRef,
                    where('sessionId', '==', sessionId),
                    where('deviceId', '==', deviceId)
                );
                const deviceSnap = await getDocs(deviceQ);
                const hasRealDeviceSubmission = deviceSnap.docs.some(docSnap => {
                    const data = docSnap.data();
                    return data.values && Object.keys(data.values).length > 0;
                });
                if (hasRealDeviceSubmission) {
                    throw new Error('This device has already been used to submit participation for this event');
                }
            }

            // If dry-run verification, return early without saving
            if (dryRun) {
                return { success: true, dryRun: true };
            }

            // 5. Submit Entry
            const submittedByName = values['Full Name'] || user.displayName || user.email || 'Anonymous Participant';

            const docData = {
                sessionId,
                userId: user.uid,
                submittedByName,
                timestamp: serverTimestamp(),
                deviceId: deviceId || 'unknown',
                values, // Map of column labels to values
            };

            const docRef = await setDoc(
                doc(collection(db, 'event_participation_submissions')),
                docData
            );
            return { success: true };
        } catch (error) {
            console.error('Error submitting participation:', error);
            throw error;
        }
    },

    /**
     * Subscribes to real-time participant submissions for a session.
     */
    subscribeToSubmissions: (sessionId, callback) => {
        try {
            const q = query(
                collection(db, 'event_participation_submissions'),
                where('sessionId', '==', sessionId)
            );
            return onSnapshot(
                q,
                (querySnapshot) => {
                    const list = [];
                    querySnapshot.forEach((doc) => {
                        list.push({ id: doc.id, ...doc.data() });
                    });
                    // Sort locally by timestamp descending
                    const sorted = list.sort((a, b) => {
                        const tA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date();
                        const tB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date();
                        return tB - tA;
                    });
                    callback(sorted);
                },
                (err) => {
                    console.error('Submissions sync error:', err);
                }
            );
        } catch (error) {
            console.error('Submissions subscription error:', error);
            return () => {};
        }
    },
};

export default eventParticipationService;
