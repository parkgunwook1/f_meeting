import { hasFirebaseConfig } from "./firebase-config.js";

const DEMO_UID_KEY = "meetday-demo-uid";
const FIREBASE_VERSION = "11.9.1";

let servicesPromise;

export function isDemo() {
  return !hasFirebaseConfig();
}

export async function ensureUser() {
  if (isDemo()) {
    let uid = localStorage.getItem(DEMO_UID_KEY);
    if (!uid) {
      uid = crypto.randomUUID();
      localStorage.setItem(DEMO_UID_KEY, uid);
    }
    return { uid };
  }
  const fx = await firebaseServices();
  return new Promise((resolve, reject) => {
    const stop = fx.onAuthStateChanged(fx.auth, async (user) => {
      stop();
      try {
        if (user) resolve(user);
        else resolve(await fx.signInAnonymously(fx.auth));
      } catch (error) {
        reject(error);
      }
    }, reject);
  });
}

export function firebaseServices() {
  if (!servicesPromise) servicesPromise = loadServices();
  return servicesPromise;
}

async function loadServices() {
  const [{ initializeApp }, authMod, fsMod, { firebaseConfig }] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`),
    import("./firebase-config.js"),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = authMod.initializeAuth(app, { persistence: authMod.browserLocalPersistence });
  const db = fsMod.getFirestore(app);
  return {
    auth,
    db,
    onAuthStateChanged: authMod.onAuthStateChanged,
    signInAnonymously: authMod.signInAnonymously,
    doc: fsMod.doc,
    collection: fsMod.collection,
    getDoc: fsMod.getDoc,
    getDocs: fsMod.getDocs,
    setDoc: fsMod.setDoc,
    updateDoc: fsMod.updateDoc,
    deleteDoc: fsMod.deleteDoc,
    onSnapshot: fsMod.onSnapshot,
    runTransaction: fsMod.runTransaction,
    serverTimestamp: fsMod.serverTimestamp,
  };
}
