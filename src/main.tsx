import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Viewer } from './components/Viewer';
import { codeIn } from './share';
import './styles.css';

const code = codeIn(location.hash);
// Abrir outro link na mesma aba só muda o trecho depois do "#".
addEventListener('hashchange', () => location.reload());

createRoot(document.getElementById('root')!).render(
  code === null ? <App /> : <Viewer code={code} />,
);
