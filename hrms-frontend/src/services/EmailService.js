import axios from 'axios';

const BASE_URL = "http://localhost:8080/api/mail";

/**
 * Fetches emails from the Spring Boot backend.
 */
export const fetchEmails = (pageToken = "", query = "", folder = "INBOX") => {
    return axios.get(`${BASE_URL}/live`, {
        params: {
            pageToken: pageToken,
            q: query,
            folder: folder
        },
        withCredentials: true 
    });
};

/**
 * Sends email.
 * Supports both standard JSON payloads and FormData (for attachments).
 */
export const sendEmail = (payload) => {
    // Check if the payload is FormData (used for attachments)
    const isFormData = payload instanceof FormData;

    return axios.post(`${BASE_URL}/send`, payload, {
        headers: {
            // If FormData, we let the browser set the Content-Type with boundary automatically.
            // If standard object, we use application/json as before.
            'Content-Type': isFormData ? undefined : 'application/json'
        },
        withCredentials: true 
    });
};

export const trashEmail = (id) => {
    return axios.post(`${BASE_URL}/trash/${id}`, {}, {
        withCredentials: true 
    });
};

export const archiveEmail = (id) => {
    return axios.post(`${BASE_URL}/archive/${id}`, {}, { withCredentials: true });
};

export const unarchiveEmail = (id) => {
    return axios.post(`${BASE_URL}/unarchive/${id}`, {}, { withCredentials: true });
};