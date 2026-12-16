/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#ffffff',
        'canvas-soft': '#fafafa',
        'canvas-elevated': '#f5f5f5',
        ink: {
          primary: '#171717',
          secondary: '#4d4d4d',
          muted: '#737373',
        },
        hairline: '#ebebeb',
        accent: {
          primary: '#0070f3',
          focal: '#bf4520',
        },
      },
      fontFamily: {
        sans: ['Geist', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Geist Mono', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
}
