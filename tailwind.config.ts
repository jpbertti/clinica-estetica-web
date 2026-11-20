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
          // Dourado para texto sobre fundo claro (contraste 4,5:1 no creme).
          ink: '#8A6A3B',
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
          // Informação: azul-ardósia, calmo, ao lado do verde e do dourado.
          info: '#2F5D7C',
          'info-light': '#E8EFF4',
          // Aviso: âmbar escuro (contraste 5:1 no branco), no lugar do laranja forte.
          warning: '#9A5B13',
          'warning-light': '#FBF1E1',
        },
        divider: '#E0E0E0',
        'soft-green': '#E9F0EC',
        'soft-gold': '#F0E6D2',
      },
      // `text-accent` (texto) usa o ouro envelhecido; fundos, bordas e ícones
      // continuam no #C7A36B. Sobre fundo escuro, use `text-accent-bright`.
      textColor: {
        accent: {
          DEFAULT: '#8A6A3B',
          light: '#F0E6D2',
          ink: '#8A6A3B',
          bright: '#C7A36B',
        },
      },
      // Movimento (DESIGN.md): uma curva e três durações.
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.2, 0, 0, 1)',
        brand: 'cubic-bezier(0.2, 0, 0, 1)',
        exit: 'cubic-bezier(0.3, 0, 1, 1)',
      },
      transitionDuration: {
        DEFAULT: '150ms',
        fast: '150ms',
        base: '250ms',
        slow: '400ms',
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
        // Barra inferior fixa (sombra para cima).
        nav: '0 -4px 16px rgba(0,0,0,0.05)',
      },
    },
  },
  plugins: [],
};

export default config;
