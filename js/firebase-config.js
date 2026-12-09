export const firebaseConfig = {
  apiKey: "AIzaSyAg5IVqZYvp0U0_BXEjwQ5BrxQwIabbHUU",
  authDomain: "frendis-meeting.firebaseapp.com",
  projectId: "frendis-meeting",
  storageBucket: "frendis-meeting.firebasestorage.app",
  messagingSenderId: "1062872414246",
  appId: "1:1062872414246:web:831cbd0db9f76cd1c14ee7",
  measurementId: "G-EB0GD0XR1J",
};

export function hasFirebaseConfig() {
  const key = firebaseConfig?.apiKey || "";
  return Boolean(firebaseConfig?.projectId && key && !key.startsWith("YOUR_"));
}
