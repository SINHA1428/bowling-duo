/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      keyframes: {
        popIn: {
          '0%': { transform: 'scale(0.6)', opacity: '0' },
          '70%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        shake: {
          '0%, 100%': { transform: 'translate(0, 0)' },
          '20%': { transform: 'translate(-6px, 4px)' },
          '40%': { transform: 'translate(6px, -4px)' },
          '60%': { transform: 'translate(-4px, -3px)' },
          '80%': { transform: 'translate(4px, 3px)' },
        },
      },
      animation: {
        popIn: 'popIn 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        shake: 'shake 0.4s ease-in-out',
      },
    },
  },
  plugins: [],
};
