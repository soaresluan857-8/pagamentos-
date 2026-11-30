
import {
  initializeApp,
  getApps
} from "firebase/app";

import {
  getAuth,
  signInWithEmailAndPassword,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updateEmail,
  updatePassword,
  updateProfile
} from "firebase/auth";

import {
  getFirestore
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyARnWyFn7YUdrc2oxKUqWPxhi-ksL2QKsA",
  authDomain: "controle-pagamentos-a5496.firebaseapp.com",
  projectId: "controle-pagamentos-a5496",
  storageBucket: "controle-pagamentos-a5496.firebasestorage.app",
  messagingSenderId: "883206187416",
  appId: "1:883206187416:web:c9f6bf9319901e8ace23ed",
  measurementId: "G-5DBFGZLHSR"
};

// Aplicativo administrativo
const app =
  getApps().find(item => item.name === "[DEFAULT]") ||
  initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

// Aplicativo separado para solicitantes anônimos
const requesterApp =
  getApps().find(item => item.name === "PayControlRequester") ||
  initializeApp(firebaseConfig, "PayControlRequester");

export const requesterAuth = getAuth(requesterApp);
export const requesterDb = getFirestore(requesterApp);

export {
  signInWithEmailAndPassword,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updateEmail,
  updatePassword,
  updateProfile
};

export default app;
