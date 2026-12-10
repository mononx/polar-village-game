/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Noto Serif TC"', '"Songti TC"', '"PMingLiU"', 'Georgia', 'serif'],
        sans: ['"Noto Sans TC"', '-apple-system', 'BlinkMacSystemFont', '"PingFang TC"', '"Microsoft JhengHei"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        pine: {
          950: '#06130e',
          900: '#091b15',
          850: '#0d241c',
          800: '#123026',
          700: '#1c4437',
          600: '#275948',
        },
        gold: {
          100: '#fbf2d5',
          200: '#f7e5b4',
          300: '#f0d388',
          400: '#dfb860',
          500: '#c89b44',
          600: '#9e762c',
        },
        crimson: {
          700: '#8d192c',
          800: '#6d1020',
          900: '#490914',
        },
        navy: {
          700: '#184680',
          800: '#0e2d56',
          900: '#091d39',
        },
      },
    },
  },
  plugins: [],
};
