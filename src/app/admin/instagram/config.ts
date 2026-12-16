import { REDIRECT_PATH } from '@/lib/instagram';

export const STATE_COOKIE = 'popcrash_ig_state';
// Endereço de volta do login do Instagram. Tem que ser igual ao cadastrado no app da Meta.
export const redirectUri = () => process.env.INSTAGRAM_REDIRECT_URI || `https://backoffice.popcrash.com.br${REDIRECT_PATH}`;
