import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBgTXCpcl8M315iYhIPwOov--icfDqiNoU",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "may-cosmeticos-app.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "may-cosmeticos-app",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "may-cosmeticos-app.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "970865036869",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:970865036869:web:7186b0922c08be5cc41d2c"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
