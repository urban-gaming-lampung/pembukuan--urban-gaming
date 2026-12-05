/** @type {import('tailwindcss').Config} */
// URBAN Design System — nilai token ada di src/index.css (:root & .dark), dokumentasi di src/ui/DESIGN.md.
import plugin from 'tailwindcss/plugin';
const rgb = (v) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
        ],
        display: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          '"SF Mono"',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        canvas: rgb('--ui-canvas'),
        surface: {
          DEFAULT: rgb('--ui-surface'),
          2: rgb('--ui-surface-2'),
          elevated: rgb('--ui-surface-elevated'),
        },
        chrome: 'var(--ui-chrome)',
        fill: 'var(--ui-fill)',
        label: { DEFAULT: rgb('--ui-label'), 2: rgb('--ui-label-2'), 3: rgb('--ui-label-3') },
        sep: { DEFAULT: 'var(--ui-sep)', opaque: 'var(--ui-sep-opaque)' },
        edge: 'var(--ui-edge)',
        positive: rgb('--ui-positive'),
        negative: rgb('--ui-negative'),
        warning: rgb('--ui-warning'),
        tint: rgb('--ui-tint'),
        action: { DEFAULT: rgb('--ui-action'), label: rgb('--ui-action-label') },
      },
      // Ukuran dari variabel CSS: iOS 27 di HP/tablet, macOS 27 di desktop beta (lihat src/index.css)
      fontSize: {
        display: ['var(--fs-display)', { lineHeight: 'var(--lh-display)', letterSpacing: '-0.02em', fontWeight: '700' }],
        title1: ['var(--fs-title1)', { lineHeight: 'var(--lh-title1)', letterSpacing: '-0.018em', fontWeight: '700' }],
        title2: ['var(--fs-title2)', { lineHeight: 'var(--lh-title2)', letterSpacing: '-0.014em', fontWeight: '700' }],
        title3: ['var(--fs-title3)', { lineHeight: 'var(--lh-title3)', letterSpacing: '-0.012em', fontWeight: '600' }],
        headline: ['var(--fs-headline)', { lineHeight: 'var(--lh-headline)', letterSpacing: '-0.01em', fontWeight: '600' }],
        body: ['var(--fs-body)', { lineHeight: 'var(--lh-body)', letterSpacing: '-0.01em' }],
        callout: ['var(--fs-callout)', { lineHeight: 'var(--lh-callout)', letterSpacing: '-0.006em' }],
        subhead: ['var(--fs-subhead)', { lineHeight: 'var(--lh-subhead)', letterSpacing: '-0.004em' }],
        footnote: ['var(--fs-footnote)', { lineHeight: 'var(--lh-footnote)' }],
        caption: ['var(--fs-caption)', { lineHeight: 'var(--lh-caption)' }],
        caption2: ['var(--fs-caption2)', { lineHeight: 'var(--lh-caption2)', letterSpacing: '0.006em', fontWeight: '500' }],
      },
      borderRadius: {
        sheet: '34px',
        card: '26px',
        tile: '16px',
        field: '12px',
        control: '10px',
        icon: '8px',
      },
      boxShadow: {
        card: '0 8px 28px rgba(0, 0, 0, 0.045), 0 1px 3px rgba(0, 0, 0, 0.03)',
        float: '0 18px 42px rgba(0, 0, 0, 0.16), 0 2px 10px rgba(0, 0, 0, 0.06)',
      },
    },
  },
  plugins: [
    // Varian platform: phone: / tablet: (perangkat) dan desk: (tampilan macOS 27 beta)
    plugin(({ addVariant }) => {
      addVariant('phone', '[data-device="phone"] &');
      addVariant('tablet', '[data-device="tablet"] &');
      addVariant('desk', '[data-platform="mac"] &');
    }),
  ],
}
