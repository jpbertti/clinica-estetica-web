import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Degradês em OKLCH (DESIGN.md › Degradês): a mistura não passa por cinza no meio.
      backgroundImage: {
        'gradient-to-t': 'linear-gradient(to top in oklch, var(--tw-gradient-stops))',
        'gradient-to-tr': 'linear-gradient(to top right in oklch, var(--tw-gradient-stops))',
        'gradient-to-r': 'linear-gradient(to right in oklch, var(--tw-gradient-stops))',
        'gradient-to-br': 'linear-gradient(to bottom right in oklch, var(--tw-gradient-stops))',
        'gradient-to-b': 'linear-gradient(to bottom in oklch, var(--tw-gradient-stops))',
        'gradient-to-bl': 'linear-gradient(to bottom left in oklch, var(--tw-gradient-stops))',
        'gradient-to-l': 'linear-gradient(to left in oklch, var(--tw-gradient-stops))',
        'gradient-to-tl': 'linear-gradient(to top left in oklch, var(--tw-gradient-stops))',
      },
      // Paleta em OKLCH (DESIGN.md › Cores): cada família tem matiz (--*-h) e croma (--*-c)
      // em src/index.css; os tons mudam só a luminosidade. `<alpha-value>` mantém
      // os modificadores de transparência (`bg-primary/10`).
      colors: {
        primary: {
          DEFAULT: 'oklch(44.1% var(--green-c) var(--green-h) / <alpha-value>)',
          50: 'oklch(97.2% calc(var(--green-c) * 0.1) var(--green-h) / <alpha-value>)',
          100: 'oklch(94.9% calc(var(--green-c) * 0.14) var(--green-h) / <alpha-value>)',
          500: 'oklch(44.1% var(--green-c) var(--green-h) / <alpha-value>)',
          600: 'oklch(38.2% calc(var(--green-c) * 0.83) var(--green-h) / <alpha-value>)',
          700: 'oklch(32.8% calc(var(--green-c) * 0.68) var(--green-h) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'oklch(73.5% var(--gold-c) var(--gold-h) / <alpha-value>)',
          light: 'oklch(92.8% calc(var(--gold-c) * 0.34) var(--gold-h) / <alpha-value>)',
          // Dourado para texto sobre fundo claro (contraste 4,5:1 no creme).
          ink: 'oklch(54.6% calc(var(--gold-c) * 0.9) var(--gold-h) / <alpha-value>)',
        },
        bg: {
          DEFAULT: 'oklch(96.7% var(--cream-c) var(--cream-h) / <alpha-value>)',
          // Cartão branco em todo o app, sobre o fundo creme da página (DESIGN.md › Fundo dos cartões).
          card: 'oklch(100% 0 0 / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'oklch(28.9% 0 0 / <alpha-value>)',
          muted: 'oklch(61.9% calc(var(--green-c) * 0.73) var(--green-h) / <alpha-value>)',
          light: 'oklch(0% 0 0 / calc(0.54 * <alpha-value>))',
        },
        status: {
          error: 'oklch(47.8% var(--red-c) var(--red-h) / <alpha-value>)',
          'error-light': 'oklch(95.6% calc(var(--red-c) * 0.1) var(--red-h) / <alpha-value>)',
          success: 'oklch(44.1% var(--green-c) var(--green-h) / <alpha-value>)',
          'success-light': 'oklch(94.9% calc(var(--green-c) * 0.14) var(--green-h) / <alpha-value>)',
          // Informação: azul-ardósia, calmo, ao lado do verde e do dourado.
          info: 'oklch(46% var(--blue-c) var(--blue-h) / <alpha-value>)',
          'info-light': 'oklch(94.8% calc(var(--blue-c) * 0.14) var(--blue-h) / <alpha-value>)',
          // Aviso: âmbar escuro (contraste 5:1 no branco), no lugar do laranja forte.
          warning: 'oklch(53.2% var(--amber-c) var(--amber-h) / <alpha-value>)',
          // O fundo claro do aviso puxa para o creme (+17° de matiz), como era antes.
          'warning-light': 'oklch(96.2% calc(var(--amber-c) * 0.21) calc(var(--amber-h) + 17) / <alpha-value>)',
        },
        // Borda transparente (DESIGN.md › Bordas): 12% de preto, combina com qualquer fundo.
        divider: 'rgb(0 0 0 / calc(0.12 * <alpha-value>))',
        'soft-green': 'oklch(94.9% calc(var(--green-c) * 0.14) var(--green-h) / <alpha-value>)',
        'soft-gold': 'oklch(92.8% calc(var(--gold-c) * 0.34) var(--gold-h) / <alpha-value>)',
      },
      // `text-accent` (texto) usa o ouro envelhecido; fundos, bordas e ícones
      // continuam no #C7A36B. Sobre fundo escuro, use `text-accent-bright`.
      textColor: {
        accent: {
          DEFAULT: 'oklch(54.6% calc(var(--gold-c) * 0.9) var(--gold-h) / <alpha-value>)',
          light: 'oklch(92.8% calc(var(--gold-c) * 0.34) var(--gold-h) / <alpha-value>)',
          ink: 'oklch(54.6% calc(var(--gold-c) * 0.9) var(--gold-h) / <alpha-value>)',
          bright: 'oklch(73.5% var(--gold-c) var(--gold-h) / <alpha-value>)',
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
