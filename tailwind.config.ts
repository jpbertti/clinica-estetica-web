import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#2F5E46',
          50: '#F2F7F4',
          100: '#E9F0EC',
          500: '#2F5E46',
          600: '#264C39',
          700: '#1E3C2D',
        },
        accent: {
          DEFAULT: '#C7A36B',
          light: '#F0E6D2',
        },
        bg: {
          DEFAULT: '#F6F4EF',
          card: '#FAF9F6',
        },
        ink: {
          DEFAULT: '#2B2B2B',
          muted: '#6E8F7B',
          light: 'rgba(0,0,0,0.54)',
        },
        status: {
          error: '#B00020',
          'error-light': '#FDECEA',
          success: '#2F5E46',
          'success-light': '#E9F0EC',
          info: '#1976D2',
          'info-light': '#E3F2FD',
          warning: '#ED6C02',
          'warning-light': '#FFF4E5',
        },
        divider: '#E0E0E0',
        'soft-green': '#E9F0EC',
        'soft-gold': '#F0E6D2',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        lg: '15px',
        md: '12px',
      },
      boxShadow: {
        card: '0 2px 8px rgba(0,0,0,0.06)',
        elev: '0 4px 16px rgba(0,0,0,0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
