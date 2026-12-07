import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { APP_CONFIG } from '@/configs/app.config';
import { getAccessToken } from '@/lib/auth-client';
import { refreshAccessToken } from '@/lib/token-refresh';
import { isTrustedInternalOrigin } from '@/lib/api-fetch';

export const DEFAULT_REQUEST_TIMEOUT = 30000; // 30 seconds default
export const UPLOAD_REQUEST_TIMEOUT = 120000; // 2 minutes for file uploads

const axiosInstance = axios.create({
	baseURL: APP_CONFIG.API_BASE_URL,
	withCredentials: false,
	timeout: DEFAULT_REQUEST_TIMEOUT,
	headers: { 'Content-Type': 'application/json' },
});

axiosInstance.interceptors.request.use(
	(config: InternalAxiosRequestConfig) => {
		const token = getAccessToken();
		const targetUrl = config.url
			? config.baseURL && !config.url.startsWith('http://') && !config.url.startsWith('https://')
				? `${config.baseURL.replace(/\/$/, '')}/${config.url.replace(/^\//, '')}`
				: config.url
			: '';

		if (token && config.headers && isTrustedInternalOrigin(targetUrl)) {
			config.headers.Authorization = `Bearer ${token}`;
		}
		if (config.data instanceof FormData) {
			if (config.headers) {
				if (typeof config.headers.delete === 'function') {
					config.headers.delete('Content-Type');
				} else {
					delete config.headers['Content-Type'];
				}
			}
			// Automatically extend timeout for FormData uploads if not explicitly set
			if (config.timeout === DEFAULT_REQUEST_TIMEOUT || !config.timeout) {
				config.timeout = UPLOAD_REQUEST_TIMEOUT;
			}
		}
		return config;
	},
	(error) => Promise.reject(error),
);

axiosInstance.interceptors.response.use(
	(response) => response,
	async (error: AxiosError) => {
		const originalRequest = error.config as InternalAxiosRequestConfig & {
			_retry?: boolean;
		};

		const isAuthRoute =
			originalRequest?.url?.includes('/auth/login') ||
			originalRequest?.url?.includes('/auth/refresh-tokens');

		// 401 MFA_CODE_INVALID (admin authenticator reset, backend #118) or MFA_PASSWORD_INCORRECT
		// (turning 2FA on) means the user typed a wrong code or password, not that the session
		// ended: never refresh or retry it, since a retry would count a second wrong attempt towards
		// the account's own MFA lock.
		const errorCode = (error.response?.data as { code?: unknown } | undefined)?.code;
		const isWrongMfaCode = errorCode === 'MFA_CODE_INVALID' || errorCode === 'MFA_PASSWORD_INCORRECT';

		if (
			error.response?.status === 401 &&
			!originalRequest._retry &&
			!isAuthRoute &&
			!isWrongMfaCode
		) {
			originalRequest._retry = true;

			// If another tab or concurrent request already refreshed the token, retry immediately
			const currentAccessToken = getAccessToken();
			const requestAuth = originalRequest.headers?.Authorization as string | undefined;
			const requestToken = requestAuth?.replace(/^Bearer\s+/i, '');

			if (currentAccessToken && requestToken && currentAccessToken !== requestToken) {
				if (originalRequest.headers) {
					originalRequest.headers.Authorization = `Bearer ${currentAccessToken}`;
				}
				return axiosInstance(originalRequest);
			}

			try {
				const newAccessToken = await refreshAccessToken();
				if (originalRequest.headers) {
					originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
				}
				return axiosInstance(originalRequest);
			} catch (refreshError) {
				return Promise.reject(refreshError);
			}
		}

		if (error.code === 'ECONNABORTED' || error.message?.toLowerCase().includes('timeout')) {
			error.message = 'Request timed out. Please check your internet connection and try again.';
		}

		return Promise.reject(error);
	},
);

export default axiosInstance;
