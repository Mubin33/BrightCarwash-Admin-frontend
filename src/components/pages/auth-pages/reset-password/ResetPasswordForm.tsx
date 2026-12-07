'use client';
import { getPasswordValidationError } from "@/configs/auth.config";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { HARD_LOCKED_MESSAGE, isHardLocked, resetPassword } from '@/services/auth.service';
import { Button } from '@/components/ui/Button';
import { toast } from 'react-toastify';
import type { TwoFactorErrorData } from '@/types/auth';
import {
	ENROLLMENT_REQUIRED_MESSAGE,
	clearResetSession,
	isEnrollmentRequiredError,
} from '@/lib/reset-session';

export function ResetPasswordForm() {
	const router = useRouter();
	const [email] = useState(() => {
		if (typeof window === 'undefined') return '';
		const stored = sessionStorage.getItem('resetEmail');
		if (!stored) router.push('/forgot-password');
		return stored || '';
	});
	const [otp] = useState(() => {
		if (typeof window === 'undefined') return '';
		const stored = sessionStorage.getItem('verifiedOtp');
		if (!stored) router.push('/forgot-password');
		return stored || '';
	});
	const [needsMfa, setNeedsMfa] = useState(() => {
		if (typeof window === 'undefined') return false;
		return sessionStorage.getItem('resetMfaRequired') === 'true';
	});
	const [mfaCode, setMfaCode] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');
	const [showNew, setShowNew] = useState(false);
	const [showConfirm, setShowConfirm] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (blockedMessage) return;
		const passwordError = getPasswordValidationError(newPassword);
		if (passwordError) {
			toast.error(passwordError);
			return;
		}
		if (newPassword !== confirmPassword) {
			toast.error('Passwords do not match');
			return;
		}
		if (!email || !otp) {
			toast.error('Session expired. Please try again.');
			router.push('/forgot-password');
			return;
		}
		if (needsMfa && !mfaCode.trim()) {
			toast.error('Please enter your authenticator or recovery code');
			return;
		}
		setIsSubmitting(true);
		try {
			await resetPassword({
				email,
				otp,
				new_password: newPassword,
				...(needsMfa ? { mfa_code: mfaCode.trim() } : {}),
			});
			toast.success('Password reset successfully');
			clearResetSession();
			router.push('/login');
		} catch (err) {
			const error = err as {
				response?: {
					status?: number;
					data?: TwoFactorErrorData;
				};
				message?: string;
			};
			const errCode = error?.response?.data?.code;
			if (isEnrollmentRequiredError(err)) {
				// The emailed code cannot be used: the account must enroll an authenticator first
				clearResetSession();
				setBlockedMessage(ENROLLMENT_REQUIRED_MESSAGE);
				return;
			}
			if (isHardLocked(err)) {
				// 423: no retry until an administrator resets the authenticator
				clearResetSession();
				setBlockedMessage(HARD_LOCKED_MESSAGE);
				return;
			}
			if (errCode === 'MFA_CODE_REQUIRED') {
				setNeedsMfa(true);
				toast.error('Authenticator code is required for your account. Please enter it below.');
				return;
			}
			const rawMsg = error?.response?.data?.message;
			const message = Array.isArray(rawMsg)
				? rawMsg.join(', ')
				: rawMsg || error?.message || 'Reset failed';
			toast.error(message);
		} finally {
			setIsSubmitting(false);
		}
	}

	return (
		<form onSubmit={handleSubmit} className='flex flex-col gap-6 w-full'>
			{blockedMessage && (
				<div
					role='alert'
					className='w-full p-3 bg-[#FF4345]/20 border border-[#FF4345] rounded-lg text-[#FF7A7C] font-inter text-sm text-center'
				>
					{blockedMessage}
				</div>
			)}

			{needsMfa && (
				<div>
					<label
						htmlFor='mfaCode'
						className='block text-sm font-medium text-[#E9E9EA] mb-2'
					>
						Authenticator or Recovery Code
					</label>
					<input
						id='mfaCode'
						type='text'
						value={mfaCode}
						onChange={(e) => setMfaCode(e.target.value)}
						autoComplete='one-time-code'
						inputMode='text'
						required
						placeholder='Enter 6-digit code or recovery code'
						className='w-full px-4 py-4 bg-white/[0.12] border border-white/20 rounded-lg text-white placeholder-[#777980] font-mono text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all'
					/>
					<p className='text-xs text-muted-on-dark mt-1.5'>
						Staff accounts require a 6-digit authenticator code or single-use recovery code.
					</p>
				</div>
			)}

			<div>
				<label
					htmlFor='newPassword'
					className='block text-sm font-medium text-[#E9E9EA] mb-2'
				>
					New Password
				</label>
				<div className="relative">
					<input
						id='newPassword'
						type={showNew ? "text" : "password"}
						value={newPassword}
						onChange={(e) => setNewPassword(e.target.value)}
						required
						minLength={8}
						placeholder='Min 8 characters'
						className='w-full px-4 py-4 pr-11 bg-white/[0.12] border border-white/20 rounded-lg text-white placeholder-[#777980] font-inter text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all'
					/>
					<button
						type="button"
						onClick={() => setShowNew(!showNew)}
						className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-on-dark hover:text-white transition-colors"
						aria-label={showNew ? "Hide password" : "Show password"}
						aria-pressed={showNew}
					>
						{showNew ? <EyeOff size={18} /> : <Eye size={18} />}
					</button>
				</div>
			</div>

			<div>
				<label
					htmlFor='confirmPassword'
					className='block text-sm font-medium text-[#E9E9EA] mb-2'
				>
					Confirm Password
				</label>
				<div className="relative">
					<input
						id='confirmPassword'
						type={showConfirm ? "text" : "password"}
						value={confirmPassword}
						onChange={(e) => setConfirmPassword(e.target.value)}
						required
						placeholder='Re-enter password'
						className='w-full px-4 py-4 pr-11 bg-white/[0.12] border border-white/20 rounded-lg text-white placeholder-[#777980] font-inter text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all'
					/>
					<button
						type="button"
						onClick={() => setShowConfirm(!showConfirm)}
						className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-on-dark hover:text-white transition-colors"
						aria-label={showConfirm ? "Hide password" : "Show password"}
						aria-pressed={showConfirm}
					>
						{showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
					</button>
				</div>
			</div>

			<Button
				type='submit'
				isLoading={isSubmitting}
				loadingText='Resetting...'
				disabled={isSubmitting || blockedMessage !== null}
				className='w-full py-4 px-5 justify-center items-center gap-2 rounded-xl bg-[#0098E8] text-white font-inter text-base font-medium hover:bg-[#0088D8] transition-all disabled:opacity-50 disabled:cursor-not-allowed'
			>
				Reset Password
			</Button>

			<p className='text-center'>
				<a
					href='/login'
					className='text-[#E9E9EA] font-inter text-sm hover:text-white transition-colors'
				>
					Back to login
				</a>
			</p>
		</form>
	);
}
