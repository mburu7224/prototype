import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-database.js";

// These are the existing web app settings for your Firebase project.
const firebaseConfig = {
  apiKey: "AIzaSyApCt-t2MkWy-EIbcxdx30qytdsslfk5f0",
  authDomain: "proto-type-707cd.firebaseapp.com",
  databaseURL: "https://proto-type-707cd-default-rtdb.firebaseio.com",
  projectId: "proto-type-707cd",
  storageBucket: "proto-type-707cd.firebasestorage.app",
  messagingSenderId: "929049687678",
  appId: "1:929049687678:web:40cc1446394d437b3c4a2f",
  measurementId: "G-T8TZT1HJC9"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const database = getDatabase(app);
