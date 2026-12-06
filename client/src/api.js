
import axios from 'axios';

// Use the deployed backend URL when available.
// Otherwise, use localhost for local development.
const BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Create the Axios instance.
const api = axios.create({
  baseURL: `${BASE_URL}/api`
});

// Automatically attach the logged-in user's token.
api.interceptors.request.use(config => {
  const token = localStorage.getItem('civicToken');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Convert uploaded image paths into complete URLs.
export const imageUrl = path =>
  path ? `${BASE_URL}${path}` : '';

export default api;
