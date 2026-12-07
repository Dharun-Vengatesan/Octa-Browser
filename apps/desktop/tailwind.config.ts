import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        octa: {
          bg: 'var(--octa-bg)',
          surface: 'var(--octa-surface)',
          elevated: 'var(--octa-elevated)',
          border: 'var(--octa-border)',
          text: 'var(--octa-text)',
          muted: 'var(--octa-muted)',
          accent: 'var(--octa-accent)',
          accentSoft: 'var(--octa-accent-soft)',
          teal: 'var(--octa-teal)',
          warning: 'var(--octa-warning)',
          danger: 'var(--octa-danger)'
        }
      },
      fontFamily: {
        sans: ['"Segoe UI Variable"', '"Segoe UI"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"Cascadia Code"', '"JetBrains Mono"', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
};

export default config;
