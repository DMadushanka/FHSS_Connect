import AsyncStorage from '@react-native-async-storage/async-storage';

const ROLES_KEY = 'app_roles_v1';
let inMemory = [];

export const roleService = {
  // load roles from storage into memory
  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(ROLES_KEY);
      if (raw) {
        inMemory = JSON.parse(raw);
      }
      return inMemory;
    } catch (error) {
      console.warn('roleService.load error', error);
      return inMemory;
    }
  },

  // get roles (from memory if available, otherwise from storage)
  getRoles: async () => {
    if (inMemory && inMemory.length) return inMemory;
    return roleService.load();
  },

  // add roles (array) to storage
  addRoles: async (rolesToAdd) => {
    try {
      const current = await roleService.getRoles();
      // merge and dedupe by id (keep first occurrence)
      const map = new Map();
      const push = (r) => { if (r && r.id) { if (!map.has(r.id)) map.set(r.id, r); } };
      current.forEach(push);
      rolesToAdd.forEach(push);
      const merged = Array.from(map.values());
      inMemory = merged;
      await AsyncStorage.setItem(ROLES_KEY, JSON.stringify(merged));
      return merged;
    } catch (error) {
      console.error('roleService.addRoles error', error);
      throw error;
    }
  },

  clearRoles: async () => {
    try {
      inMemory = [];
      await AsyncStorage.removeItem(ROLES_KEY);
    } catch (error) {
      console.error('roleService.clearRoles error', error);
    }
  }
};
