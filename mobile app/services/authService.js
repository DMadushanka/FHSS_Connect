import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  getAuth
} from 'firebase/auth';
import { initializeApp, deleteApp } from 'firebase/app';
import { doc, setDoc, getDoc, getDocFromServer, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { db, auth, firebaseConfig } from '../config/firebase';
import { createNotification } from './firestoreService';



export const getFriendlyErrorMessage = (error) => {
  const code = error.code || error.message;

  if (code.includes('user-not-found') || code.includes('invalid-credential') || code.includes('invalid-email')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (code.includes('wrong-password')) {
    return 'Incorrect password. Please try again.';
  }
  if (code.includes('email-already-in-use')) {
    return 'This email is already registered. Please login instead.';
  }
  if (code.includes('weak-password')) {
    return 'Password is too weak. Please use a stronger password (at least 6 characters).';
  }
  if (code.includes('network-request-failed')) {
    return 'Network error. Please check your internet connection and try again.';
  }
  if (code.includes('too-many-requests')) {
    return 'Too many attempts. Please try again later or reset your password.';
  }
  if (code.includes('email-not-verified')) {
    return 'Email not verified. Please check your inbox and verify your email.';
  }
  if (code.includes('account-blocked')) {
    return 'your account has blocked. contact admin';
  }

  // Fallback for other errors
  return error.message || 'An unexpected error occurred. Please try again.';
};


const profileCache = {};

export const authService = {
  // Sign in with email and password
  signIn: async (email, password) => {
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      // Fetch user profile from Firestore (Force server to avoid cache issues after unblock)
      // We leverage getUserProfile here because it includes a retry/delay for the auth race condition
      const userData = await authService.getUserProfile(user.uid, true);

      // Check if user is blocked
      if (userData && userData.isBlocked) {
        try { await signOut(auth); } catch (e) { /* ignore */ }
        const err = new Error('your account has blocked. contact admin');
        err.code = 'auth/account-blocked';
        throw err;
      }

      // Require email verification unless explicitly verified in Firestore (e.g., admin-created staff)
      if (!user.emailVerified && (!userData || !userData.isVerified)) {
        // sign out the user to prevent access
        try { await signOut(auth); } catch (e) { /* ignore */ }
        const err = new Error('Please verify your email before logging in.');
        err.code = 'auth/email-not-verified';
        throw err;
      }
      return user;
    } catch (error) {
      console.error('Sign in error:', error);
      throw error;
    }
  },

  // Sign up a new user (with Firestore document)
  signUp: async (email, password, userData) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      // Save additional user data in Firestore
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        name: userData.name,
        email: user.email,
        phone: userData.phone,
        role: userData.role || 'student',
        isVerified: false,
        isBlocked: false,
        isProfileCompleted: userData.role === 'student' ? true : false,
        isPasswordChanged: userData.role === 'student' ? true : false,
        createdAt: new Date(),
        updatedAt: new Date(),
        
        // Student Fields
        department: userData.department || '',
        departmentId: userData.departmentId || '',
        degree: userData.degree || '',
        afNumber: userData.afNumber || '',
        arNumber: userData.arNumber || '',
        academicYear: userData.academicYear || '',
        savedCourses: [],

        // Lecturer Fields
        lecturerType: userData.lecturerType || '',
        organization: userData.organization || '',
        qualifications: userData.qualifications || '',
      });

      // Send email verification
      await sendEmailVerification(user);

      return user;
    } catch (error) {
      console.error('Sign up error:', error);
      throw error;
    }
  },

  // Sign out
  signOut: async () => {
    try {
      const currentUser = auth.currentUser;
      if (currentUser) {
        // Clear cached profile for this user
        delete profileCache[currentUser.uid];
        try {
          // Clear push tokens from Firestore. Limit wait time to 1.5 seconds in case of slow/no internet.
          await Promise.race([
            setDoc(doc(db, 'users', currentUser.uid), {
              pushToken: null,
              expoPushToken: null,
              fcmToken: null,
              updatedAt: serverTimestamp(),
            }, { merge: true }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout clearing push tokens')), 1500))
          ]);
        } catch (clearErr) {
          console.warn('Failed to clear push tokens on sign out:', clearErr.message || clearErr);
        }
      }
      // Completely clear any other cache keys
      for (const key in profileCache) {
        delete profileCache[key];
      }
      await signOut(auth);
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  },

  // Alias for signOut to be used across the app
  logout: async () => {
    return authService.signOut();
  },

  // Get current user
  getCurrentUser: () => {
    return auth.currentUser;
  },

  // Listen to auth state changes
  onAuthStateChanged: (callback) => {
    return onAuthStateChanged(auth, callback);
  },

  // Get user profile from Firestore
  getUserProfile: async (uid, forceServer = false, retryCount = 0) => {
    try {
      const now = Date.now();
      if (!forceServer && profileCache[uid] && (now - profileCache[uid].timestamp) < 30000) {
        // Return memory cached profile instantly
        return profileCache[uid].data;
      }

      const userRef = doc(db, 'users', uid);
      const userDoc = forceServer 
        ? await getDocFromServer(userRef)
        : await getDoc(userRef);
        
      if (userDoc.exists()) {
        const data = { id: userDoc.id, ...userDoc.data() };
        profileCache[uid] = {
          data,
          timestamp: now
        };
        return data;
      }
      return null;
    } catch (error) {
      if (error.code === 'permission-denied' && retryCount < 2) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        return authService.getUserProfile(uid, forceServer, retryCount + 1);
      }
      console.error('Error getting user profile:', error);
      throw error;
    }
  },

  // Update user profile
  updateUserProfile: async (uid, userData) => {
    try {
      await setDoc(doc(db, 'users', uid), {
        ...userData,
        updatedAt: new Date(),
      }, { merge: true });
      // Invalidate profile cache
      delete profileCache[uid];
    } catch (error) {
      console.error('Error updating user profile:', error);
      throw error;
    }
  },

  // Check if user has admin privileges
  isAdmin: async (uid) => {
    try {
      const userProfile = await authService.getUserProfile(uid);
      if (!userProfile) return false;
      
      const adminRoles = [
        'admin', 'board', 'staff', 'Hall_Manager', 'Booking_Manager', 
        'Slider_manager', 'Department_Admin', 'Admin_Assistant'
      ];
      
      return adminRoles.includes(userProfile.role);
    } catch (error) {
      console.error('Error checking admin status:', error);
      return false;
    }
  },

  // Get user role
  getUserRole: async (uid) => {
    try {
      const userProfile = await authService.getUserProfile(uid);
      return userProfile ? userProfile.role : 'student';
    } catch (error) {
      console.error('Error getting user role:', error);
      return 'student';
    }
  },

  // Get all users (admin only)
  getAllUsers: async () => {
    try {
      const usersCollection = collection(db, 'users');
      const usersQuery = query(usersCollection);
      const querySnapshot = await getDocs(usersQuery);

      const users = [];
      querySnapshot.forEach((doc) => {
        users.push({ uid: doc.id, ...doc.data() });
      });

      return users;
    } catch (error) {
      console.error('Error getting all users:', error);
      throw error;
    }
  },

  // Update user role (admin only)
  updateUserRole: async (uid, newRole) => {
    try {
      await setDoc(doc(db, 'users', uid), {
        role: newRole,
        updatedAt: new Date(),
      }, { merge: true });
    } catch (error) {
      console.error('Error updating user role:', error);
      throw error;
    }
  },

  // Toggle user block status
  toggleUserBlock: async (uid, isBlocked) => {
    try {
      await setDoc(doc(db, 'users', uid), {
        isBlocked: isBlocked,
        updatedAt: new Date(),
      }, { merge: true });
    } catch (error) {
      console.error('Error toggling user block:', error);
      throw error;
    }
  },

  // Delete user document
  deleteUser: async (uid) => {
    try {
      const { deleteDoc } = require('firebase/firestore');
      await deleteDoc(doc(db, 'users', uid));
    } catch (error) {
      console.error('Error deleting user document:', error);
      throw error;
    }
  },
  // Reset password
  resetPassword: async (email) => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      console.error('Password reset error:', error);
      throw error;
    }
  },

  // Update password for the currently logged in user
  updateCurrentUserPassword: async (newPassword) => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('No user is currently logged in.');
      await updatePassword(user, newPassword);
    } catch (error) {
      console.error('Password update error:', error);
      throw error;
    }
  },

  // Re-authenticate currently logged in user
  reauthenticateCurrentUser: async (currentPassword) => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('No user is currently logged in.');
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
    } catch (error) {
      console.error('Re-authentication error:', error);
      throw error;
    }
  },

  // Get User Permissions
  getUserPermissions: async (uid) => {
    try {
      const userData = await authService.getUserProfile(uid);
      if (!userData) return {};

      const role = userData.role;

      let permissions = {};

      // If the user has direct permissions assigned (for custom staff), use those
      if (userData.permissions) {
        permissions = userData.permissions;
      }
      // Full access for default admin/board roles
      else if (role === 'admin' || role === 'board') {
        permissions = {
          manage_bookings: true,
          manage_halls: true,
          manage_degrees: true,
          manage_users: true,
          manage_lecturers: true,
          manage_departments: true,
          manage_courses: true,
          manage_timetable: true,
          manage_maintenance: true,
          manage_holidays: true,
          manage_slider: true,
          access_tester: true,
          view_dashboard: true
        };
      }
      else {
        // Fallback: Check for custom role template permissions
        // For now, simpler implementation: check role templates collection if needed
        // or default to empty for students
        const rolesQuery = query(collection(db, 'roles'), where('name', '==', role));
        const snapshot = await getDocs(rolesQuery);
        if (!snapshot.empty) {
          permissions = snapshot.docs[0].data().permissions || {};
        }
      }
      return permissions;
    } catch (error) {
      console.error('Error fetching permissions:', error);
      return {};
    }
  },

  // Check specific permission
  checkPermission: async (uid, permissionKey) => {
    try {
      const permissions = await authService.getUserPermissions(uid);
      return !!permissions[permissionKey];
    } catch (e) {
      console.error('Permission check failed', e);
      return false;
    }
  },

  // Create staff account without logging out the current admin
  createStaffAccount: async (email, password, userData) => {
    // Initialize a temporary app instance
    // Note: We use a different name to avoid conflict with the default app
    const tempApp = initializeApp(firebaseConfig, "TempAdminApp_" + Math.random().toString(36).substring(7));
    const tempAuth = getAuth(tempApp);

    try {
      const userCredential = await createUserWithEmailAndPassword(tempAuth, email, password);
      const user = userCredential.user;

      // Update display name on the temp account
      if (userData.name) {
        await updateProfile(user, { displayName: userData.name });
      }

      // Send verification email
      await sendEmailVerification(user);

      // Save user data to Firestore using the primary db instance
      // We store permissions and department for staff roles
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: user.email,
        name: userData.name || '',
        role: userData.role || 'staff',
        permissions: userData.permissions || {},
        department: userData.department || 'Admin Branch',
        isProfileCompleted: false,
        isPasswordChanged: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isVerified: true, // Staff created by admin are verified by default
      });

      // Small delay to ensure verification email request finishes before app deletion
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Sign out the temp app to clean up
      await signOut(tempAuth);

      return user;
    } catch (error) {
      console.error('Create staff error:', error);
      throw error;
    } finally {
      // Always try to delete the temp app
      try {
        await deleteApp(tempApp);
      } catch (e) {
        console.warn('Error deleting temp app:', e);
      }
    }
  }
};


