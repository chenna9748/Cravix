import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore"; // For storing Hostel details and bookings
import { getAuth } from "firebase/auth";             // For user login management

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAkpBeXTy_jBSwXfGSM0cd_m-LBcxBpgnU", 
  authDomain: "hbites-42bfb.firebaseapp.com",
  projectId: "hbites-42bfb",
  storageBucket: "hbites-42bfb.firebasestorage.app",
  messagingSenderId: "991556006734",
  appId: "1:991556006734:web:a71897a0f0ae5a7ea9e41f" 
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize and export services for use in other files
export const db = getFirestore(app);
export const auth = getAuth(app);
