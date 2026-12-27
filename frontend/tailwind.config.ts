import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-space-grotesk)', 'var(--font-inter)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['var(--font-inter)', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['var(--font-ibm-plex-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        canvas: '#F3F6F4',
        surface: '#FFFFFF',
        subtle: '#EAF0EC',
        sage: '#E3EDE7',
        line: '#DCE4DF',
        ink: '#0D1B14',
        'ink-secondary': '#475569',
        'ink-muted': '#64748B',
        brand: {
          DEFAULT: '#0F5132',
          hover: '#15803D',
          soft: '#E6F2EB',
          border: '#B7D4C3',
        },
        limechip: {
          DEFAULT: '#D9F99D',
          text: '#143D29',
        },
        veg: {
          DEFAULT: '#15803D',
          soft: '#ECFDF3',
          border: '#BBF7D0',
        },
        alert: {
          DEFAULT: '#BE123C',
          soft: '#FFF1F2',
          border: '#FECDD3',
        },
        amberwarn: {
          DEFAULT: '#B45309',
          soft: '#FFFBEB',
          border: '#FDE68A',
        },
      },
      boxShadow: {
        panel: '0 1px 2px rgba(13, 27, 20, 0.04)',
        drawer: '-8px 0 32px rgba(13, 27, 20, 0.12)',
      },
    },
  },
  plugins: [],
};

export default config;
