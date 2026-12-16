// 1) Replace the Firebase values with your own project configuration.
// Firebase Console > Project settings > General > Your apps > SDK setup.
export const firebaseConfig = {
  apiKey: "AIzaSyArSWeQAsffyYw-oQbz3dHMv0VqHRnfyvA",
  authDomain: "blynsairsystem.firebaseapp.com",
  projectId: "blynsairsystem",
  storageBucket: "blynsairsystem.firebasestorage.app",
  messagingSenderId: "582274709509",
  appId: "1:582274709509:web:43fb0ffe9a2e44f5b6c46c",
  measurementId: "G-D6KBVWGKYR"
};

// Optional: deploy worker/ to Cloudflare Workers, then paste its URL here.
// Example: https://blyns-airlines-kiosk.<your-account>.workers.dev
export const workerEndpoint = "";

export const airportDefaults = {
  id: "BIA",
  code: "BIA",
  name: "Blyns International Airport",
  city: "Kota Kinabalu",
  country: "Malaysia",
  timezone: "Asia/Kuching"
};
