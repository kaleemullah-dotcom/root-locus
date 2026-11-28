import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import 'katex/dist/katex.min.css';
import './index.css';
import App from './App';
import { useRoute } from './lib/router';

const RouthPage = lazy(() => import('./routh/RouthPage'));

function Root() {
  const route = useRoute();
  if (route === 'routh')
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#eef1f5]" />}>
        <RouthPage />
      </Suspense>
    );
  return <App />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
