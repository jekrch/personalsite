module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      screens: {
        'xs': '480px',
      },
      colors: {
        'jk-teal': 'var(--jk-teal)',
        'jk-accent': 'var(--jk-accent)',
        'paper': 'rgb(var(--paper) / <alpha-value>)',
        'raised': 'rgb(var(--raised) / <alpha-value>)',
        'edge': 'var(--card-edge)',
        // the greys the site uses, so they can flip with the theme
        'gray': {
          200: 'rgb(var(--gray-200) / <alpha-value>)',
          300: 'rgb(var(--gray-300) / <alpha-value>)',
          400: 'rgb(var(--gray-400) / <alpha-value>)',
          500: 'rgb(var(--gray-500) / <alpha-value>)',
          600: 'rgb(var(--gray-600) / <alpha-value>)',
          800: 'rgb(var(--gray-800) / <alpha-value>)',
          900: 'rgb(var(--gray-900) / <alpha-value>)',
        },
        'zinc': {
          850: '#1f1f23', 
          950: '#0c0c0e',
        }
      },
      fontFamily: {
        sans: ['Helvetica', 'Arial', 'sans-serif'],
      },
      animation: {
        'pulse-teal': 'pulse-teal 2s infinite',
      },
       keyframes: {
        'pulse-teal': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(91, 133, 146, 0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(91, 133, 146, 0)' },
        }
      }
    },
  },
  variants: {
    extend: {},
  },
  plugins: [],
};