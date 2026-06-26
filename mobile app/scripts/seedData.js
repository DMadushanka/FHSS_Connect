import { collection, addDoc } from 'firebase/firestore';
import { db } from '../config/firebase';

// sampleHalls removed — no example halls will be seeded from this script.
const sampleHalls = [];

export const seedHalls = async () => {
  try {
    console.log('No sample halls configured. seedHalls will not add any documents.');
    return true;
  } catch (error) {
    console.error('Error seeding halls:', error);
    throw error;
  }
};

// Run seeding if this file is executed directly
if (require.main === module) {
  seedHalls()
    .then(() => {
      console.log('Seeding completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Seeding failed:', error);
      process.exit(1);
    });
}


