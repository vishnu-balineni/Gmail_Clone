# Full-Stack HRMS Mail Portal (Gmail Clone)

A professional mail management system built with **React** and **Spring Boot**, utilizing the **Gmail API** for secure, enterprise-grade email handling. This portal supports Google Workspace (G Suite) domains, making it ideal for corporate HR environments.

## 🚀 Features
* **OAuth2 Authentication:** Secure login via Google Identity.
* **Real-time Inbox:** Fetch and manage emails from Gmail/G-Suite.
* **Attachment Support:** Upload and download files directly through the portal.
* **Advanced Email Actions:** Reply, Forward, Archive, and Trash with a 5-second "Undo" safety net.
* **Search:** Snappy server-side search for large mailboxes.

## 🛠️ Tech Stack
* **Frontend:** React.js, CSS3 (Custom Styles), Axios.
* **Backend:** Spring Boot, Spring Security (OAuth2), Google Client Libraries.
* **Protocol:** REST API with JSON.

## 📁 Project Structure
* `/hrms-frontend`: React application (UI/UX).
* `/hrms-mail-portal`: Spring Boot application (API/Service layer).

## ⚙️ Setup Instructions

### Backend
1. Go to `hrms-mail-portal/src/main/resources/application.properties`.
2. Provide your **Google Client ID** and **Client Secret**.
3. Run `./mvnw spring-boot:run`.

### Frontend
1. Navigate to `/hrms-frontend`.
2. Run `npm install` to install dependencies.
3. Run `npm start` to launch the dashboard.
