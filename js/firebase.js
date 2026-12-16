import { firebaseConfig } from "../config.js";

export const configured = Boolean(
  firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR_") &&
  firebaseConfig.projectId && !firebaseConfig.projectId.startsWith("YOUR_")
);

let app = null, auth = null, db = null;
let onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile;
let doc, getDoc, setDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, updateDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, Timestamp;

// Load Firebase SDK only after the user has configured a Firebase project.
// This keeps the initial demo preview usable without a Firebase connection.
if (configured) {
  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js")
  ]);
  app = appSdk.initializeApp(firebaseConfig);
  auth = authSdk.getAuth(app);
  db = firestoreSdk.getFirestore(app);
  ({ onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile } = authSdk);
  ({ doc, getDoc, setDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, updateDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, Timestamp } = firestoreSdk);
}

export { app, auth, db, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, doc, getDoc, setDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, updateDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, Timestamp };
