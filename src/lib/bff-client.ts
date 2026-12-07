import axios from 'axios';

/**
 * Client for the same-origin auth BFF (src/app/api/auth/*). Relative URLs, so requests stay on
 * the dashboard origin and carry its HttpOnly session cookies. No interceptors: a 401 from a
 * sign-in route is an answer for the form, not a reason to refresh.
 */
const bffClient = axios.create({
  baseURL: '',
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

export default bffClient;
