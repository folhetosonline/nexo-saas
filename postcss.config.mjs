// Tailwind v4 só processa arquivos que fazem @import "tailwindcss" (o HUD geoespacial); globals.css segue como CSS puro.
export default { plugins: { '@tailwindcss/postcss': {} } };
