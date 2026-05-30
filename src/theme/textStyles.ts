import { AppColors } from './colors';

export const AppTextStyles = {
  interSub: {
    fontFamily: 'Inter',
    fontSize: 9,
    fontWeight: 400,
    letterSpacing: 3,
    color: AppColors.accent,
  },
  playfairTitle: {
    fontFamily: 'Playfair Display',
    fontSize: 20,
    fontWeight: 600,
    color: AppColors.primary,
  },
} as const;
