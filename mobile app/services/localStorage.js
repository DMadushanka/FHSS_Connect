// Simple in-memory storage for local bookings
let localBookings = [];

const BOOKINGS_KEY = 'local_bookings';

export const localBookingService = {
  // Save booking locally
  saveBooking: async (bookingData) => {
    try {
      const newBooking = {
        ...bookingData,
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
        status: 'pending'
      };
      
      localBookings.push(newBooking);
      
      // Try to save to localStorage if available (web)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BOOKINGS_KEY, JSON.stringify(localBookings));
      }
      
      console.log('Booking saved locally:', newBooking);
      return newBooking.id;
    } catch (error) {
      console.error('Error saving booking locally:', error);
      throw error;
    }
  },

  // Get all local bookings
  getAllBookings: async () => {
    try {
      // Try to load from localStorage if available (web)
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(BOOKINGS_KEY);
        if (stored) {
          localBookings = JSON.parse(stored);
        }
      }
      return localBookings;
    } catch (error) {
      console.error('Error getting local bookings:', error);
      return localBookings;
    }
  },

  // Get bookings by date range
  getBookingsByDateRange: async (startDate, endDate) => {
    try {
      const allBookings = await localBookingService.getAllBookings();
      return allBookings.filter(booking => 
        booking.date >= startDate && booking.date <= endDate
      );
    } catch (error) {
      console.error('Error getting local bookings by date range:', error);
      return [];
    }
  },

  // Clear all local bookings
  clearAllBookings: async () => {
    try {
      localBookings = [];
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(BOOKINGS_KEY);
      }
      console.log('All local bookings cleared');
    } catch (error) {
      console.error('Error clearing local bookings:', error);
    }
  }
};
