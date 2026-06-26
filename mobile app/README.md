# FHSS Connect — University Resource & Attendance Ecosystem 📱

[![React Native](https://img.shields.io/badge/React_Native-v0.74+-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo-Supported-000000?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev/)
[![Firebase](https://img.shields.io/badge/Firebase-Backend-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)

An advanced, role-based mobile application engineered for the **Faculty of Humanities and Social Sciences (FHSS) at the University of Sri Jayewardenepura, Sri Lanka**. This system completely modernizes academic scheduling, venue reservations, and lecture attendance tracking, replacing slow, paper-based legacy administrative processes.

---

## 📸 Application Dashboard

| 📱 FHSS Connect Live Demo | 📝 Project Specifications & Architecture |
| :---: | :--- |
| <video src="https://github.com/user-attachments/assets/fe830ca4-1506-4640-b526-4e4fcebafcc1" width="260" autoplay loop muted playsinline></video> | **System Overview**<br>A robust cross-platform ecosystem designed dynamically for students and faculty lecturers to manage resources in real time.<br><br>🛡️ **Core Innovation: Three-Factor Verification**<br>• **Dynamic TOTP Token:** Uses a regenerating 30-second QR token to prevent static sheet copying.<br>• **GPS Geofencing:** Validates student coordinates within a strict 100-meter radius of the designated lecture hall.<br>• **Hardware Device ID Locking:** Binds a student profile to a single device ID to eliminate multi-student proxy logins.<br><br>💡 **Key Features**<br>• **Dual Role Workflows:** Tailored user interfaces for Students (Timetables, Resource Booking, QR Check-in) and Lecturers (Dynamic Rescheduling, Live Attendance Rosters).<br>• **UI/UX Design:** Modern, card-based interface reflecting the official university palette with integrated Cloudinary media hosting.<br><br>🛠️ **Tech Stack:** `React Native`, `Expo`, `Firebase Auth & Firestore`, `Cloudinary`, `Expo Push Notifications`, `Expo Location` |

---

## 🤖 AI Development Tooling & Lifecycle Acceleration

To optimize the engineering lifecycle, maintain codebase scalability, and accelerate debugging phases, development was complemented by modern AI assistants:
* **GitHub Copilot:** Utilized for smart inline autocompletion, boilerplate routing generation, dynamic styling configurations, and structural optimization of Firebase Firestore queries.
* **Antigravity:** Leveraged as an advanced AI development utility for workspace-wide contextual reasoning, optimizing complex logical workflows, and refining the dynamic geolocation calculation formulas.

---

## 🛡️ Core Innovation: Three-Factor Anti-Proxy Verification

To eliminate "proxy attendance" (where students sign sheets for absent peers) in large university classes, this system enforces a strict **three-factor validation** engine:

1. **Something the User Has (Dynamic TOTP Token):** The lecturer's screen projects a dynamic QR code containing a Time-based One-Time Password (TOTP) that regenerates and expires every 30 seconds.
2. **Somewhere the User Is (Geofencing):** Device GPS coordinates are calculated upon scanning. Check-ins are permitted only if the student is physically within a **100-meter radius** of the designated hall's coordinates.
3. **Something the User Uses (Hardware ID Locking):** The app locks the student’s profile to their unique **Mobile Device ID** on registration, blocking single-device multi-student proxy logins.

---

## 📱 App Features & Role Workflows

The application adapts dynamically based on the logged-in user’s access clearance:

### 👨‍🎓 For Students
* **Personal Timetable Management:** Real-time class schedule filtered by department, year of study, and registered courses with live rescheduling notifications.
* **Hall Discovery Hub:** Browse and filter physical venues by capacity and amenities (e.g., A/C, multimedia, sound systems).
* **Interactive Booking Requests:** Direct scheduling requests with a visual calendar displaying slots in color-coded blocks (**Green** for Available, **Yellow** for Pending, **Red** for Booked).

### 👨‍🏫 For Lecturers
* **Dynamic Lecture Management:** Create, cancel, or reschedule lecture sessions and dynamically allocate empty halls.
* **Attendance Session Initialization:** Instant generation of secure, time-locked TOTP QR codes.
* **Live Roster Tracking:** Monitor active student check-ins in real-time with comprehensive percentage summaries.

---

## 🛠️ Technical Stack

* **Frontend Framework:** `React Native` with `Expo` (Native rendering across Android & iOS)
* **Navigation Architecture:** `React Navigation` (Nested Stack and Tab layout)
* **Backend Utilities:** * *Firebase Authentication:* Secure role management and access rules.
  * *Cloud Firestore:* High-speed NoSQL database syncing live schedules and bookings.
  * *Expo Push Notifications:* Real-time user alert distribution.
* **Cloud Infrastructure:** `Cloudinary` (Optimized, lightweight content caching for hall assets)
* **Device Access APIs:** `Expo Location` & `Expo Sensors` (High-accuracy geofencing calculations)

---

## 🎨 UI/UX Design Philosophy

The interface follows a clean, minimalist, **card-based system** utilizing a professional visual palette tailored to the university identity:
* **Primary Theme:** Deep Navy Blue and Crisp White.
* **Components:** Custom navigation headers, high-resolution location cards, responsive calendar grid matrices, and instant scanner status overlay masks.

---

## 🚀 Local Setup & Installation

Follow these steps to run the project locally on your machine:

1. **Clone the Repository:**
```bash
   git clone [https://github.com/DMadushanka/unihbooking-Invite.git](https://github.com/DMadushanka/unihbooking-Invite.git)
   cd unihbooking-Invite
