import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL;

const api = axios.create({
  baseURL: `${BASE_URL}/api`
});

api.interceptors.request.use(config => {
  const token = localStorage.getItem('civicToken');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export const imageUrl = path =>
  path ? `${BASE_URL}${path}` : '';

export default api;
