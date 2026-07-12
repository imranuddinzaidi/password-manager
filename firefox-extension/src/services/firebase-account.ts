import { initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { doc, getFirestore, runTransaction } from "firebase/firestore";

const app = initializeApp({ apiKey: "AIzaSyD4eAYYBgroNfRQSG86MNPe7XPJJEiIOTY", authDomain: "xoovault-password-manager.firebaseapp.com", projectId: "xoovault-password-manager", appId: "1:209691378062:web:e4c348b04578900958a4df" });
const auth = getAuth(app);
const firestore = getFirestore(app);
const normalize = (value: string) => { const username = value.trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username)) throw new Error("Username must be 3–32 characters."); return username; };

export async function signUpAccount(username: string, email: string, password: string): Promise<void> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const name = normalize(username); const userRef = doc(firestore, "profiles", credential.user.uid); const nameRef = doc(firestore, "usernames", name);
  await runTransaction(firestore, async tx => { if ((await tx.get(nameRef)).exists()) throw new Error("That username is already in use."); tx.set(nameRef, { uid: credential.user.uid }); tx.set(userRef, { uid: credential.user.uid, username: name, email: credential.user.email }); });
}
export async function signInAccount(email: string, password: string): Promise<void> { await signInWithEmailAndPassword(auth, email.trim(), password); }
