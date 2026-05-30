export const AppColors = {
  primary: '#2F5E46',
  accent: '#C7A36B',
  background: '#F6F4EF',
  card: '#FAF9F6',
  white: '#FFFFFF',

  textPrimary: '#2B2B2B',
  textSecondary: '#6E8F7B',
  textLight: 'rgba(0,0,0,0.54)',

  error: '#B00020',
  errorLight: '#FDECEA',
  success: '#2F5E46',
  successLight: '#E9F0EC',
  info: '#1976D2',
  infoLight: '#E3F2FD',
  warning: '#ED6C02',
  warningLight: '#FFF4E5',
  divider: '#E0E0E0',
  shadow: 'rgba(0,0,0,0.12)',

  softGreen: '#E9F0EC',
  softGold: '#F0E6D2',
} as const;

export type AppColor = keyof typeof AppColors;
