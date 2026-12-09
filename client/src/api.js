
import axios from 'axios';

// Backend URL
const BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Axios API instance
const api = axios.create({
  baseURL: `${BASE_URL}/api`
});

// Attach JWT token automatically
api.interceptors.request.use(config => {
  const token = localStorage.getItem('civicToken');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Convert image paths into complete URLs
export const imageUrl = path => {
  if (!path) return '';

  // Cloudinary images already have complete URLs
  if (path.startsWith('http')) return path;

  // Older locally stored images
  return `${BASE_URL}${path}`;
};

export default api;
