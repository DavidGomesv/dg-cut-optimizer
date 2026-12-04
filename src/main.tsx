import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// As etiquetas do 3D são desenhadas em canvas, então a fonte precisa estar pronta antes.
const fonts = document.fonts.load('600 64px "Barlow Semi Condensed"').catch(() => []);
const limit = new Promise((resolve) => setTimeout(resolve, 1500));

Promise.race([fonts, limit]).then(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
