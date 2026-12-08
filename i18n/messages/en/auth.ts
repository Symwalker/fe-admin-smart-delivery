const auth = {
  // Brand panel beside every auth form (app/[locale]/(auth)/layout.tsx)
  brandPanel: {
    headline: "Run every delivery from one place",
    subtitle: "Orders, riders, vendors and settlements — live, in a single portal.",
    featureOrders: "Live order tracking",
    featureRiders: "Rider dispatch & fleet map",
    featureSettlements: "COD & vendor settlements",
  },

  // Login page
  login: {
    title: "Welcome back",
    subtitle: "Log in to your account",
    emailLabel: "Email",
    passwordLabel: "Password",
    orContinueWith: "Or continue with",
    submitButton: "Login",
    submittingButton: "Signing in...",
    noAccountText: "Don't have an account?",
    signupLink: "Sign up",
    forgotLink: "Forgot your password?",
    success: "Logged in",
    error: "Login failed",
    mobileOnlyTitle: "This account can't use the web portal",
    mobileOnlyDescription:
      "Rider and customer accounts work in the FoodGo mobile app. The web portal is for admins and vendors.",
  },

  // Signup page
  signup: {
    title: "Create an account",
    subtitle: "Sign up to get started",
    nameLabel: "Full Name",
    emailLabel: "Email",
    passwordLabel: "Password",
    submitButton: "Sign up",
    submittingButton: "Creating account...",
    hasAccountText: "Already have an account?",
    loginLink: "Log in",
    success: "Account created successfully",
    successDescription: "Your account has been created. Please log in.",
    error: "Signup failed",
  },

  // Forgot password page
  forgot: {
    title: "Forgot your password?",
    subtitle: "Enter your email address and we'll send you a link to reset your password",
    emailLabel: "Email",
    submitButton: "Send reset link",
    submittingButton: "Sending...",
    backToLogin: "Back to login",
    successMessage: "Reset link sent to your email",
  },

  // OTP page
  otp: {
    title: "Enter verification code",
    subtitle: "We've sent a verification code to your email",
    codeLabel: "Verification code",
    submitButton: "Verify",
    submittingButton: "Verifying...",
    resendButton: "Resend code",
    resendingButton: "Resending...",
    resendText: "Didn't receive the code?",
    backToLogin: "Back to login",
    verifiedMessage: "Verified successfully",
    verifiedDescription: "Your code has been verified successfully.",
    verificationFailed: "Verification failed",
    resendSuccess: "Code resent",
    resendSuccessDescription: "A new verification code has been sent to your email.",
    resendFailed: "Failed to resend code",
  },

  // Reset password page
  reset: {
    title: "Reset your password",
    subtitle: "Enter your new password",
    newPasswordLabel: "New password",
    confirmPasswordLabel: "Confirm password",
    submitButton: "Reset password",
    submittingButton: "Resetting...",
    successMessage: "Password reset successfully",
    backToLogin: "Back to login",
  },

  // Common validation messages
  validation: {
    emailRequired: "Email is required",
    emailInvalid: "Please enter a valid email address",
    passwordRequired: "Password is required",
    passwordMinLength: "Password must be at least 6 characters",
    passwordMismatch: "Passwords do not match",
    codeRequired: "Verification code is required",
    codeInvalid: "Invalid verification code",
    nameMin: "Name must be at least 2 characters",
  },

  // Common error messages
  errors: {
    loginFailed: "Login failed. Please check your credentials.",
    signupFailed: "Sign up failed. Please try again.",
    resetFailed: "Failed to send reset link. Please try again.",
    verificationFailed: "Verification failed. Please try again.",
    passwordResetFailed: "Password reset failed. Please try again.",
    networkError: "Network error. Please check your connection.",
    serverError: "Server error. Please try again later.",
  },

  // Auth buttons and navigation
  buttons: {
    login: "Login",
    signup: "Sign Up",
    getStarted: "Get Started",
    signIn: "Sign In",
    register: "Register",
    joinNow: "Join Now",
  },

  // Auth labels and tooltips
  labels: {
    loginToAccount: "Login to your account",
    createNewAccount: "Create a new account",
    welcomeBack: "Welcome back",
    joinUs: "Join us today",
  },
} as const;

export default auth;
export type AuthMessages = typeof auth;
