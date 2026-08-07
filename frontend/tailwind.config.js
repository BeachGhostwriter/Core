/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // AMC brand palette — matches adrian-clements.com (#00A651 / #006338)
        brand: {
          50:  '#EAFBF3',
          100: '#CEF5E2',
          200: '#9EEAC7',
          300: '#67D9A6',
          400: '#2EC385',
          500: '#00B85C',
          600: '#00A651',
          700: '#006338',
          800: '#004D2C',
          900: '#00341C',
        },
        ink: '#1A1A1A',
        // Risk severity
        critical: { bg: '#fef2f2', text: '#991b1b', border: '#fca5a5' },
        high:     { bg: '#fff7ed', text: '#9a3412', border: '#fdba74' },
        medium:   { bg: '#fefce8', text: '#713f12', border: '#fde047' },
        low:      { bg: '#f0fdf4', text: '#14532d', border: '#86efac' },
      },
    },
  },
  plugins: [],
};
