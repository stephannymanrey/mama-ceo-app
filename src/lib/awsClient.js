import { Amplify } from 'aws-amplify';
import { Hub } from 'aws-amplify/utils';
import {
  signIn, signUp, signOut, confirmSignUp,
  getCurrentUser, fetchAuthSession, resetPassword,
  updatePassword, confirmResetPassword, signInWithRedirect,
  fetchUserAttributes
} from 'aws-amplify/auth';

let amplifyConfigured = false;

try {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: 'us-east-1_ZvJgj7iG1',
        userPoolClientId: '5hjqj36u9oeud7cs8onj93d36j',
        loginWith: {
          oauth: {
            domain: 'us-east-1zvjgj7ig1.auth.us-east-1.amazoncognito.com',
            scopes: ['email', 'openid', 'profile'],
            redirectSignIn: ['https://mamaceoapp.co', 'https://www.mamaceoapp.co', 'https://staging.d304ma29h32fnw.amplifyapp.com', 'http://localhost:5173'],
            redirectSignOut: ['https://mamaceoapp.co', 'https://www.mamaceoapp.co', 'https://staging.d304ma29h32fnw.amplifyapp.com', 'http://localhost:5173'],
            responseType: 'code'
          }
        }
      }
    }
  });
  amplifyConfigured = true;
} catch (err) {
  console.warn('Amplify configuration warning:', err.message);
}

export const isAwsConfigured = amplifyConfigured;

export function onGoogleRedirectCallback(callback) {
  return Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signInWithRedirect') {
      callback();
    }
    if (payload.event === 'signInWithRedirect_failure') {
      console.error('Google sign-in failed:', payload.data);
    }
  });
}

export async function getAwsAuthToken() {
  try {
    const session = await fetchAuthSession();
    return session.tokens?.idToken?.toString() || session.tokens?.accessToken?.toString() || "";
  } catch {
    return "";
  }
}

export const awsAuth = {
  getSession: async () => {
    try {
      const user = await getCurrentUser();
      let fullName = user.username;
      let email = '';
      try {
        const session = await fetchAuthSession();
        const idToken = session.tokens?.idToken?.toString();
        if (idToken) {
          const payload = JSON.parse(atob(idToken.split('.')[1]));
          fullName = payload.name || payload.email || fullName;
          email = payload.email || '';
        }
      } catch {
        try {
          const attrs = await fetchUserAttributes();
          fullName = attrs.name || attrs.email || fullName;
          email = attrs.email || email;
        } catch {}
      }
      return { data: { session: { user: { id: user.userId, email, user_metadata: { full_name: fullName } } } }, error: null };
    } catch {
      return { data: { session: null }, error: null };
    }
  },

  onAuthStateChange: (callback) => {
    void callback;
    // Amplify Auth v6 does not expose the same app-level listener shape used here.
    return { data: { subscription: { unsubscribe: () => {} } } };
  },

  signInWithPassword: async ({ email, password }) => {
    if (!amplifyConfigured) {
      return { data: null, error: { message: 'Autenticación no disponible en este momento. Por favor, intenta más tarde.' } };
    }
    try {
      await signIn({ username: email, password });
      const user = await getCurrentUser();
      return { data: { user: { id: user.userId, email, user_metadata: { full_name: user.signInDetails?.loginId || email } } }, error: null };
    } catch (err) {
      return { data: null, error: { message: err.message || 'Error al iniciar sesión' } };
    }
  },

  signUp: async ({ email, password, options }) => {
    try {
      const userAttributes = { email, name: options?.data?.full_name || '' };
      if (options?.data?.whatsapp) userAttributes['custom:whatsapp'] = options.data.whatsapp;
      try {
        await signUp({ username: email, password, options: { userAttributes } });
      } catch (err) {
        // El User Pool de Cognito no tiene el atributo custom:whatsapp — sin
        // esto, cualquiera que escribiera su WhatsApp no podía registrarse.
        // Reintentamos sin él para no bloquear el registro.
        if (!userAttributes['custom:whatsapp'] || !/custom:whatsapp/i.test(err?.message || "")) throw err;
        delete userAttributes['custom:whatsapp'];
        await signUp({ username: email, password, options: { userAttributes } });
      }
      return { data: {}, error: null };
    } catch (err) {
      return { data: null, error: { message: err.message } };
    }
  },

  confirmSignUp: async ({ email, code }) => {
    try {
      await confirmSignUp({ username: email, confirmationCode: code });
      return { error: null };
    } catch (err) {
      return { error: { message: err.message } };
    }
  },

  signInWithGoogle: async () => {
    try {
      await signInWithRedirect({ provider: 'Google' });
    } catch (err) {
      console.error('Google sign-in error:', err);
    }
  },

  signOut: async () => {
    try {
      await signOut();
      return { error: null };
    } catch (err) {
      return { error: { message: err.message } };
    }
  },

  resetPasswordForEmail: async (email) => {
    try {
      await resetPassword({ username: email });
      return { error: null };
    } catch (err) {
      return { error: { message: err.message } };
    }
  },

  updateUser: async ({ oldPassword, password }) => {
    try {
      if (!oldPassword) return { error: { message: 'Se requiere la contraseña actual para cambiarla.' } };
      await updatePassword({ oldPassword, newPassword: password });
      return { error: null };
    } catch (err) {
      return { error: { message: err.message } };
    }
  }
};

export async function confirmAwsResetPassword({ email, code, newPassword }) {
  try {
    await confirmResetPassword({ username: email, confirmationCode: code, newPassword });
    return { error: null };
  } catch (err) {
    return { error: { message: err.message } };
  }
}
