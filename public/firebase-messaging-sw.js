/* eslint-disable no-undef */
// Service workers CANNOT use ES modules - must use importScripts with compat versions
importScripts("https://www.gstatic.com/firebasejs/10.14.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.0/firebase-messaging-compat.js");

// Use SAME config as client — FoodGo project (foodgo-7453c), switched 2026-08-06
const firebaseConfig = {
  apiKey: "AIzaSyD_B-pdFAcGe8TAxFxalhq2_kB-doex-ZU",
  authDomain: "foodgo-7453c.firebaseapp.com",
  projectId: "foodgo-7453c",
  storageBucket: "foodgo-7453c.firebasestorage.app",
  messagingSenderId: "408324968716",
  appId: "1:408324968716:web:9bfe8d6ced7db2e1517929",
  measurementId: "G-3L48G6SDDQ",
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log("🔔 BACKGROUND MESSAGE:", payload);

  const notificationTitle = payload.notification?.title || "New Notification";
  const notificationOptions = {
    body: payload.notification?.body || "",
    icon: payload.notification?.icon || "/placeholder-logo.png",
    image: payload.notification?.image,
    badge: "/placeholder-logo.png",
    data: payload.data || {},
    tag: payload.fcmMessageId || "default-tag",
    requireInteraction: false,
  };

  return self.registration.showNotification(notificationTitle, notificationOptions);
});

// Handle notification click
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Check if app is already open
      for (const client of clientList) {
        if (client.url.includes(url) && "focus" in client) {
          return client.focus();
        }
      }
      // Open new window
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});

console.log("[firebase-messaging-sw.js] ✅ Service worker ready");
