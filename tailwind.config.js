/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 700: '#1d4370', 800: '#12305a', 900: '#0b1f3a' },
      },
    },
  },
  plugins: [],
};
