import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Roboto"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      colors: {
        gm: {
          blue: '#1a73e8',
          blueHover: '#1557b0',
          blueSoft: '#e8f0fe',
          blueText: '#1967d2',
          green: '#137333',
          greenDark: '#0f5338',
          red: '#d93025',
          amber: '#e37400',
          ink: '#202124',
          inkSub: '#5f6368',
          border: '#dadce0',
          surface: '#f8f9fa',
          surfaceHover: '#f1f3f4',
        },
      },
      boxShadow: {
        'gm-search': '0 2px 4px rgba(0,0,0,0.2), 0 -1px 0px rgba(0,0,0,0.02)',
        'gm-chip': '0 1px 2px rgba(60,64,67,0.3), 0 1px 3px 1px rgba(60,64,67,0.15)',
        'gm-panel': '0 1px 2px rgba(60,64,67,0.3), 0 2px 6px 2px rgba(60,64,67,0.15)',
        'gm-fab': '0 1px 3px rgba(60,64,67,0.3), 0 4px 8px 3px rgba(60,64,67,0.15)',
      },
    },
  },
  plugins: [],
} satisfies Config;
